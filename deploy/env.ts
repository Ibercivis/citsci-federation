// What the env file has to be before anything is fetched, built or wiped.
// Every problem names a variable and never shows its value: the deploy's
// output is a public workflow log.
import { existsSync, readFileSync, statSync } from "node:fs";
import { parseEnv } from "node:util";
import { apps, prefix } from "./apps.ts";

export type Env = Readonly<Record<string, string>>;

const unique = (names: readonly string[]) => [...new Set(names)];

/** Keycloak's own, named the same in the env file as in its environment. */
export const identityProviders = [
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "GITHUB_CLIENT_ID",
  "GITHUB_CLIENT_SECRET",
] as const;

/** The variables the deploy requires, by the checks each kind is given. */
export const names = {
  secrets: [
    ...apps.flatMap((app) =>
      ["CLIENT_SECRET", "DB_PASSWORD", "SECRET_KEY"].map(
        (suffix) => `${prefix(app)}_${suffix}`,
      ),
    ),
    "KEYCLOAK_ADMIN_PASSWORD",
    "BROKER_DB_PASSWORD",
    "SEED_PASSWORD",
    "MAILPIT_PASSWORD",
  ],
  addresses: unique([
    ...apps.flatMap((app) => app.checks.map((check) => check.address)),
    "MAIL_BASE_URL",
  ]),
  others: [
    "BROKER_MODE",
    "COMPOSE_PROFILES",
    "SMTP_HOST",
    "SMTP_PORT",
    "BROKER_ISSUER",
    "BROKER_HOST",
    ...apps.map((app) => `${prefix(app)}_CLIENT_ID`),
    "MAILPIT_USER",
    "MAILPIT_PASSWORD_HASH",
    ...identityProviders,
  ],
} as const;

export const required: readonly string[] = [
  ...names.secrets,
  ...names.addresses,
  ...names.others,
];

export const parse = (text: string): Env => parseEnv(text) as Env;

/**
 * The values of the repository's own .env. A password used on a laptop is
 * public: it is in this repository.
 */
export const developmentValues = (text: string): ReadonlySet<string> =>
  new Set(Object.values(parse(text)).filter(Boolean));

/**
 * Whether only its owner can do anything with the file. Every secret of the
 * composition is in it, on a host with other people's logins; Mailpit's
 * password alone is every account (ADR-0023). A symlink is judged by what it
 * points at: its own mode is 0777 and chmod cannot change it.
 */
export const isPrivate = (path: string): boolean =>
  (statSync(path).mode & 0o077) === 0;

export function envProblems(
  env: Env,
  development: ReadonlySet<string>,
): string[] {
  const problems: string[] = [];
  const value = (name: string) => env[name] ?? "";

  for (const name of required) {
    if (value(name) === "") problems.push(`${name} is empty`);
  }
  if (problems.length > 0) return problems;

  if (value("BROKER_MODE") !== "demo")
    problems.push("BROKER_MODE has to be demo");
  if (value("COMPOSE_PROFILES") !== "demo") {
    problems.push("COMPOSE_PROFILES has to be demo");
  }

  for (const name of names.addresses) {
    const address = value(name);
    if (!/^https:\/\/./.test(address)) {
      problems.push(`${name} is not an https:// address`);
    } else if (address.slice("https://".length).includes("/")) {
      problems.push(`${name} has a path or a slash at the end`);
    }
  }
  if (
    value("BROKER_ISSUER") !== `https://${value("BROKER_HOST")}/realms/citsci`
  ) {
    problems.push("BROKER_ISSUER is not https://BROKER_HOST/realms/citsci");
  }

  for (const name of names.secrets) {
    const secret = value(name);
    if (!/^[A-Za-z0-9_-]+$/.test(secret)) {
      problems.push(
        `${name} holds a character other than letters, digits, _ and -`,
      );
    } else if (
      secret.startsWith("local-development") ||
      secret.startsWith("django-insecure") ||
      development.has(secret)
    ) {
      problems.push(`${name} is a development secret`);
    } else if (secret.length < 16) {
      problems.push(`${name} is too short: 16 characters or more`);
    }
  }
  if (value("KEYCLOAK_ADMIN_PASSWORD").length < 24) {
    problems.push(
      "KEYCLOAK_ADMIN_PASSWORD is too short: 24 characters or more",
    );
  }
  if (!value("MAILPIT_PASSWORD_HASH").startsWith("$2")) {
    problems.push(
      "MAILPIT_PASSWORD_HASH is not a hash made by caddy hash-password",
    );
  }
  return problems;
}

/**
 * The env file's values, and every reason it cannot be used. `development`
 * is the repository's own .env.
 */
export function readEnvFile(
  path: string,
  development = ".env",
): { values: Env; problems: string[] } {
  if (!existsSync(path)) {
    return {
      values: {},
      problems: ["no env file. deploy/README.md says how to make one"],
    };
  }
  if (!isPrivate(path)) {
    return {
      values: {},
      problems: ["the env file is not private: chmod 600 it"],
    };
  }
  const values = parse(readFileSync(path, "utf8"));
  return {
    values,
    problems: envProblems(
      values,
      developmentValues(readFileSync(development, "utf8")),
    ),
  };
}

/**
 * The environment the deploy's commands run in. Compose prefers the
 * environment's values to the file's. Clearing them, and handing it the
 * file's, leaves the file as the only source.
 */
export function environmentOf(values: Env): NodeJS.ProcessEnv {
  const fromTheFile = new Set([
    ...required,
    ...Object.keys(values),
    "STAGING_PROXY_PORT",
  ]);
  return {
    ...Object.fromEntries(
      Object.entries(process.env).filter(
        ([name]) => !name.startsWith("COMPOSE_") && !fromTheFile.has(name),
      ),
    ),
    ...values,
  };
}
