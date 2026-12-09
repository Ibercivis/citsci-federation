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
import type { Config } from "./config.ts";
import { type Env, identityProviders } from "./env.ts";

/** What a rule says when it is broken: a service and a variable, never a value. */
type Say = (text: string) => void;

/** `config` prints each `$` as `$$`. */
const valueOf = (config: Config, service: string, key: string): string =>
  (config.services[service]?.environment?.[key] ?? "").replaceAll("$$", "$");

/** What every service anywhere on staging has to be. */
function everyService(config: Config, say: Say) {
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

    // The host is shared with services that are not ours. One that outgrows
    // its limit is killed alone; one without a limit can take the others
    // down with it.
    if (!(Number(service.mem_limit ?? 0) > 0)) {
      say(`${name} has no memory limit`);
    }
  }
}

/** What each Django service of an application has to be. */
function djangoServices(app: App, config: Config, env: Env, say: Say) {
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

/** The env file variables each service's variables have to hold, by service. */
type Expected = Record<string, Record<string, string>>;

function expectedValues(
  config: Config,
  env: Env,
  expected: Readonly<Expected>,
  say: Say,
) {
  for (const [service, keys] of Object.entries(expected)) {
    for (const [key, variable] of Object.entries(keys)) {
      const value = valueOf(config, service, key);
      if (value === "" || value !== env[variable]) {
        say(`${service}'s ${key} is not ${variable}`);
      }
    }
  }
}

/**
 * Variables a service names as the env file does. Written as a list, a secret
 * never stands as `NAME: "..."`, the shape a tracked value has.
 */
const sameName = (...names: string[]): Record<string, string> =>
  Object.fromEntries(names.map((name) => [name, name]));

/** Staging's composition, rendered, and the laptop's it was made from. */
interface Composition {
  readonly staging: Config;
  readonly development: Config;
  readonly env: Env;
}

function projectIsNamed({ staging }: Composition, say: Say) {
  if (staging.name !== "citsci-staging") {
    say(`the project is called ${staging.name}, not citsci-staging`);
  }
}

/** One port, on the loopback address. */
function onePortOnLoopback({ staging, env }: Composition, say: Say) {
  const ports = Object.entries(staging.services).flatMap(([name, service]) =>
    (service.ports ?? []).map(
      (port) => `${name} ${port.host_ip} ${port.published}:${port.target}`,
    ),
  );
  const port = env["STAGING_PROXY_PORT"] || "8088";
  if (ports.join() !== `proxy 127.0.0.1 ${port}:8080`) {
    say(`published ports: ${ports.join(", ")}`);
  }
}

/**
 * Keycloak's image is built already, so a start that builds again costs
 * minutes on the shared host.
 */
function keycloakStartsOptimized({ staging }: Composition, say: Say) {
  if (
    !staging.services["keycloak"]?.command
      ?.join(" ")
      .includes("start --optimized")
  ) {
    say("keycloak builds again on every start");
  }
}

/**
 * Staging gives Keycloak a longer grace period than a laptop. The rest of its
 * check has to survive the merge: an `!override` would drop the test.
 */
function keycloakHealthCheck({ staging, development }: Composition, say: Say) {
  const { start_period: local, ...laptop } =
    development.services["keycloak"]?.healthcheck ?? {};
  const { start_period: staged, ...host } =
    staging.services["keycloak"]?.healthcheck ?? {};
  if (staged === local) say("keycloak has the local grace period on staging");
  if (JSON.stringify(host) !== JSON.stringify(laptop)) {
    say("keycloak's health check is not the one of compose.yaml");
  }
}

/** Public on purpose, or filler that reaches nothing. */
const NOT_SECRET = /^(VITE_|CLIENT_API_KEY_|NASA_API_KEY$|AWS_)/;

function noDevelopmentSecret({ staging, development }: Composition, say: Say) {
  for (const [name, service] of Object.entries(staging.services)) {
    const before = development.services[name]?.environment ?? {};
    for (const [key, value] of Object.entries(service.environment ?? {})) {
      if (!/PASSWORD|SECRET|_KEY$/.test(key) || NOT_SECRET.test(key)) continue;
      if (value === before[key]) say(`${name} keeps the development ${key}`);
    }
  }
}

function eachDjangoService({ staging, env }: Composition, say: Say) {
  for (const app of apps) {
    if (app.kind === "composition") djangoServices(app, staging, env, say);
  }
}

function variablesFromTheEnvFile({ staging, env }: Composition, say: Say) {
  const expected: Expected = {
    "broker-db": { POSTGRES_PASSWORD: "BROKER_DB_PASSWORD" },
    keycloak: {
      KC_DB_PASSWORD: "BROKER_DB_PASSWORD",
      KC_BOOTSTRAP_ADMIN_PASSWORD: "KEYCLOAK_ADMIN_PASSWORD",
      ...sameName(...identityProviders),
    },
    // A bcrypt hash is full of `$`, which Compose would expand.
    proxy: sameName("MAILPIT_USER", "MAILPIT_PASSWORD_HASH"),
  };
  const of = (service: string) => (expected[service] ??= {});
  for (const app of apps) {
    const p = prefix(app);
    of("keycloak")[`${p}_CLIENT_SECRET`] = `${p}_CLIENT_SECRET`;
    if (app.kind !== "composition") continue;
    of(`${app.name}-db`)["POSTGRES_PASSWORD"] = `${p}_DB_PASSWORD`;
    Object.assign(of(app.django[0]), {
      IBERCIVIS_ACCOUNT_ISSUER: "BROKER_ISSUER",
      IBERCIVIS_ACCOUNT_CLIENT_SECRET: `${p}_CLIENT_SECRET`,
    });
    for (const service of app.django) {
      Object.assign(of(service), {
        DB_PASSWORD: `${p}_DB_PASSWORD`,
        SECRET_KEY: `${p}_SECRET_KEY`,
      });
    }
  }
  expectedValues(staging, env, expected, say);
}

/** A checkout a service runs on a laptop is what it runs here too. */
function checkoutsKept({ staging, development }: Composition, say: Say) {
  for (const [name, service] of Object.entries(development.services)) {
    for (const { type, source, target } of service.volumes ?? []) {
      if (type !== "bind" || !source?.includes("/apps/")) continue;
      const kept = (staging.services[name]?.volumes ?? []).some(
        (volume) => volume.target === target && volume.source === source,
      );
      if (!kept) say(`${name} lost the checkout it runs at ${target}`);
    }
  }
}

/** The proxy reaches the applications outside the composition here. */
function proxyOnTheEdge({ staging }: Composition, say: Say) {
  const edge = Object.entries(staging.networks ?? {}).find(
    ([, network]) => network.name === EDGE,
  );
  if (!edge || edge[1].external !== true) {
    say(`the composition does not join the external network ${EDGE}`);
  } else if (!(edge[0] in (staging.services["proxy"]?.networks ?? {}))) {
    say(`the proxy is not on ${EDGE}`);
  }
}

/** In the order their problems are said. */
const COMPOSITION_RULES: ReadonlyArray<(c: Composition, say: Say) => void> = [
  projectIsNamed,
  onePortOnLoopback,
  ({ staging }, say) => everyService(staging, say),
  keycloakStartsOptimized,
  keycloakHealthCheck,
  noDevelopmentSecret,
  eachDjangoService,
  variablesFromTheEnvFile,
  checkoutsKept,
  proxyOnTheEdge,
];

export function compositionProblems(
  development: Config,
  staging: Config,
  env: Env,
): string[] {
  const problems: string[] = [];
  for (const rule of COMPOSITION_RULES) {
    rule({ staging, development, env }, (text) => problems.push(text));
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

/** An application outside the composition, rendered from its own compose file. */
interface Outside {
  readonly app: OutsideApp;
  readonly config: Config;
  readonly env: Env;
}

function outsideIsNamed({ app, config }: Outside, say: Say) {
  if (config.name !== projectName(app)) {
    say(`the project is called ${config.name}`);
  }
}

/**
 * Its compose file is not ours to change, so what it publishes is read on
 * every deploy. A port with no host side opens a random one on every
 * interface, so any port at all is refused.
 */
function publishesNothing({ config }: Outside, say: Say) {
  for (const [name, service] of Object.entries(config.services)) {
    if ((service.ports ?? []).length > 0) say(`${name} publishes a port`);
  }
}

function itsVariables({ app, config, env }: Outside, say: Say) {
  const expected: Expected = {};
  for (const [service, keys] of Object.entries(app.environment)) {
    expected[service] = { ...keys };
  }
  for (const service of app.django) {
    Object.assign((expected[service] ??= {}), app.djangoEnvironment);
  }
  expectedValues(config, env, expected, say);
}

/** The proxy reaches it on the edge network, by an alias. */
function reachableOnTheEdge({ config }: Outside, say: Say) {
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
}

/** In the order their problems are said. */
const OUTSIDE_RULES: ReadonlyArray<(o: Outside, say: Say) => void> = [
  outsideIsNamed,
  publishesNothing,
  ({ config }, say) => everyService(config, say),
  itsVariables,
  ({ app, config, env }, say) => djangoServices(app, config, env, say),
  reachableOnTheEdge,
];

export function outsideProblems(
  app: OutsideApp,
  config: Config,
  env: Env,
): string[] {
  const problems: string[] = [];
  for (const rule of OUTSIDE_RULES) {
    rule({ app, config, env }, (text) => problems.push(`${app.name}: ${text}`));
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
