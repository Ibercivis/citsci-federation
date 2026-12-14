/**
 * The Conformance Suite's anonymous-use part. ADR-0006: anonymous use never
 * reaches the Broker. Where an application lets somebody in without an
 * account, they get in, and nothing on the way asks the Broker anything: not
 * a redirect, not a script, not a silent check.
 */

import { expect, it } from "vitest";
import type { Browser, Page } from "playwright";
import type { BrokeredApp } from "./descriptor.ts";
import { BROKER_HOST, claim, visit } from "./composition.ts";

/** What the suite needs from a candidate that can be used without an
 *  account. */
export interface AnonymousUse {
  /** Uses the application the way it allows without an account, and returns
   *  once the page has answered the anonymous visitor. The answer may be that
   *  there is nothing left to do: a used composition runs out (ADR-0020). */
  use(page: Page): Promise<void>;
}

/** Registers the part's cases, inside the `describe` that names it. */
export function anonymousUse(
  candidate: BrokeredApp,
  browser: () => Browser,
  anonymous: AnonymousUse,
): void {
  const { name } = candidate;

  it(`lets a visitor into ${name} without touching the Broker`, async () => {
    const { page, requested, close } = await visit(browser());
    try {
      await claim(`ADR-0006: ${name} can be used without an account`, () =>
        anonymous.use(page),
      );
      await claim(
        `ADR-0006: anonymous use of ${name} never reaches the Broker`,
        async () => {
          expect([...requested], "hosts requested").not.toContain(BROKER_HOST);
        },
      );
    } finally {
      await close();
    }
  });
}
