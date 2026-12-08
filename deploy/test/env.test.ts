import { chmodSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  developmentValues,
  envProblems,
  isPrivate,
  parse,
  required,
} from "../env.ts";
import { goodEnv, goodEnvLines, read, scratch, writeEnv } from "./fixtures.ts";

const development = developmentValues(read(".env"));

const problemsWith = (name: string, value: string) =>
  envProblems({ ...goodEnv(), [name]: value }, development);

describe("the env file", () => {
  it("is accepted when the example is filled in", () => {
    expect(envProblems(goodEnv(), development)).toEqual([]);
  });

  it.each([
    ["production", "BROKER_MODE", "production", "BROKER_MODE has to be demo"],
    [
      "another profile",
      "COMPOSE_PROFILES",
      "testing",
      "COMPOSE_PROFILES has to be demo",
    ],
    [
      "an http address",
      "OPENRED_WEB_BASE_URL",
      "http://openred.example.org",
      "OPENRED_WEB_BASE_URL is not an https:// address",
    ],
    [
      "an address with a path",
      "CITSCISORT_WEB_BASE_URL",
      "https://citscisort.example.org/",
      "CITSCISORT_WEB_BASE_URL has a path or a slash at the end",
    ],
    [
      "two Broker hosts",
      "BROKER_HOST",
      "other.example.org",
      "BROKER_ISSUER is not https://BROKER_HOST/realms/citsci",
    ],
    [
      "a development key",
      "OPENRED_SECRET_KEY",
      "local-development-only-not-a-secret",
      "OPENRED_SECRET_KEY is a development secret",
    ],
    [
      "a Django default key",
      "OBSERVATORIO_SECRET_KEY",
      "django-insecure-0123456789abcdef",
      "OBSERVATORIO_SECRET_KEY is a development secret",
    ],
    [
      "a short admin password",
      "KEYCLOAK_ADMIN_PASSWORD",
      "only-20-characters-x",
      "KEYCLOAK_ADMIN_PASSWORD is too short: 24 characters or more",
    ],
    [
      "a short secret",
      "SEED_PASSWORD",
      "short",
      "SEED_PASSWORD is too short: 16 characters or more",
    ],
    [
      "a secret with a quote in it",
      "CITSCISORT_DB_PASSWORD",
      "it's-0123456789-0123456789",
      "CITSCISORT_DB_PASSWORD holds a character other than letters, digits, _ and -",
    ],
    [
      "a hash that is not one",
      "MAILPIT_PASSWORD_HASH",
      "plain-text-password-0123",
      "MAILPIT_PASSWORD_HASH is not a hash made by caddy hash-password",
    ],
  ])("refuses %s", (_, name, value, problem) => {
    expect(problemsWith(name, value)).toContain(problem);
  });

  it("refuses a secret the repository's .env holds", () => {
    const [name, value] = Object.entries(parse(read(".env"))).find(
      ([key, secret]) => key.endsWith("_SECRET") && secret.length >= 16,
    )!;
    expect(name).toBeTruthy();
    expect(problemsWith("GEONITY_CLIENT_SECRET", value)).toContain(
      "GEONITY_CLIENT_SECRET is a development secret",
    );
  });

  it.each(required)("refuses an empty %s", (name) => {
    expect(problemsWith(name, "")).toContain(`${name} is empty`);
  });

  it("names every variable the example holds but the port, which has a default", () => {
    const example = Object.keys(parse(goodEnvLines().join("\n")));
    expect(example.filter((name) => !required.includes(name))).toEqual([
      "STAGING_PROXY_PORT",
    ]);
  });

  it("never shows a value", () => {
    const env = goodEnv();
    const problems = envProblems(
      Object.fromEntries(Object.keys(env).map((name) => [name, "x"])),
      development,
    );
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.filter((problem) => /: x|=x| x$/.test(problem))).toEqual(
      [],
    );
  });
});

describe("the env file's mode", () => {
  const dir = scratch();
  const file = (mode: number) => {
    const path = writeEnv(
      join(dir, `mode-${mode.toString(8)}.env`),
      goodEnvLines(),
    );
    chmodSync(path, mode);
    return path;
  };

  it("is private when only its owner can read and write it", () => {
    expect(isPrivate(file(0o600))).toBe(true);
  });

  it("is not private when its group can read it", () => {
    expect(isPrivate(file(0o640))).toBe(false);
  });

  // The deploy reads it as its configuration, so a line somebody appends is
  // one the deploy user, who is in the docker group, acts on.
  it("is not private when its group can write it", () => {
    expect(isPrivate(file(0o620))).toBe(false);
  });

  it("is judged by its target when it is a symlink", () => {
    const link = join(dir, "linked.env");
    symlinkSync(file(0o600), link);
    expect(isPrivate(link)).toBe(true);
  });
});
