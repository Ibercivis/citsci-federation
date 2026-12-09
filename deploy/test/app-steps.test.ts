// scripts/app-steps.ts takes the deploy's steps from deploy/steps.ts and runs
// them on a laptop: on the composition's applications, through the proxy, and
// with what the seed prints shown when no password was given.
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { apps } from "../apps.ts";
import { ROOT, scratch } from "./fixtures.ts";

const composed = apps.filter((app) => app.kind === "composition");
const ISSUER = "https://broker.example.test/realms/citsci";

const DOCKER = `#!/bin/sh
printf '%s\\n' "$*" >>"$CALLS"
case "$*" in
  *'call_command("seed_local"'*) cat >>"$SEED_STDIN" ;;
  *"manage.py seed_local") echo "every account's password: picked-by-the-seed" ;;
  *"manage.py shell"*) echo "\${ACCOUNTS-0}" ;;
  *"manage.py migrate"*) echo "Applying migrations" ;;
esac
`;

const CURL = `#!/bin/sh
printf '%s200' "$CURL_BODY"
`;

const MARKERS = [
  `"issuer":"${ISSUER}"`,
  "<title>Mailpit</title>",
  ...composed.flatMap((app) => app.checks.map((check) => check.marker)),
];

const contentOf = (path: string) =>
  existsSync(path) ? readFileSync(path, "utf8") : "";

function steps(extra: Record<string, string> = {}) {
  const dir = scratch();
  for (const [name, text] of [
    ["docker", DOCKER],
    ["curl", CURL],
  ] as const) {
    writeFileSync(join(dir, name), text);
    chmodSync(join(dir, name), 0o755);
  }
  const calls = join(dir, "calls");
  const seedStdin = join(dir, "seed-stdin");
  const addresses = Object.fromEntries(
    composed.flatMap((app) =>
      app.checks.map(({ address }) => [address, `http://${address}.test`]),
    ),
  );
  const result = spawnSync(
    process.execPath,
    [join(ROOT, "scripts/app-steps.ts")],
    {
      cwd: ROOT,
      env: {
        PATH: `${dir}:${process.env["PATH"]}`,
        CALLS: calls,
        SEED_STDIN: seedStdin,
        CURL_BODY: MARKERS.join(""),
        BROKER_ISSUER: ISSUER,
        MAIL_BASE_URL: "http://mail.test",
        ...addresses,
        ...extra,
      },
      encoding: "utf8",
    },
  );
  return {
    status: result.status,
    stdout: result.stdout,
    calls: contentOf(calls),
    seedStdin: contentOf(seedStdin),
  };
}

describe("app-steps.ts on a laptop", () => {
  it("migrates and seeds every application of the composition, the password on standard input", () => {
    const run = steps({ SEED_PASSWORD: "laptop-password" });
    expect(run.status).toBe(0);
    for (const app of composed) {
      expect(run.calls).toContain(
        `compose -f compose.yaml -f compose.apps.yaml exec -T ${app.django[0]} python manage.py migrate --noinput`,
      );
    }
    expect(run.seedStdin).toBe("laptop-password".repeat(composed.length));
    expect(run.stdout).not.toContain("Applying migrations");
  });

  it("shows the password the seed picked when none was given", () => {
    const run = steps();
    expect(run.status).toBe(0);
    expect(run.seedStdin).toBe("");
    expect(run.stdout).toContain("picked-by-the-seed");
  });

  it("seeds nothing that holds accounts already", () => {
    const run = steps({ ACCOUNTS: "3" });
    expect(run.status).toBe(0);
    expect(run.calls).not.toMatch(/seed_local/);
  });

  it("checks the Broker, every application of the composition and the mail catcher", () => {
    const run = steps();
    const ok = run.stdout.split("\n").filter((line) => line.startsWith("ok "));
    expect(ok).toHaveLength(MARKERS.length);
  });

  it("fails an address whose answer lacks its marker, and still checks the rest", () => {
    const missing = "<title>Open-red</title>";
    const run = steps({
      CURL_BODY: MARKERS.filter((marker) => marker !== missing).join(""),
    });
    expect(run.status).toBe(1);
    expect(run.stdout).toContain(
      `FAILED  200  http://OPENRED_WEB_BASE_URL.test/`,
    );
    expect(run.stdout).toContain(`nothing in that answer said: ${missing}`);
    expect(run.stdout).toContain("ok      200  http://mail.test/");
  });
});
