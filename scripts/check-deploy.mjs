// What the rendered staging configuration has to be. Run by check-deploy.sh,
// which passes two files: the development configuration and the staging one,
// both as `docker compose config --format json` prints them.
//
// It names a variable when something is wrong, and never prints a value.
import { readFileSync } from "node:fs";

const [development, staging] = process.argv
  .slice(2)
  .map((path) => JSON.parse(readFileSync(path, "utf8")));
const problems = [];
const services = Object.entries(staging.services);

if (staging.name !== "citsci-staging") {
  problems.push(`the project is called ${staging.name}, not citsci-staging`);
}

// One port, on the loopback address.
const ports = services.flatMap(([name, service]) =>
  (service.ports ?? []).map(
    (port) => `${name} ${port.host_ip} ${port.published}:${port.target}`,
  ),
);
if (ports.join() !== "proxy 127.0.0.1 8099:8080") {
  problems.push(`published ports: ${ports.join(", ")}`);
}

// Caddy makes no certificate authority on staging, so whatever waits for one
// never starts and whatever reads one trusts nothing.
for (const [name, service] of services) {
  const text = JSON.stringify(service);
  for (const word of [
    "proxy-ca",
    "SSL_CERT_FILE",
    "REQUESTS_CA_BUNDLE",
    "proxy/data",
    "broker.localtest.me",
  ]) {
    if (text.includes(word) || name === word) {
      problems.push(`${name} still mentions ${word}`);
    }
  }
}

// While PostgreSQL creates its data it runs a temporary server that answers on
// the socket only. A check made there passes too early, and Django's runserver
// stays up, dead, after the refused connection.
for (const [name, service] of services) {
  const test = service.healthcheck?.test?.join(" ") ?? "";
  if (test.includes("pg_isready") && !test.includes("-h 127.0.0.1")) {
    problems.push(`${name} is checked on its socket, not over TCP`);
  }
}

// The image is built already, so a start that builds again costs minutes on
// the shared host.
if (
  !staging.services.keycloak.command.join(" ").includes("start --optimized")
) {
  problems.push("keycloak builds again on every start");
}

// Staging gives Keycloak a longer grace period than local. The rest of its
// check has to survive the merge: an `!override` there would drop the test too.
{
  const local = { ...development.services.keycloak.healthcheck };
  const staged = { ...staging.services.keycloak.healthcheck };
  if (staged.start_period === local.start_period) {
    problems.push("keycloak has the local grace period on staging");
  }
  delete local.start_period;
  delete staged.start_period;
  if (JSON.stringify(staged) !== JSON.stringify(local)) {
    problems.push("keycloak's health check is not the one of compose.yaml");
  }
}

// Public on purpose, or filler that reaches nothing.
const notSecret = /^(VITE_|CLIENT_API_KEY_|NASA_API_KEY$|AWS_)/;
for (const [name, service] of services) {
  const before = development.services[name]?.environment ?? {};
  for (const [key, value] of Object.entries(service.environment ?? {})) {
    if (!/PASSWORD|SECRET|_KEY$/.test(key) || notSecret.test(key)) continue;
    if (value === before[key]) {
      problems.push(`${name} keeps the development ${key}`);
    }
  }
}

// What a variable's value has to be in every container that reads it.
const expected = {
  "broker-db POSTGRES_PASSWORD": "BROKER_DB_PASSWORD",
  "keycloak KC_DB_PASSWORD": "BROKER_DB_PASSWORD",
  "keycloak KC_BOOTSTRAP_ADMIN_PASSWORD": "KEYCLOAK_ADMIN_PASSWORD",
  "keycloak GOOGLE_CLIENT_ID": "GOOGLE_CLIENT_ID",
  "keycloak GOOGLE_CLIENT_SECRET": "GOOGLE_CLIENT_SECRET",
  "keycloak GITHUB_CLIENT_ID": "GITHUB_CLIENT_ID",
  "keycloak GITHUB_CLIENT_SECRET": "GITHUB_CLIENT_SECRET",
  "keycloak CITSCISORT_CLIENT_SECRET": "CITSCISORT_CLIENT_SECRET",
  "keycloak OBSERVATORIO_CLIENT_SECRET": "OBSERVATORIO_CLIENT_SECRET",
  "keycloak OPENRED_CLIENT_SECRET": "OPENRED_CLIENT_SECRET",
  "proxy MAILPIT_USER": "MAILPIT_USER",
  // A bcrypt hash is full of `$`, which Compose would expand.
  "proxy MAILPIT_PASSWORD_HASH": "MAILPIT_PASSWORD_HASH",
};
for (const app of ["lostatnight", "geonity"]) {
  const api = app === "lostatnight" ? app : `${app}-api`;
  const prefix = app.toUpperCase();
  expected[`${app}-db POSTGRES_PASSWORD`] = `${prefix}_DB_PASSWORD`;
  expected[`keycloak ${prefix}_CLIENT_SECRET`] = `${prefix}_CLIENT_SECRET`;
  expected[`${api} IBERCIVIS_ACCOUNT_CLIENT_SECRET`] =
    `${prefix}_CLIENT_SECRET`;
  for (const service of [api, `${app}-worker`]) {
    expected[`${service} DB_PASSWORD`] = `${prefix}_DB_PASSWORD`;
    expected[`${service} SECRET_KEY`] = `${prefix}_SECRET_KEY`;
    const { extra_hosts: hosts, volumes } = staging.services[service];
    if (!JSON.stringify(hosts ?? []).includes(process.env.BROKER_HOST)) {
      problems.push(`${service} cannot find the Broker through the host`);
    }
    if (!(volumes ?? []).some(({ target }) => target === "/staging-settings")) {
      problems.push(`${service} does not mount its HTTPS settings`);
    }
  }
}
for (const [where, variable] of Object.entries(expected)) {
  const [service, key] = where.split(" ");
  // `config` prints each `$` as `$$`.
  const value = staging.services[service]?.environment?.[key] ?? "";
  if (value === "" || value.replaceAll("$$", "$") !== process.env[variable]) {
    problems.push(`${service}'s ${key} is not ${variable}`);
  }
}

for (const service of ["lostatnight", "geonity-api"]) {
  if (
    staging.services[service]?.environment?.IBERCIVIS_ACCOUNT_ONLY !== "True"
  ) {
    problems.push(`${service}'s IBERCIVIS_ACCOUNT_ONLY is not True`);
  }
}

for (const service of ["lostatnight", "lostatnight-worker"]) {
  const volumes = staging.services[service].volumes ?? [];
  if (!volumes.some(({ target }) => target === "/app")) {
    problems.push(`${service} lost the checkout it runs`);
  }
}

for (const [name, service] of services) {
  if (service.restart !== "unless-stopped") {
    problems.push(`${name} does not restart unless stopped`);
  }
}

for (const name of ["keycloak", "geonity-web", "geonity-admin"]) {
  const limit = Number(staging.services[name]?.mem_limit ?? 0);
  if (!(limit > 0)) {
    problems.push(`${name} has no memory limit`);
  }
}

for (const problem of problems) console.error(`check-deploy: ${problem}`);
process.exit(problems.length === 0 ? 0 : 1);
