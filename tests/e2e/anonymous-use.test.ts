import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Browser } from "playwright";
import { WALKED } from "./apps.ts";
import {
  BROKER_HOST,
  claim,
  launch,
  requireAnswering,
  visit,
} from "./composition.ts";

/**
 * ADR-0006: anonymous use never reaches the Broker. Where an application lets
 * somebody in without an account, they get in, and nothing on the way asks
 * the Broker anything: not a redirect, not a script, not a silent check.
 */

let browser: Browser;

beforeAll(async () => {
  await requireAnswering(WALKED.map((app) => app.base));
  browser = await launch();
});

afterAll(async () => {
  await browser?.close();
});

describe.each(WALKED)("$name, used anonymously", (app) => {
  it("lets a visitor in without touching the Broker", async () => {
    const { page, requested, close } = await visit(browser);
    try {
      await claim(`ADR-0006: ${app.name} can be used without an account`, () =>
        app.useAnonymously(page),
      );
      await claim(
        `ADR-0006: anonymous use of ${app.name} never reaches the Broker`,
        async () => {
          expect([...requested], "hosts requested").not.toContain(BROKER_HOST);
        },
      );
    } finally {
      await close();
    }
  });
});
