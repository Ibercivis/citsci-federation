// What answers once the deploy is up: every address of deploy/steps.ts, then
// what only staging has. Each address is asked of the host's own proxy, which
// does not depend on public DNS.
import { apps } from "./apps.ts";
import { cmd } from "./command.ts";
import type { Env } from "./env.ts";
import { type Project, projectOf } from "./projects.ts";
import type { Shell } from "./shell.ts";
import { addresses, readBack, verdictLine } from "./steps.ts";

/** curl's --resolve, sending the address's host to this host's proxy. */
const resolveHere = (url: string): string =>
  `${new URL(url).host}:443:127.0.0.1`;

// Containers reach the Broker through the host's proxy over public HTTPS.
// From inside each application, this catches a firewall rule or a
// certificate the address checks cannot see.
const DISCOVERY = `
import json, sys, urllib.request
issuer = sys.argv[1]
with urllib.request.urlopen(issuer + "/.well-known/openid-configuration", timeout=15) as r:
    data = json.load(r)
sys.exit(0 if data.get("issuer") == issuer else 1)
`;

/** Whether everything answered as it should. Says each verdict. */
export function checkAnswers(
  shell: Shell,
  projects: readonly Project[],
  env: Env,
): boolean {
  let failed = false;
  const verdict = (passed: boolean, code: string, label: string) => {
    if (!passed) failed = true;
    shell.say(verdictLine(passed, code, label));
  };

  const mail = `${env["MAIL_BASE_URL"]}/`;
  for (const address of [
    ...addresses(apps, env),
    {
      label: "mail",
      url: mail,
      marker: "<title>Mailpit</title>",
      user: `${env["MAILPIT_USER"]}:${env["MAILPIT_PASSWORD"]}`,
    },
  ]) {
    const options = cmd`--max-time 30 --resolve ${resolveHere(address.url)}`;
    const { passed, code } = readBack(address, shell.run, options);
    verdict(passed, code, address.label);
  }

  const refused = (label: string, url: string) => {
    const code =
      shell.read(
        cmd`curl -sS --max-time 30 -o /dev/null -w %{http_code} --resolve ${resolveHere(url)} ${url}`,
      ) || "000";
    verdict(code === "401", code, label);
  };
  refused("mail, without the password", mail);
  refused(
    "Keycloak's Admin API, without a token",
    `https://${env["BROKER_HOST"]}/admin/realms/citsci`,
  );

  const issuer = env["BROKER_ISSUER"] ?? "";
  for (const app of apps) {
    const { args } = projectOf(projects, app);
    const reached = shell.succeeds(
      cmd`docker ${args} exec -T ${app.django[0]} python -c ${DISCOVERY} ${issuer}`,
    );
    verdict(
      reached,
      reached ? "200" : "   ",
      `broker, from inside ${app.name}`,
    );
  }
  return !failed;
}
