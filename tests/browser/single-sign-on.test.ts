import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Browser } from "playwright";
import { PERSON_IDENTIFIER } from "../broker.ts";
import { SINGLE_SIGN_ON, sendToTheBroker } from "./apps.ts";
import {
  PERSON,
  claim,
  launch,
  requireAnswering,
  throughTheBroker,
  visit,
} from "./composition.ts";

/**
 * The claim the project exists to demonstrate (story 14, ADR-0010): sign in
 * at one Brokered App, arrive at another already signed in, and find the same
 * Person Identifier at both.
 *
 * Each identifier is read where its application shows it to the Person, and
 * the two are compared with each other rather than with a stored value
 * (ADR-0020). Everything the Broker does over HTTP on the way is seam 1's.
 */

const [FIRST, SECOND] = SINGLE_SIGN_ON;

let browser: Browser;

beforeAll(async () => {
  await requireAnswering([FIRST.base, SECOND.base]);
  browser = await launch();
});

afterAll(async () => {
  await browser?.close();
});

describe("One sign-in, two applications", () => {
  it(`signs a Person in at ${FIRST.name} and lets them into ${SECOND.name} unasked, as the same Person`, async () => {
    const { page, close } = await visit(browser);
    try {
      const first = await claim(
        `story 14: a Person signs in at ${FIRST.name} through the Broker`,
        async () => {
          await sendToTheBroker(page, FIRST);
          const broker = await throughTheBroker(page, PERSON);
          // A fresh browser holds no Broker session, so this sign-in is a
          // real one. Without it the second arrival below would prove nothing.
          expect(broker.askedForPassword, "asked for a password").toBe(true);
          await FIRST.arrive(page);
          return FIRST.personIdentifier(page);
        },
      );

      const second = await claim(
        `story 14: the Person arrives at ${SECOND.name} without signing in again`,
        async () => {
          await sendToTheBroker(page, SECOND);
          // No Person given: a sign-in form on the way fails right there.
          await throughTheBroker(page);
          await SECOND.arrive(page);
          return SECOND.personIdentifier(page);
        },
      );

      await claim(
        `ADR-0002: ${FIRST.name} and ${SECOND.name} are told the same Person Identifier`,
        async () => {
          expect(first, `${FIRST.name}'s`).toMatch(PERSON_IDENTIFIER);
          expect(second, `${SECOND.name}'s`).toBe(first);
        },
      );
    } finally {
      await close();
    }
  });
});
