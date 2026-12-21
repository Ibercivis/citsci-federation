/**
 * What the closed state counts as a refusal at an application's API: a 4xx
 * answer whose body holds the switch's refusal. Needs neither the Broker nor
 * a browser.
 */

import { expect, it } from "vitest";
import { type WayIn, expectRefused } from "./e2e/closed-state.ts";

const answering = (status: number, body: string): WayIn => ({
  refusal: /"code":\s*"closed"/,
  attempt: async () => new Response(body, { status }),
});

const trying = {
  account: { email: "a@x.invalid", password: "p", shownAs: "a" },
  newAddress: "n@x.invalid",
};

it("holds a 4xx answer that carries the switch's refusal", async () => {
  await expectRefused("It", answering(403, '{"code": "closed"}'), trying);
});

it.each([
  ["a 2xx, which let the request through", 200, '{"code": "closed"}'],
  ["a 5xx, which is a crash", 500, '{"code": "closed"}'],
  [
    "a 4xx without the refusal, which is another error",
    400,
    '{"email": ["Enter a valid email address."]}',
  ],
])("fails on %s", async (_, status, body) => {
  await expect(
    expectRefused("It", answering(status, body), trying),
  ).rejects.toThrow(`It answered ${status}, not the switch's refusal`);
});

it("fails on a refusal that came after a redirect, which let the first request through", async () => {
  const redirected = new Response('{"code": "closed"}', { status: 403 });
  Object.defineProperty(redirected, "redirected", { value: true });

  await expect(
    expectRefused(
      "It",
      { ...answering(403, ""), attempt: async () => redirected },
      trying,
    ),
  ).rejects.toThrow("It answered 403 after a redirect");
});
