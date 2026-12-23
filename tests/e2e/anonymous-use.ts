/** Anonymous use never reaches the Broker:
 *  `docs/specs/spec-shared-identification.md`, "Anonymity and visibility". */

import { expect, it } from "vitest";
import type { Browser, Page } from "playwright";
import type { BrokeredApp } from "./descriptor.ts";
import { BROKER_HOST, claim, visit } from "./composition.ts";

export interface AnonymousUse {
  /** Returns once the page has answered the visitor, even if the answer is that
   *  nothing is left to do: a used composition runs out. */
  use(page: Page): Promise<void>;
}

export function anonymousUse(
  candidate: BrokeredApp,
  browser: () => Browser,
  anonymous: AnonymousUse,
): void {
  const { name } = candidate;

  it(`lets a visitor into ${name} without touching the Broker`, async () => {
    const { page, requested, close } = await visit(browser());
    try {
      await claim(`${name} can be used without an account`, () =>
        anonymous.use(page),
      );
      await claim(
        `anonymous use of ${name} never reaches the Broker`,
        async () => {
          expect([...requested], "hosts requested").not.toContain(BROKER_HOST);
        },
      );
    } finally {
      await close();
    }
  });
}
