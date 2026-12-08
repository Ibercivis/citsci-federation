// What the rendered staging configuration has to be, as
// `docker compose config --format json` prints it. The deploy applies these
// to the real configuration before it builds anything, and the tests to one
// rendered from deploy/env.staging.example.
//
// A problem names a service and a variable, and never shows a value.
import {
  type App,
  apps,
  EDGE,
  type OutsideApp,
  prefix,
  projectName,
  settingsModule,
} from "./apps.ts";
import type { Env } from "./env.ts";

interface Volume {
  readonly type?: string;
  readonly source?: string;
  readonly target?: string;
}

export interface Service {
  readonly ports?: ReadonlyArray<{
    readonly host_ip?: string;
    readonly published?: string;
    readonly target?: number;
  }>;
  readonly environment?: Readonly<Record<string, string | null>>;
  readonly healthcheck?: Readonly<Record<string, unknown>> & {
    readonly test?: readonly string[];
  };
  readonly volumes?: readonly Volume[];
  readonly extra_hosts?: unknown;
  readonly networks?: Readonly<
    Record<string, { readonly aliases?: readonly string[] } | null>
  >;
  readonly restart?: string;
  readonly mem_limit?: string | number;
  readonly command?: readonly string[];
}

export interface Config {
  readonly name: string;
  readonly services: Readonly<Record<string, Service>>;
  readonly networks?: Readonly<
    Record<string, { readonly name?: string; readonly external?: boolean }>
  >;
}

/** `config` prints each `$` as `$$`. */
const valueOf = (config: Config, service: string, key: string): string =>
  (config.services[service]?.environment?.[key] ?? "").replaceAll("$$", "$");

/** What every service anywhere on staging has to be. */
function everyService(config: Config, say: (text: string) => void) {
  for (const [name, service] of Object.entries(config.services)) {
    if (service.restart !== "unless-stopped") {
      say(`${name} does not restart unless stopped`);
    }

    // Caddy makes no certificate authority on staging, so whatever waits for
    // one never starts and whatever reads one trusts nothing. The laptop's
    // Broker names resolve to nothing here.
    const text = JSON.stringify(service);
    for (const word of [
      "proxy-ca",
      "SSL_CERT_FILE",
      "REQUESTS_CA_BUNDLE",
      "proxy/data",
      "broker.localtest.me",
      "broker.localhost",
    ]) {
      if (text.includes(word) || name === word) {
        say(`${name} still mentions ${word}`);
      }
    }

    // While PostgreSQL creates its data it runs a temporary server that
    // answers on the socket only. A check made there passes too early, and
    // Django's runserver stays up, dead, after the refused connection.
    const test = service.healthcheck?.test?.join(" ") ?? "";
    if (test.includes("pg_isready") && !test.includes("-h 127.0.0.1")) {
      say(`${name} is checked on its socket, not over TCP`);
    }
  }
}

/** What each Django service of an application has to be. */
function djangoServices(
  app: App,
  config: Config,
  env: Env,
  say: (text: string) => void,
) {
  for (const name of app.django) {
    const service = config.services[name];
    if (!service) {
      say(`${name} is missing`);
      continue;
    }
    if (
      valueOf(config, name, "DJANGO_SETTINGS_MODULE") !== settingsModule(app)
    ) {
      say(`${name} does not run ${settingsModule(app)}`);
    }
    const mount = (service.volumes ?? []).find(
      ({ target }) => target === "/staging-settings",
    );
    if (!mount?.source?.endsWith("/deploy/settings")) {
      say(`${name} does not mount its HTTPS settings from deploy/settings`);
    }
    // Containers reach the Broker through the host's proxy.
    if (
      !JSON.stringify(service.extra_hosts ?? []).includes(
        env["BROKER_HOST"] ?? "\0",
      )
    ) {
      say(`${name} cannot find the Broker through the host`);
    }
  }
}

/** Each `service KEY` and the env file variable its value has to be. */
function expectedValues(
  config: Config,
  env: Env,
  expected: Readonly<Record<string, string>>,
  say: (text: string) => void,
) {
  for (const [where, variable] of Object.entries(expected)) {
    const [service = "", key = ""] = where.split(" ");
    const value = valueOf(config, service, key);
    if (value === "" || value !== env[variable]) {
      say(`${service}'s ${key} is not ${variable}`);
    }
  }
}

export function compositionProblems(
  development: Config,
  staging: Config,
  env: Env,
): string[] {
  const problems: string[] = [];
  const say = (text: string) => problems.push(text);
  const services = Object.entries(staging.services);

  if (staging.name !== "citsci-staging") {
    say(`the project is called ${staging.name}, not citsci-staging`);
  }

  // One port, on the loopback address.
  const ports = services.flatMap(([name, service]) =>
    (service.ports ?? []).map(
      (port) => `${name} ${port.host_ip} ${port.published}:${port.target}`,
    ),
  );
  const port = env["STAGING_PROXY_PORT"] || "8088";
  if (ports.join() !== `proxy 127.0.0.1 ${port}:8080`) {
    say(`published ports: ${ports.join(", ")}`);
  }

  everyService(staging, say);

  // The image is built already, so a start that builds again costs minutes
  // on the shared host.
  if (
    !staging.services["keycloak"]?.command
      ?.join(" ")
      .includes("start --optimized")
  ) {
    say("keycloak builds again on every start");
  }

  // Staging gives Keycloak a longer grace period than a laptop. The rest of
  // its check has to survive the merge: an `!override` would drop the test.
  {
    const { start_period: local, ...laptop } =
      development.services["keycloak"]?.healthcheck ?? {};
    const { start_period: staged, ...host } =
      staging.services["keycloak"]?.healthcheck ?? {};
    if (staged === local) say("keycloak has the local grace period on staging");
    if (JSON.stringify(host) !== JSON.stringify(laptop)) {
      say("keycloak's health check is not the one of compose.yaml");
    }
  }

  // Public on purpose, or filler that reaches nothing.
  const notSecret = /^(VITE_|CLIENT_API_KEY_|NASA_API_KEY$|AWS_)/;
  for (const [name, service] of services) {
    const before = development.services[name]?.environment ?? {};
    for (const [key, value] of Object.entries(service.environment ?? {})) {
      if (!/PASSWORD|SECRET|_KEY$/.test(key) || notSecret.test(key)) continue;
      if (value === before[key]) say(`${name} keeps the development ${key}`);
    }
  }

  const expected: Record<string, string> = {
    "broker-db POSTGRES_PASSWORD": "BROKER_DB_PASSWORD",
    "keycloak KC_DB_PASSWORD": "BROKER_DB_PASSWORD",
    "keycloak KC_BOOTSTRAP_ADMIN_PASSWORD": "KEYCLOAK_ADMIN_PASSWORD",
    "keycloak GOOGLE_CLIENT_ID": "GOOGLE_CLIENT_ID",
    "keycloak GOOGLE_CLIENT_SECRET": "GOOGLE_CLIENT_SECRET",
    "keycloak GITHUB_CLIENT_ID": "GITHUB_CLIENT_ID",
    "keycloak GITHUB_CLIENT_SECRET": "GITHUB_CLIENT_SECRET",
    "proxy MAILPIT_USER": "MAILPIT_USER",
    // A bcrypt hash is full of `$`, which Compose would expand.
    "proxy MAILPIT_PASSWORD_HASH": "MAILPIT_PASSWORD_HASH",
  };
  for (const app of apps) {
    const p = prefix(app);
    expected[`keycloak ${p}_CLIENT_SECRET`] = `${p}_CLIENT_SECRET`;
    if (app.kind !== "composition") continue;
    expected[`${app.name}-db POSTGRES_PASSWORD`] = `${p}_DB_PASSWORD`;
    expected[`${app.django[0]} IBERCIVIS_ACCOUNT_ISSUER`] = "BROKER_ISSUER";
    expected[`${app.django[0]} IBERCIVIS_ACCOUNT_CLIENT_SECRET`] =
      `${p}_CLIENT_SECRET`;
    for (const service of app.django) {
      expected[`${service} DB_PASSWORD`] = `${p}_DB_PASSWORD`;
      expected[`${service} SECRET_KEY`] = `${p}_SECRET_KEY`;
    }
    djangoServices(app, staging, env, say);
  }
  expectedValues(staging, env, expected, say);

  // A checkout a service runs on a laptop is what it runs here too.
  for (const [name, service] of Object.entries(development.services)) {
    for (const { type, source, target } of service.volumes ?? []) {
      if (type !== "bind" || !source?.includes("/apps/")) continue;
      const kept = (staging.services[name]?.volumes ?? []).some(
        (volume) => volume.target === target && volume.source === source,
      );
      if (!kept) say(`${name} lost the checkout it runs at ${target}`);
    }
  }

  // A front end compiling from its checkout can take the host's memory, and
  // other services are killed with it. Keycloak is the other one that grows.
  const django = new Set(apps.flatMap((app) => app.django));
  for (const [name, service] of services) {
    const compiles =
      !django.has(name) &&
      (service.volumes ?? []).some(
        ({ type, source }) => type === "bind" && source?.includes("/apps/"),
      );
    if (
      (compiles || name === "keycloak") &&
      !(Number(service.mem_limit ?? 0) > 0)
    ) {
      say(`${name} has no memory limit`);
    }
  }

  // The proxy reaches the applications outside the composition here.
  const edge = Object.entries(staging.networks ?? {}).find(
    ([, network]) => network.name === EDGE,
  );
  if (!edge || edge[1].external !== true) {
    say(`the composition does not join the external network ${EDGE}`);
  } else if (!(edge[0] in (staging.services["proxy"]?.networks ?? {}))) {
    say(`the proxy is not on ${EDGE}`);
  }

  return problems;
}

/** The services of a project on the edge network, each with its aliases. */
function onEdge(config: Config): Array<[string, readonly string[]]> {
  const edge = Object.entries(config.networks ?? {}).find(
    ([, network]) => network.name === EDGE,
  )?.[0];
  if (edge === undefined) return [];
  return Object.entries(config.services)
    .filter(([, service]) => edge in (service.networks ?? {}))
    .map(([name, service]) => [name, service.networks?.[edge]?.aliases ?? []]);
}

export function outsideProblems(
  app: OutsideApp,
  config: Config,
  env: Env,
): string[] {
  const problems: string[] = [];
  const say = (text: string) => problems.push(`${app.name}: ${text}`);

  if (config.name !== projectName(app)) {
    say(`the project is called ${config.name}`);
  }

  // Its compose file is not ours to change, so what it publishes is read on
  // every deploy. A port with no host side opens a random one on every
  // interface, so any port at all is refused.
  for (const [name, service] of Object.entries(config.services)) {
    if ((service.ports ?? []).length > 0) say(`${name} publishes a port`);
  }

  everyService(config, say);

  // A bare key is every Django service's.
  const expected: Record<string, string> = {};
  for (const [where, variable] of Object.entries(app.environment)) {
    for (const service of where.includes(" ") ? [""] : app.django) {
      expected[service ? `${service} ${where}` : where] = variable;
    }
  }
  expectedValues(config, env, expected, say);
  djangoServices(app, config, env, say);

  const edge = Object.values(config.networks ?? {}).find(
    (network) => network.name === EDGE,
  );
  if (!edge || edge.external !== true) {
    say(`does not join the external network ${EDGE}`);
  }
  const fronts = onEdge(config);
  if (fronts.length === 0) say(`has nothing on ${EDGE} for the proxy to reach`);
  for (const [name, aliases] of fronts) {
    if (aliases.length === 0) say(`${name} is on ${EDGE} with no alias`);
  }

  return problems;
}

/**
 * deploy/Caddyfile.staging sends each address to a service of the
 * composition or to an alias on the edge network, and every alias there is
 * something it sends to: one it does not is reachable for no reason.
 */
export function caddyProblems(
  caddyfile: string,
  staging: Config,
  outside: readonly Config[],
): string[] {
  const problems: string[] = [];
  const upstreams = new Set(
    [...caddyfile.matchAll(/^\s*import (?:app|vite) ([a-z0-9_-]+):\d+$/gm)].map(
      (match) => match[1],
    ),
  );
  const aliases = new Set<string>();
  for (const config of outside) {
    for (const [name, names] of onEdge(config)) {
      for (const alias of names) {
        aliases.add(alias);
        if (!upstreams.has(alias)) {
          problems.push(
            `${config.name}: ${name} is on ${EDGE} as ${alias}, and deploy/Caddyfile.staging sends nothing there`,
          );
        }
      }
    }
  }
  for (const upstream of upstreams) {
    if (upstream === undefined) continue;
    if (!(upstream in staging.services) && !aliases.has(upstream)) {
      problems.push(
        `deploy/Caddyfile.staging sends to ${upstream}, which nothing answers as`,
      );
    }
  }
  return problems;
}
