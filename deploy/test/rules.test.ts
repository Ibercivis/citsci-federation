import { execFileSync } from "node:child_process";
import { chmodSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseEnv } from "node:util";
import { beforeAll, describe, expect, it } from "vitest";
import { outsideApps } from "../apps.ts";
import { names } from "../env.ts";
import { type Config, isConfig } from "../config.ts";
import {
  caddyProblems,
  compositionProblems,
  outsideProblems,
} from "../rules.ts";
import {
  goodEnv,
  goodEnvLines,
  read,
  renderAll,
  scratch,
  withValue,
  writeEnv,
} from "./fixtures.ts";

const env = goodEnv();
const caddyfile = read("deploy/Caddyfile.staging");

let development: Config;
let staging: Config;
let outside: Config[];

beforeAll(async () => {
  const envFile = writeEnv(join(scratch(), "good.env"), goodEnvLines());
  const rendered = await renderAll(envFile);
  if (!rendered.development || !rendered.staging) {
    throw new Error(
      "the configuration does not render from the example env file",
    );
  }
  development = JSON.parse(rendered.development);
  staging = JSON.parse(rendered.staging);
  outside = rendered.outside.map((text, index) => {
    if (!text) throw new Error(`${outsideApps[index]?.name} does not render`);
    return JSON.parse(text);
  });
});

/** The address Caddy serves for a public one. */
const served = (address: string) => `http://${new URL(address).host}:8080`;

describe("the staging configuration, rendered from the example env file", () => {
  it("has the shape the rules read, in every project", () => {
    const problems: string[] = [];
    for (const config of [development, staging, ...outside]) {
      isConfig(config, (problem) => problems.push(problem));
    }
    expect(problems).toEqual([]);
  });

  it("is refused in another shape, by where it is and not by its value", () => {
    const problems: string[] = [];
    const copy = changed(staging, (c) => {
      c.services.proxy.volumes = ["secret-value:/x"];
      c.services.proxy.mem_limit = ["secret-value"];
    });
    expect(isConfig(copy, (problem) => problems.push(problem))).toBe(false);
    expect(problems).toEqual([
      "the configuration.services.proxy.volumes[0] is not an object",
      "the configuration.services.proxy.mem_limit is neither a string nor a number",
    ]);
  });

  it("breaks no rule in the composition", () => {
    expect(compositionProblems(development, staging, env)).toEqual([]);
  });

  it.each(outsideApps.map((app, index) => [app.name, app, index] as const))(
    "breaks no rule in %s",
    (_, app, index) => {
      expect(outsideProblems(app, outside[index]!, env)).toEqual([]);
    },
  );

  it("sends the proxy only where something answers", () => {
    expect(caddyProblems(caddyfile, staging, outside)).toEqual([]);
  });

  // The proxy's command turns each address into the one Caddy serves. It runs
  // here with a `caddy` that prints what it was given.
  it("serves every address an application is checked at, and the Broker's", () => {
    const dir = scratch();
    writeFileSync(join(dir, "caddy"), "#!/bin/sh\nenv | grep _SITE=\n");
    chmodSync(join(dir, "caddy"), 0o755);
    const command = staging.services["proxy"]!.command![0]!.replaceAll(
      "$$",
      "$",
    );
    const sites = parseEnv(
      execFileSync("sh", ["-c", command], {
        env: { ...env, PATH: `${dir}:${process.env["PATH"]}` },
        encoding: "utf8",
      }),
    ) as Record<string, string>;

    expect(new Set(Object.values(sites))).toEqual(
      new Set([
        ...names.addresses.map((name) => served(env[name]!)),
        served(env["BROKER_ISSUER"]!),
      ]),
    );
    // And deploy/Caddyfile.staging serves each of them.
    expect(
      new Set(
        [...caddyfile.matchAll(/^\{\$([A-Z_]+_SITE)\} \{$/gm)].map((m) => m[1]),
      ),
    ).toEqual(new Set(Object.keys(sites)));
  });

  // COMPOSE_PROFILES is read by Compose itself, the port has a default, and
  // the two passwords are only the deploy's.
  const optional = [
    "COMPOSE_PROFILES",
    "STAGING_PROXY_PORT",
    "SEED_PASSWORD",
    "MAILPIT_PASSWORD",
  ];
  it("does not render without any other variable", async () => {
    const dir = scratch();
    const missing = Object.keys(env).filter((name) => !optional.includes(name));
    const rendered: string[] = [];
    // A few at a time: each is several `docker compose` processes.
    for (let start = 0; start < missing.length; start += 6) {
      await Promise.all(
        missing.slice(start, start + 6).map(async (name) => {
          const all = await renderAll(
            writeEnv(join(dir, `${name}.env`), withValue(name)),
          );
          if (all.staging && all.outside.every(Boolean)) rendered.push(name);
        }),
      );
    }
    expect(missing.length).toBeGreaterThan(30);
    expect(rendered).toEqual([]);
  });
});

/** A copy of a rendered configuration, changed by `change`. */
function changed(config: Config, change: (copy: any) => void): Config {
  const copy = structuredClone(config);
  change(copy);
  return copy;
}

/** The composition's problems once `change` is made to it. */
const compositionWith = (change: (copy: any) => void) =>
  compositionProblems(development, changed(staging, change), env);

describe("a rule on the composition", () => {
  it("refuses a second published port", () => {
    expect(
      compositionWith((c) => {
        c.services.mailpit.ports = [
          { host_ip: "", published: "8025", target: 8025 },
        ];
      }),
    ).toEqual([
      expect.stringMatching(/^published ports: .*mailpit  8025:8025/),
    ]);
  });

  it("refuses a development secret left in place", () => {
    expect(
      compositionWith((c) => {
        c.services["openred-api"].environment.SECRET_KEY =
          development.services["openred-api"]!.environment!["SECRET_KEY"];
      }),
    ).toContain("openred-api keeps the development SECRET_KEY");
  });

  it("refuses a value wired to the wrong variable", () => {
    expect(
      compositionWith((c) => {
        c.services["geonity-worker"].environment.SECRET_KEY =
          env["GEONITY_DB_PASSWORD"];
      }),
    ).toContain("geonity-worker's SECRET_KEY is not GEONITY_SECRET_KEY");
  });

  it("refuses an application signing in against another issuer", () => {
    expect(
      compositionWith((c) => {
        c.services["openred-api"].environment.IBERCIVIS_ACCOUNT_ISSUER =
          "https://elsewhere.example.org/realms/citsci";
      }),
    ).toContain("openred-api's IBERCIVIS_ACCOUNT_ISSUER is not BROKER_ISSUER");
  });

  it("refuses a service that lost the checkout it runs", () => {
    expect(
      compositionWith((c) => {
        c.services["lostatnight-worker"].volumes = c.services[
          "lostatnight-worker"
        ].volumes.filter((v: { target: string }) => v.target !== "/app");
      }),
    ).toContain("lostatnight-worker lost the checkout it runs at /app");
  });

  // Every service, not only those that grow: which ones grow is a guess.
  it.each(["geonity-admin", "keycloak", "openred-db", "proxy"])(
    "refuses %s with no memory limit",
    (name) => {
      expect(
        compositionWith((c) => {
          delete c.services[name].mem_limit;
        }),
      ).toEqual([`${name} has no memory limit`]);
    },
  );

  it("refuses a Django service without its HTTPS settings", () => {
    expect(
      compositionWith((c) => {
        c.services["openred-worker"].volumes = [];
      }),
    ).toContain(
      "openred-worker does not mount its HTTPS settings from deploy/settings",
    );
  });

  it("refuses a database checked on its socket", () => {
    expect(
      compositionWith((c) => {
        c.services["geonity-db"].healthcheck.test = [
          "CMD-SHELL",
          "pg_isready -U geonity",
        ];
      }),
    ).toEqual(["geonity-db is checked on its socket, not over TCP"]);
  });

  it("refuses a Keycloak health check that lost its test", () => {
    expect(
      compositionWith((c) => {
        c.services.keycloak.healthcheck = { start_period: "10m0s" };
      }),
    ).toEqual(["keycloak's health check is not the one of compose.yaml"]);
  });

  it("refuses a proxy that cannot reach the applications outside", () => {
    expect(
      compositionWith((c) => {
        delete c.services.proxy.networks.edge;
      }),
    ).toEqual(["the proxy is not on citsci-staging-edge"]);
  });
});

describe("a rule on an application outside the composition", () => {
  const [app] = outsideApps;
  const outsideWith = (change: (copy: any) => void) =>
    outsideProblems(app!, changed(outside[0]!, change), env);

  it("refuses a published port", () => {
    expect(
      outsideWith((c) => {
        c.services.api.ports = [{ mode: "ingress", target: 8000 }];
      }),
    ).toEqual([`${app!.name}: api publishes a port`]);
  });

  it("refuses a value wired to the wrong variable", () => {
    expect(
      outsideWith((c) => {
        c.services.scheduler.environment.SECRET_KEY =
          env["CITSCISORT_DB_PASSWORD"];
      }),
    ).toEqual([
      `${app!.name}: scheduler's SECRET_KEY is not CITSCISORT_SECRET_KEY`,
    ]);
  });

  it("refuses a value of a service that is not Django, wired wrong", () => {
    expect(
      outsideWith((c) => {
        c.services.db.environment.POSTGRES_PASSWORD =
          env["CITSCISORT_SECRET_KEY"];
      }),
    ).toEqual([
      `${app!.name}: db's POSTGRES_PASSWORD is not CITSCISORT_DB_PASSWORD`,
    ]);
  });

  it("refuses the laptop's Broker name", () => {
    expect(
      outsideWith((c) => {
        c.services.worker.extra_hosts = ["broker.localhost=host-gateway"];
      }),
    ).toEqual([
      `${app!.name}: worker still mentions broker.localhost`,
      `${app!.name}: worker cannot find the Broker through the host`,
    ]);
  });

  it.each(["react", "api", "redis"])(
    "refuses %s with no memory limit",
    (name) => {
      expect(
        outsideWith((c) => {
          delete c.services[name].mem_limit;
        }),
      ).toEqual([`${app!.name}: ${name} has no memory limit`]);
    },
  );

  it("refuses a Django service that is not there", () => {
    expect(
      outsideWith((c) => {
        delete c.services.scheduler;
      }),
    ).toContain(`${app!.name}: scheduler is missing`);
  });
});

describe("the proxy's routes", () => {
  it("refuses an alias on the edge network the proxy sends nothing to", () => {
    const extra = changed(outside[1]!, (c) => {
      c.services.worker.networks = {
        edge: { aliases: ["observatorio-worker"] },
      };
    });
    expect(caddyProblems(caddyfile, staging, [outside[0]!, extra])).toEqual([
      "citsci-staging-observatorio: worker is on citsci-staging-edge as observatorio-worker, and deploy/Caddyfile.staging sends nothing there",
    ]);
  });

  it("refuses an address sent to something nothing answers as", () => {
    expect(
      caddyProblems(
        `${caddyfile}\nx {\n\timport app nowhere:8000\n}\n`,
        staging,
        outside,
      ),
    ).toEqual([
      "deploy/Caddyfile.staging sends to nowhere, which nothing answers as",
    ]);
  });
});
