/** Imports `#conformance-suite` alone, because `conformance-release.yaml` also
 *  gives this file to the published runner, as an outside application does. */

import {
  type BrokeredApp,
  absent,
  configured,
  navigating,
  setting,
} from "#conformance-suite";

export const LOSTATNIGHT: BrokeredApp = {
  name: "LostAtNight",
  base: configured("LOSTATNIGHT_BASE_URL"),

  signInPath: "/accounts/login/",
  // The label is longer on the page that replaced the sign-up form.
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
    "LostAtNight's switch closes none of its own ways in yet (issue #468)",
  ),

  anonymousUse: {
    async use(page) {
      // The server renders this notice only for a visitor without an account,
      // in a dialog that stays hidden when no photo is left.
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
    // Enough only while the switch is open. Closed, LostAtNight can ask whether
    // to connect an existing account, at an address without `/oidc/`.
    await page.waitForURL((url) => !url.pathname.includes("/oidc/"));
  },

  async personIdentifier(page) {
    await page.goto(`${this.base}${this.profilePath}`);
    return (await page.locator(".ibercivis-account-id").innerText()).trim();
  },

  async pressSignOut(page) {
    await page.goto(`${this.base}${this.profilePath}`);
    await navigating(page, () =>
      page.getByRole("link", { name: "Log out" }).click(),
    );
    await page.getByRole("button", { name: "Sign out" }).click();
  },
};

export default LOSTATNIGHT;
