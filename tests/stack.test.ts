import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { derive, readDeclaration } from "../broker/realm/derive.ts";
import { configured } from "./broker.ts";
import {
  BROKER_ONLY,
  COMPOSITION,
  ROOT,
  type Stack,
  compose,
  docker,
  inContainer,
  runningStack,
} from "./stack.ts";

/**
 * Seam 2 (`docs/specs/spec-shared-identification.md`, "Seam 2"): nothing here
 * asserts the Broker's behaviour, and every failure says how to bring the
 * declared stack back.
 */

const STACK: Stack = runningStack();

interface Container {
  name: string;
  service: string;
  configFiles: string;
  workingDir: string;
  configHash: string;
  /** Not a compose label: it comes from the base image, which is pinned. */
  imageVersion: string;
}

/** An override that borrows this name puts its containers in this project,
 *  whichever files it was started from. */
function projectName(): string {
  return (
    JSON.parse(compose(STACK, "config", "--format", "json")) as {
      name: string;
    }
  ).name;
}

/** Without one-off containers: an interrupted `docker compose run` leaves
 *  them behind. */
function containersOf(project: string): Container[] {
  const ids = docker(
    "ps",
    "--quiet",
    "--filter",
    `label=com.docker.compose.project=${project}`,
    "--filter",
    "label=com.docker.compose.oneoff=False",
  )
    .split("\n")
    .filter(Boolean);
  if (ids.length === 0) return [];
  const inspected = JSON.parse(docker("inspect", ...ids)) as ReadonlyArray<{
    Name: string;
    Config: { Labels: Record<string, string> };
  }>;
  return inspected.map(({ Name, Config: { Labels: labels } }) => ({
    name: Name.replace(/^\//, ""),
    service: labels["com.docker.compose.service"] ?? "",
    configFiles: labels["com.docker.compose.project.config_files"] ?? "",
    workingDir: labels["com.docker.compose.project.working_dir"] ?? "",
    configHash: labels["com.docker.compose.config-hash"] ?? "",
    imageVersion: labels["org.opencontainers.image.version"] ?? "",
  }));
}

/** Compose hashes only the services this mode starts. */
function declaredHashes(): Record<string, string> {
  return Object.fromEntries(
    compose(STACK, "config", "--hash", "*")
      .split("\n")
      .filter(Boolean)
      .map((line) => line.split(" ") as [string, string]),
  );
}

const RECREATE = `Recreate the declared stack with:  ${STACK.recreate}`;

describe(`the running stack is the one declared by ${STACK.files.join(" and ")}`, () => {
  let running: Container[];
  let declared: Record<string, string>;

  beforeAll(() => {
    running = containersOf(projectName());
    declared = declaredHashes();
  });

  it("was started from this repository's compose files, and no others", () => {
    const ours = STACK.files.map((file) => join(ROOT, file)).join(",");
    const foreign = running
      .filter(
        (container) =>
          container.configFiles !== ours || container.workingDir !== ROOT,
      )
      .map(
        (container) =>
          `${container.name}: started from ${container.configFiles} in ${container.workingDir}`,
      );

    expect(
      foreign,
      `Something other than ${ours} is configuring this stack: an override, or a copy of this repository elsewhere. ${RECREATE}`,
    ).toEqual([]);
  });

  it("runs every service it declares, and nothing else", () => {
    expect(
      running.map((container) => container.service).toSorted(),
      `The services up are not the ones declared for this BROKER_MODE. ${RECREATE}`,
    ).toEqual(Object.keys(declared).toSorted());
  });

  it("runs each service as it is declared today", () => {
    const stale = running
      .filter(
        (container) => container.configHash !== declared[container.service],
      )
      .map((container) => container.service);

    expect(
      stale,
      `These services were started from a configuration that is no longer the declared one: compose.yaml or .env changed since. ${RECREATE}`,
    ).toEqual([]);
  });
});

function pinnedKeycloak(): string {
  const dockerfile = readFileSync(join(ROOT, "broker", "Dockerfile"), "utf8");
  const pin = /^FROM quay\.io\/keycloak\/keycloak:(\S+)$/m.exec(
    dockerfile,
  )?.[1];
  if (!pin) {
    throw new Error(
      "broker/Dockerfile builds on no quay.io/keycloak/keycloak:<version>, so there is no pin to compare the running Broker with.",
    );
  }
  return pin;
}

describe("the Keycloak running", () => {
  it("is the version broker/Dockerfile pins", () => {
    const keycloak = containersOf(projectName()).find(
      (container) => container.service === "keycloak",
    );

    expect(
      keycloak?.imageVersion,
      `The Broker runs a Keycloak other than the one broker/Dockerfile pins: an image built before the pin moved. ${RECREATE}`,
    ).toBe(pinnedKeycloak());
  });
});

/** The image carries the realm derived at build, and the database keeps the
 *  first realm imported: `broker/README.md`, "The realm is applied from the
 *  declaration". */
describe("the realm running", () => {
  const MODE = configured("BROKER_MODE");
  const declared = derive(
    MODE,
    readDeclaration(),
    MODE === "testing" ? configured("MOCK_IDENTITY_SOURCE_ISSUER") : "",
  );

  it("is what the image carries, derived from broker/realm/ as it stands", () => {
    const carried: unknown = JSON.parse(
      compose(
        STACK,
        "exec",
        "-T",
        "keycloak",
        "cat",
        "/opt/keycloak/data/import/realm-citsci.json",
      ),
    );

    expect(
      carried,
      `The Broker's image carries a realm derived from an earlier broker/realm/, or for another BROKER_MODE. ${RECREATE}`,
    ).toEqual(declared);
  });

  it("was imported by the Keycloak container running now", () => {
    // Keycloak logs this once per import, and nothing when the realm is already
    // in the database, as it is for a container recreated over the volume.
    const realm = `Realm '${String(declared["realm"])}'`;
    const verdicts = compose(STACK, "logs", "--no-log-prefix", "keycloak")
      .split("\n")
      .filter((line) => line.includes(realm))
      .map((line) => line.slice(line.indexOf(realm)));

    expect(
      verdicts,
      `The realm in the database was imported by an earlier container, from an image or a .env that may no longer be the declared one, and --import-realm does not replace it. ${RECREATE}`,
    ).toContain(`${realm} imported`);
  });
});

describe("a shell inside a stack's container", () => {
  /** The two stacks share the proxy's port, so the one `runningStack()` did
   *  not pick is down. With neither up, this is the composition. */
  const NOT_UP = STACK === COMPOSITION ? BROKER_ONLY : COMPOSITION;

  it("refuses a stack that is down, naming the command that brings it back", () => {
    expect(() => inContainer(NOT_UP, "keycloak", "echo reached")).toThrow(
      NOT_UP.recreate,
    );
  });
});
