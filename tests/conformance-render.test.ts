import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  SUPPLIED_AT_RUN,
  renderCompose,
  renderRelease,
} from "../conformance/render.ts";
import { referencedNames } from "./realm.ts";

const ROOT = join(import.meta.dirname, "..");

describe("the compose file a release publishes", () => {
  it("writes in every value the release declares, in each form compose reads", () => {
    const template = [
      "issuer: ${BROKER_ISSUER}",
      "required: ${BROKER_ISSUER:?declare it}",
      "image: ${RUNNER_IMAGE:-none}",
    ].join("\n");
    expect(
      renderCompose(template, {
        BROKER_ISSUER: "https://broker.example/realms/citsci",
        RUNNER_IMAGE: "runner:1@sha256:abc",
      }),
    ).toBe(
      [
        "issuer: https://broker.example/realms/citsci",
        "required: https://broker.example/realms/citsci",
        "image: runner:1@sha256:abc",
      ].join("\n"),
    );
  });

  it("leaves what the application supplies for compose to read when it runs", () => {
    const template =
      "- ${CONFORMANCE_DESCRIPTOR:?name the descriptor}:/suite/candidate/descriptor.ts";
    expect(renderCompose(template, {})).toBe(template);
  });

  it("is refused, naming it, when a value the release declares is missing", () => {
    expect(() =>
      renderCompose("a: ${BROKER_ISSUER}\nb: ${SMTP_HOST:?x}", {
        BROKER_ISSUER: "x",
      }),
    ).toThrow(/SMTP_HOST/);
  });

  it("leaves compose's escaped dollar alone", () => {
    const template = 'command: echo "$${BROKER_ISSUER%/realms/*}"';
    expect(renderCompose(template, { BROKER_ISSUER: "x" })).toBe(template);
  });

  // Without a name, Keycloak imports the realm's default, and a candidate's
  // address never reaches its client. Without it in the runner, the runner
  // checks no address, and a pattern passes the suite.
  it.each(["keycloak", "runner"])(
    "passes %s every name the realm leaves for the candidate to set",
    (service) => {
      const realm = [
        readFileSync(join(ROOT, "broker/realm/base.json"), "utf8"),
        readFileSync(join(ROOT, "broker/realm/testing.json"), "utf8"),
      ]
        .flatMap(referencedNames)
        .filter((name) => name.startsWith(SUPPLIED_AT_RUN));
      const template = readFileSync(
        join(ROOT, "conformance/compose.yaml"),
        "utf8",
      );
      const block = new RegExp(
        `^ {2}${service}:\\n(?<body>(?: {4,}.*\\n|\\n)*)`,
        "m",
      ).exec(template)?.groups?.body;

      expect(realm.length).toBeGreaterThan(0);
      expect(block, `no ${service} service in the template`).toBeDefined();
      expect(
        realm.filter(
          (name) => !new RegExp(`^ {6}${name}:`, "m").test(block ?? ""),
        ),
      ).toEqual([]);
    },
  );

  it("renders the real template from .env, every variable it names declared there", () => {
    const rendered = renderRelease({
      BROKER_IMAGE: "broker:test@sha256:0",
      RUNNER_IMAGE: "runner:test@sha256:0",
    });
    expect(rendered).toContain("image: broker:test@sha256:0");
    expect(rendered).toContain("image: runner:test@sha256:0");
  });
});
