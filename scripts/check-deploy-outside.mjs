// Rules for the staging configuration of each application outside the
// composition (ADR-0009). check-deploy.sh passes one rendered file per
// application, in the order of `apps`. A message names a variable and never
// prints its value.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const configs = process.argv
  .slice(2)
  .map((path) => JSON.parse(readFileSync(path, "utf8")));
const caddyfile = readFileSync("deploy/Caddyfile.staging", "utf8");
const recipe = "deploy/static-front-end.Dockerfile";
const problems = [];
const buildDirs = new Set();
const buildVariables = new Set();

const apps = [
  {
    name: "citscisort",
    django: ["api", "worker", "scheduler"],
    settings: "staging_citscisort",
    front: { api: "citscisort-api:8000", react: "citscisort-react:80" },
    staticFront: {
      react: {
        VITE_IBERCIVIS_ACCOUNT_ISSUER: "BROKER_ISSUER",
        VITE_IBERCIVIS_ACCOUNT_CLIENT_ID: "CITSCISORT_CLIENT_ID",
      },
    },
    expected: {
      "db POSTGRES_PASSWORD": "CITSCISORT_DB_PASSWORD",
      DB_PASSWORD: "CITSCISORT_DB_PASSWORD",
      SECRET_KEY: "CITSCISORT_SECRET_KEY",
      IBERCIVIS_ACCOUNT_ISSUER: "BROKER_ISSUER",
      IBERCIVIS_ACCOUNT_CLIENT_ID: "CITSCISORT_CLIENT_ID",
      IBERCIVIS_ACCOUNT_CLIENT_SECRET: "CITSCISORT_CLIENT_SECRET",
      FRONTEND_URL: "CITSCISORT_WEB_BASE_URL",
    },
  },
  {
    name: "observatorio",
    django: ["web", "worker"],
    settings: "staging_observatorio",
    front: { web: "observatorio:8000" },
    expected: {
      "db POSTGRES_PASSWORD": "OBSERVATORIO_DB_PASSWORD",
      DATABASE_PASSWORD: "OBSERVATORIO_DB_PASSWORD",
      SECRET_KEY: "OBSERVATORIO_SECRET_KEY",
      SOCIAL_AUTH_IBERCIVIS_OIDC_ENDPOINT: "BROKER_ISSUER",
      SOCIAL_AUTH_IBERCIVIS_KEY: "OBSERVATORIO_CLIENT_ID",
      SOCIAL_AUTH_IBERCIVIS_SECRET: "OBSERVATORIO_CLIENT_SECRET",
      HOST: "OBSERVATORIO_BASE_URL",
    },
  },
  {
    name: "openred",
    django: [
      "api",
      "worker-tracks",
      "worker-weather",
      "worker-emails",
      "scheduler",
    ],
    settings: "staging_openred",
    sharedVolume: "/app/media",
    front: { api: "openred-api:8000", web: "openred-web:80" },
    staticFront: {
      web: {
        REACT_APP_API_URL: "OPENRED_API_BASE_URL",
        REACT_APP_IBERCIVIS_ACCOUNT_ISSUER: "BROKER_ISSUER",
        REACT_APP_IBERCIVIS_ACCOUNT_CLIENT_ID: "OPENRED_CLIENT_ID",
      },
    },
    expected: {
      "db POSTGRES_PASSWORD": "OPENRED_DB_PASSWORD",
      DB_PASSWORD: "OPENRED_DB_PASSWORD",
      SECRET_KEY: "OPENRED_SECRET_KEY",
      IBERCIVIS_ACCOUNT_ISSUER: "BROKER_ISSUER",
      IBERCIVIS_ACCOUNT_CLIENT_ID: "OPENRED_CLIENT_ID",
      IBERCIVIS_ACCOUNT_CLIENT_SECRET: "OPENRED_CLIENT_SECRET",
      FRONTEND_URL: "OPENRED_WEB_BASE_URL",
    },
  },
];

if (configs.length !== apps.length) {
  problems.push(
    `${configs.length} configurations for ${apps.length} applications`,
  );
}

apps.forEach((app, index) => {
  const config = configs[index];
  if (!config) return;
  const services = Object.entries(config.services);
  const say = (text) => problems.push(`${app.name}: ${text}`);

  if (config.name !== `citsci-staging-${app.name}`) {
    say(`the project is called ${config.name}`);
  }

  for (const [name, service] of services) {
    if ((service.ports ?? []).length > 0) say(`${name} publishes a port`);
    if (service.restart !== "unless-stopped") {
      say(`${name} does not restart unless stopped`);
    }
    const text = JSON.stringify(service);
    for (const word of ["broker.localtest.me", "broker.localhost"]) {
      if (text.includes(word)) say(`${name} still mentions ${word}`);
    }
    // A recipe written here breaks unseen when the application moves a folder.
    if (service.build?.dockerfile_inline !== undefined) {
      say(`${name} is built from a Dockerfile written in its overlay`);
    }
    const test = service.healthcheck?.test?.join(" ") ?? "";
    if (test.includes("pg_isready") && !test.includes("-h 127.0.0.1")) {
      say(`${name} is checked on its socket, not over TCP`);
    }
  }

  // A bare key is checked on every Django service.
  const value = (service, key) =>
    (config.services[service]?.environment?.[key] ?? "").replaceAll("$$", "$");
  for (const [where, variable] of Object.entries(app.expected)) {
    const [service, key] = where.includes(" ")
      ? where.split(" ")
      : [null, where];
    for (const name of service ? [service] : app.django) {
      const got = value(name, key);
      if (got === "" || got !== process.env[variable]) {
        say(`${name}'s ${key} is not ${variable}`);
      }
    }
  }

  for (const [name, variables] of Object.entries(app.staticFront ?? {})) {
    const build = config.services[name]?.build;
    if (
      !build?.context ||
      resolve(build.context, build.dockerfile ?? "Dockerfile") !==
        resolve(recipe)
    ) {
      say(`${name} is not built from ${recipe}`);
      continue;
    }
    for (const arg of ["NODE_VERSION", "BUILD_DIR", "BUILD_ENV"]) {
      if (!build.args?.[arg]) say(`${name} gives no ${arg}`);
    }
    const lines = (build.args?.BUILD_ENV ?? "").split("\n");
    if (build.args?.BUILD_DIR) buildDirs.add(build.args.BUILD_DIR);
    for (const line of lines) {
      if (line.includes("=")) buildVariables.add(line.split("=")[0]);
    }
    for (const [key, variable] of Object.entries(variables)) {
      if (!lines.includes(`${key}=${process.env[variable]}`)) {
        say(`${name}'s BUILD_ENV does not set ${key} to ${variable}`);
      }
    }
  }

  for (const name of app.django) {
    const service = config.services[name];
    if (!service) {
      say(`${name} is missing`);
      continue;
    }
    if (value(name, "DJANGO_SETTINGS_MODULE") !== app.settings) {
      say(`${name} does not run ${app.settings}`);
    }
    if (value(name, "IBERCIVIS_ACCOUNT_ONLY") !== "True") {
      say(`${name}'s IBERCIVIS_ACCOUNT_ONLY is not True`);
    }
    const mount = (service.volumes ?? []).find(
      ({ target }) => target === "/staging-settings",
    );
    if (!mount?.source?.endsWith("/deploy/settings")) {
      say(`${name} does not mount its HTTPS settings from deploy/settings`);
    }
    if (app.sharedVolume) {
      const shared = (service.volumes ?? []).find(
        ({ target }) => target === app.sharedVolume,
      );
      if (shared?.type !== "volume" || shared.volume?.nocopy !== true) {
        say(`${name} does not mount ${app.sharedVolume} with nocopy`);
      }
    }
    if (
      !JSON.stringify(service.extra_hosts ?? []).includes(
        process.env.BROKER_HOST,
      )
    ) {
      say(`${name} cannot find the Broker through the host`);
    }
  }

  const edge = Object.entries(config.networks ?? {}).find(
    ([, network]) => network.name === "citsci-staging-edge",
  );
  if (!edge || edge[1].external !== true) {
    say("does not join the external network citsci-staging-edge");
  }
  for (const [name, upstream] of Object.entries(app.front)) {
    const alias = upstream.split(":")[0];
    const aliases = config.services[name]?.networks?.[edge?.[0]]?.aliases ?? [];
    if (!aliases.includes(alias))
      say(`${name} is not on the edge network as ${alias}`);
    if (!caddyfile.includes(` ${upstream}\n`)) {
      say(`deploy/Caddyfile.staging does not send anything to ${upstream}`);
    }
  }
  for (const [name, service] of services) {
    if (name in app.front) continue;
    if (edge && edge[0] in (service.networks ?? {})) {
      say(`${name} is on the edge network, and only the fronts may be`);
    }
  }
});

// The recipe may say `npm run build`, although one build folder is `build`, and
// its comments may name a build tool.
const recipeText = readFileSync(recipe, "utf8");
const recipeCode = recipeText
  .split("\n")
  .filter((line) => !line.trimStart().startsWith("#"))
  .join("\n")
  .replaceAll("npm run build", "");
const mentions = (text, word) =>
  new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(
    text,
  );
for (const { name } of apps) {
  if (mentions(recipeText, name)) problems.push(`${recipe} names ${name}`);
}
for (const variable of buildVariables) {
  if (mentions(recipeCode, variable)) {
    problems.push(`${recipe} names ${variable}, which BUILD_ENV gives`);
  }
}
if ([...buildDirs].some((folder) => mentions(recipeCode, folder))) {
  problems.push(`${recipe} names a build folder, which BUILD_DIR gives`);
}

for (const problem of problems) console.error(`check-deploy: ${problem}`);
process.exit(problems.length === 0 ? 0 : 1);
