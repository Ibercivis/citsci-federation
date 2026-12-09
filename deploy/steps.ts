// What the staging deploy and a laptop both do once their applications are
// up: migrate, seed what is empty, and read every address back by its marker.
// Each hands in how it runs a command, because the deploy keeps the output in
// its private log and a laptop shows it.
//
// Run by Node on the host with its types stripped: see deploy/README.md.
import type { App } from "./apps.ts";
import { cmd } from "./command.ts";

/** Runs a command: its standard output hidden, read, or shown. */
export type Runner = (
  command: readonly string[],
  how: {
    /** Written to its standard input. Nothing is otherwise. */
    readonly input?: string | undefined;
    readonly output: "hidden" | "read" | "shown";
  },
) => { readonly status: number | null; readonly stdout: string };

export interface Django {
  /** The command line of `python manage.py` in the application's first Django service. */
  readonly manage: (app: App) => readonly string[];
  readonly run: Runner;
  /** Where progress goes. */
  readonly note: (text: string) => void;
}

const COUNT =
  "from django.contrib.auth import get_user_model; print(get_user_model().objects.count())";

/**
 * The seeds of the composition take the password. The seeds outside set a
 * constant of their own, and CitSciSort's is in its public repository, so
 * every account they made is given the password in the transaction that made
 * it: a failed password change leaves no account, and the next run seeds again.
 */
const SEED: Record<App["kind"], string> = {
  composition:
    'import sys; from django.core.management import call_command; call_command("seed_local", password=sys.stdin.read())',
  outside: `
import sys
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.db import transaction
password = sys.stdin.read()
with transaction.atomic():
    call_command("seed_local")
    for user in get_user_model().objects.all():
        user.set_password(password)
        user.save(update_fields=["password"])
`,
};

/**
 * `migrate` runs every time and does nothing when there is nothing to apply.
 * The seed runs only when the application holds no account at all: after the
 * first sign-in through the Broker it holds accounts the seed did not make,
 * and the seed refuses a database like that.
 *
 * The password reaches the seed on standard input, never on a command line,
 * and the seed's output is not shown, because the seed prints it. A laptop
 * with no SEED_PASSWORD gives none, and the seed picks one and shows it.
 */
export function migrateAndSeed(
  app: App,
  { manage, run, note }: Django,
  password: string | undefined,
): boolean {
  const managed = (
    args: readonly string[],
    output: "hidden" | "read" | "shown" = "hidden",
    input?: string,
  ) => run([...manage(app), ...args], { input, output });

  note(`${app.name}: migrating`);
  if (managed(["migrate", "--noinput"]).status !== 0) {
    // Seeding a database the migration could not finish would fail for a
    // reason that says nothing.
    note(`${app.name}: migration failed, not seeding`);
    return false;
  }
  const after = app.kind === "outside" ? app.afterMigrate : undefined;
  if (after && managed(after).status !== 0) return false;

  const counted = managed(["shell", "-c", COUNT], "read");
  const accounts = counted.stdout
    .replaceAll("\r", "")
    .trim()
    .split("\n")
    .at(-1);
  if (
    counted.status !== 0 ||
    accounts === undefined ||
    !/^\d+$/.test(accounts)
  ) {
    note(`${app.name}: could not read the account count, not seeding`);
    return false;
  }
  if (accounts !== "0") {
    note(`${app.name}: ${accounts} accounts already, not seeding`);
    return true;
  }
  note(`${app.name}: seeding`);
  const seeded =
    password === undefined
      ? managed(["seed_local"], "shown")
      : managed(["shell", "-c", SEED[app.kind]], "hidden", password);
  return seeded.status === 0;
}

export interface Address {
  /** What the public output of the deploy calls it. */
  readonly label: string;
  readonly url: string;
  readonly marker: string;
  /** `user:password`, handed to curl on standard input, never on its command line. */
  readonly user?: string;
}

/**
 * The Broker's address, then every application's, each with a marker only
 * its own application could have put in the answer. The verdict rests on the
 * marker, not on the code: a proxy left serving another branch's Caddyfile
 * once sent every address to the Broker, whose 302 a check of the code alone
 * took for an application answering. So no redirect is followed either, and
 * every marker was read off a running composition, not off a template.
 */
export function addresses(
  of: readonly App[],
  env: Readonly<Record<string, string | undefined>>,
): Address[] {
  const issuer = env["BROKER_ISSUER"];
  return [
    // The realm announces the issuer it was configured with (ADR-0001). No
    // other realm can claim it.
    {
      label: "broker",
      url: `${issuer}/.well-known/openid-configuration`,
      marker: `"issuer":"${issuer}"`,
    },
    ...of.flatMap((app) =>
      app.checks.map(({ label, address, path, marker }) => ({
        label,
        url: `${env[address]}${path}`,
        marker,
      })),
    ),
  ];
}

/**
 * Reads what `curl -w %{http_code}` printed: the body, then three digits. A
 * curl that printed nothing answered 000.
 */
function judge(
  answer: string,
  marker: string,
): { passed: boolean; code: string } {
  const text = answer || "000";
  return { passed: text.slice(0, -3).includes(marker), code: text.slice(-3) };
}

/**
 * Reads an address back with curl, which reaches it the way `options` say:
 * through the host's proxy on staging, trusting the proxy's own authority on
 * a laptop. A curl that failed answered 000.
 */
export function readBack(
  address: Address,
  run: Runner,
  options: readonly string[],
): { passed: boolean; code: string } {
  const config =
    address.user === undefined ? "\n" : `user = "${address.user}"\n`;
  const answer = run(
    cmd`curl -sS --config - ${options} -w %{http_code} ${address.url}`,
    { input: config, output: "read" },
  );
  return judge(answer.status === 0 ? answer.stdout : "", address.marker);
}

/** `ok      200  label`, or `FAILED  000  label`. */
export const verdictLine = (
  passed: boolean,
  code: string,
  label: string,
): string => `${(passed ? "ok" : "FAILED").padEnd(7)} ${code}  ${label}`;
