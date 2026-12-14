/**
 * The compose file a release publishes is rendered from
 * `conformance/compose.yaml`: what the composition declares is written in, and
 * what the application supplies when it runs the suite is left for compose to
 * read then. Needs neither the Broker nor a browser.
 */

import { describe, expect, it } from "vitest";
import { renderCompose, renderRelease } from "../conformance/render.ts";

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

  it("renders the real template from .env, every variable it names declared there", () => {
    const rendered = renderRelease({
      BROKER_IMAGE: "broker:test@sha256:0",
      RUNNER_IMAGE: "runner:test@sha256:0",
    });
    expect(rendered).toContain("image: broker:test@sha256:0");
    expect(rendered).toContain("image: runner:test@sha256:0");
  });
});
