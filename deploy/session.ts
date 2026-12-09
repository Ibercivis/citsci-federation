// One run of the deploy: where its output goes, and the lock that keeps it
// the only one.
//
// This repository is public and so are its workflow logs. What `say` prints
// shows no password and no address. Everything else goes to a log in
// deploy/logs/, which only the user who runs it can read.
import {
  chmodSync,
  mkdirSync,
  openSync,
  rmdirSync,
  type PathLike,
  writeSync,
} from "node:fs";
import type { SpawnSyncReturns } from "node:child_process";

/** Where a run writes. */
export interface Output {
  /** To the private log only. */
  readonly note: (text: string) => void;
  /** To the log and to the public output. */
  readonly say: (text: string) => void;
  /** Says `deploy: <text>` and ends the run. */
  readonly die: (text: string) => never;
  /** Says each problem, then ends the run if there was any. */
  readonly refuse: (problems: readonly string[], closing?: string) => void;
}

export interface Session extends Output {
  /** The private log's path. */
  readonly log: string;
  /** The private log, for a child to write to. */
  readonly logFd: number;
  /** Whether this is the run after a checkout, holding the lock already. */
  readonly afterCheckout: boolean;
  /**
   * Starts the run after a checkout, which takes the lock over, and ends
   * this one with its status.
   */
  readonly handOver: (start: () => SpawnSyncReturns<unknown>) => never;
}

const LOCK: PathLike = "deploy/logs/lock";

/**
 * Opens the run's log and takes the lock, from the repository root.
 *
 * A run started with DEPLOY_LOG is the run after a checkout, started by this
 * deploy or by a deploy.sh from before it: it writes to that log, holds the
 * lock the run before it took, and frees it when it ends.
 */
export function openSession(): Session {
  const parentLog = process.env["DEPLOY_LOG"];
  const log =
    parentLog ??
    `deploy/logs/${new Date().toISOString().replace(/[-:]|\.\d+/g, "")}-${process.pid}.log`;
  mkdirSync("deploy/logs", { recursive: true });
  chmodSync("deploy/logs", 0o700);
  const logFd = openSync(log, "a", 0o600);

  const note = (text: string) => {
    writeSync(logFd, `${text}\n`);
  };
  const say = (text: string) => {
    note(text);
    writeSync(1, `${text}\n`);
  };
  const die = (text: string): never => {
    say(`deploy: ${text}`);
    process.exit(1);
  };
  const refuse = (problems: readonly string[], closing?: string) => {
    for (const problem of problems) say(`deploy: ${problem}`);
    if (problems.length === 0) return;
    if (closing !== undefined) die(closing);
    process.exit(1);
  };

  // An error can quote what it was reading, and what the deploy reads holds
  // the env file's values. Only the private log sees one.
  process.on("uncaughtException", (error) => {
    note(error.stack ?? String(error));
    process.exit(1);
  });

  let holdsLock = parentLog !== undefined;
  let reported = false;
  process.on("exit", (code) => {
    if (holdsLock) rmdirSync(LOCK);
    if (code !== 0 && !reported) {
      say(`deploy: FAILED. The full output is in ${log} on the server`);
    }
  });
  for (const signal of ["SIGHUP", "SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => process.exit(1));
  }
  if (parentLog === undefined) {
    try {
      mkdirSync(LOCK);
    } catch {
      die(`another deploy is running. If none is, remove ${String(LOCK)}`);
    }
    holdsLock = true;
  }

  const handOver = (start: () => SpawnSyncReturns<unknown>): never => {
    holdsLock = false;
    const again = start();
    // It never started, so the lock is still this run's.
    if (again.error) holdsLock = true;
    // A run killed by a signal, or never started, reported nothing itself.
    if (again.status === null) {
      note(`the run after the checkout: ${again.error ?? again.signal}`);
    } else {
      reported = true;
    }
    process.exit(again.status ?? 1);
  };

  return {
    log,
    logFd,
    afterCheckout: parentLog !== undefined,
    note,
    say,
    die,
    refuse,
    handOver,
  };
}
