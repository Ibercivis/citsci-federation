import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Browser } from "playwright";
import { SINGLE_SIGN_ON, sendToTheBroker, signOutAt } from "./apps.ts";
import {
  PERSON,
  brokerAsksForCredentials,
  claim,
  launch,
  requireAnswering,
  throughTheBroker,
  visit,
} from "./composition.ts";

/**
 * Story 17's half 1 (ADR-0025): signing out of any application ends the
 * Broker session, so the next sign-in anywhere asks for credentials.
 *
 * Walked from each end of the pair, because each application signs out its
 * own way. The second application is never entered in the case, so its
 * button asking proves the Broker session is gone and not only the first
 * application's. What the second application does with a session of its own
 * is half 2, which is not built.
 */

const [LOSTATNIGHT, GEONITY] = SINGLE_SIGN_ON;

let browser: Browser;

beforeAll(async () => {
  await requireAnswering([LOSTATNIGHT.base, GEONITY.base]);
  browser = await launch();
});

afterAll(async () => {
  await browser?.close();
});

describe("Signing out of one application", () => {
  for (const [from, other] of [
    [LOSTATNIGHT, GEONITY],
    [GEONITY, LOSTATNIGHT],
  ] as const) {
    it(`signs a Person out at ${from.name}, and then ${from.name} and ${other.name} both ask for credentials`, async () => {
      const { page, close } = await visit(browser);
      try {
        await claim(
          `story 17: a Person signs in at ${from.name} through the Broker`,
          async () => {
            await sendToTheBroker(page, from);
            const broker = await throughTheBroker(page, PERSON);
            expect(broker.askedForPassword, "asked for a password").toBe(true);
            await from.arrive(page);
          },
        );

        await claim(
          `ADR-0025: signing out at ${from.name} passes through the Broker and comes back, asked nothing`,
          () => signOutAt(page, from),
        );

        for (const app of [from, other]) {
          await claim(
            `story 17: after signing out at ${from.name}, the next sign-in at ${app.name} asks for credentials`,
            async () => {
              await sendToTheBroker(page, app);
              expect(
                await brokerAsksForCredentials(page),
                "the Broker served its sign-in form",
              ).toBe(true);
            },
          );
        }
      } finally {
        await close();
      }
    });
  }
});
