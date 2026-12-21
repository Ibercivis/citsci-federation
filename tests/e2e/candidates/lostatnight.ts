/**
 * LostAtNight's descriptor, written as any Candidate's is: against
 * `#conformance-suite` alone, so the same file is the composition's
 * candidate and the one the published release is proved with. It reads the
 * labels a Person reads, in English.
 */

import {
  type BrokeredApp,
  absent,
  configured,
  navigating,
  setting,
} from "#conformance-suite";

/** LostAtNight: Django and django-allauth, rendered on the server. */
export const LOSTATNIGHT: BrokeredApp = {
  name: "LostAtNight",
  base: configured("LOSTATNIGHT_BASE_URL"),

  signInPath: "/accounts/login/",
  // "Ibercivis" on the sign-in page, "Sign in with your Ibercivis account"
  // on the page that replaced the sign-up form. Neither page has another.
  ibercivisOffer: (page) => page.getByRole("link", { name: /Ibercivis/ }),
  profilePath: "/user-profile/",
  existingAccounts: {
    email: setting(
      "LOSTATNIGHT_EXISTING_EMAIL",
      "volunteer1@lostatnight.invalid",
    ),
    password: setting("LOSTATNIGHT_EXISTING_PASSWORD", "devpass12345"),
    shownAs: setting(
      "LOSTATNIGHT_EXISTING_SHOWN_AS",
      "volunteer1@lostatnight.invalid",
    ),
    registration: absent(
      "LostAtNight closes its own registration at all times, not with a " +
        "switch (issue #468)",
    ),
  },
  closedState: absent(
    "LostAtNight has no switch yet, so its own sign-in is always open " +
      "(issue #468)",
  ),

  anonymousUse: {
    async use(page) {
      // The task page asks for a photo to georeference once it loads. While one
      // is left, it opens the photo's details. When none is, it says so. A used
      // composition runs out, so either answer counts. The notice
      // that the visitor takes part anonymously is in the details whether or
      // not they open: the server renders it only for a visitor without an
      // account.
      const anonymousNotice = page.getByText(
        "You're participating anonymously",
      );
      await page.goto(`${LOSTATNIGHT.base}/gettask`);
      await anonymousNotice
        .or(page.getByText("No more tasks available right now"))
        .filter({ visible: true })
        .waitFor();
      await anonymousNotice.waitFor({ state: "attached" });
    },
  },

  mobile: absent("LostAtNight has no mobile app"),

  async arrive(page) {
    // Nothing of its own to ask: the callback signs the Person in and
    // redirects to the home page.
    await page.waitForURL((url) => !url.pathname.includes("/oidc/"));
  },

  async personIdentifier(page) {
    await page.goto(`${this.base}${this.profilePath}`);
    return (await page.locator(".ibercivis-account-id").innerText()).trim();
  },

  async pressSignOut(page) {
    // The profile offers "Log out", which leads to a page that asks once more.
    await page.goto(`${this.base}${this.profilePath}`);
    await navigating(page, () =>
      page.getByRole("link", { name: "Log out" }).click(),
    );
    await page.getByRole("button", { name: "Sign out" }).click();
  },
};

export default LOSTATNIGHT;
