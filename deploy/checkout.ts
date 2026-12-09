// What the deploy runs from: this repository at the ref it was given, and
// every application at its `federation` branch.
import { spawnSync } from "node:child_process";
import { apps } from "./apps.ts";
import { cmd } from "./command.ts";
import type { Session } from "./session.ts";
import type { Shell } from "./shell.ts";

export interface Wanted {
  /** A branch of origin, or a commit on main. */
  readonly ref: string;
  readonly reset: boolean;
  readonly envFile: string;
}

/**
 * Checks out the ref, then runs that commit's own deploy on it. The checkout
 * may have replaced this very file, so the deploy starts again, and the lock
 * goes with it (session.ts). A commit from before deploy.ts, as a revert
 * leaves, is deployed by its own deploy.sh.
 */
export function checkOutAndRunAgain(
  session: Session,
  shell: Shell,
  { ref, reset, envFile }: Wanted,
): never {
  const { git, must, succeeds, die } = shell;
  const refspec = "+refs/heads/*:refs/remotes/origin/*";
  must(
    cmd`git fetch --quiet --prune origin ${refspec}`,
    "git could not fetch from origin",
  );
  const commit =
    git`rev-parse --verify --quiet refs/remotes/origin/${ref}^{commit}` ||
    git`rev-parse --verify --quiet ${ref}^{commit}` ||
    die("no such commit: the ref given");
  if (
    !succeeds(
      cmd`git merge-base --is-ancestor ${commit} refs/remotes/origin/main`,
    )
  ) {
    die("the ref given is not on main");
  }
  const has = (file: string) =>
    succeeds(cmd`git cat-file -e ${commit}:${file}`);
  const typescript = has("deploy/deploy.ts");
  if (
    !has("deploy/ssh-command.sh") ||
    !(typescript || has("deploy/deploy.sh"))
  ) {
    die("the ref given is from before deploy/ was complete");
  }
  must(
    cmd`git checkout --quiet --detach ${commit}`,
    "git could not check it out",
  );

  const resetting = reset ? ["--reset"] : [];
  const environment = { ...process.env, DEPLOY_LOG: session.log };
  if (!typescript) {
    return session.handOver(() =>
      spawnSync(
        "sh",
        cmd`deploy/deploy.sh --env-file ${envFile} --ref ${commit} ${resetting}`,
        { stdio: "inherit", env: environment },
      ),
    );
  }
  // On the Node that commit pins, which may not be this one. The commits that
  // brought deploy.ts in pin none.
  const node = has("deploy/node.sh")
    ? shell.read(cmd`sh deploy/node.sh`)?.trim() ||
      die("the Node that commit pins could not be installed")
    : process.execPath;
  return session.handOver(() =>
    spawnSync(
      node,
      cmd`deploy/deploy.ts --env ${envFile} --ref ${commit} ${resetting}`,
      { stdio: "inherit", env: environment },
    ),
  );
}

/** Every application at its `federation` branch. Returns their folders. */
export function checkOutApplications(shell: Shell): string[] {
  const { git, die } = shell;
  const repositories = apps.flatMap((app) => app.repositories);
  const list = repositories
    .map(({ folder, remote }) => `${folder}|${remote}\n`)
    .join("");
  shell.must(
    cmd`./scripts/checkout-apps.sh --stdin`,
    "the applications could not be checked out",
    { input: list },
  );
  const all = repositories.map(({ folder }) => folder);

  // checkout-apps.sh leaves a changed checkout alone and succeeds.
  for (const folder of all) {
    const head = git`-C apps/${folder} rev-parse HEAD`;
    if (!head) die(`${folder} is not checked out`);
    const federation = git`-C apps/${folder} rev-parse origin/federation`;
    if (!federation) die(`${folder} has no federation branch`);
    if (
      head !== federation ||
      git`-C apps/${folder} status --porcelain` !== ""
    ) {
      die(`${folder} is not at origin/federation, or has local changes`);
    }
  }
  return all;
}
