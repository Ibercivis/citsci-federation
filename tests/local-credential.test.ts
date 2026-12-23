import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  ACCOUNT_CONSOLE,
  CLIENT_TYPES,
  CONFIDENTIAL_CLIENT,
  type Client,
} from "./clients.ts";
import {
  ACCEPTS_THE_TERMS,
  Browser,
  type HtmlForm,
  type Landing,
  type Page,
  type Pkce,
  attempt,
  authenticate,
  createPkce,
  everyPlace,
  follow,
  formsOn,
  readableTextOf,
  redeemCode,
  requestAuthorization,
  termsFormOn,
  verifyIdToken,
} from "./brokered-app.ts";
import { ISSUER, PERSON_IDENTIFIER } from "./broker.ts";
import { linkMailedTo, mailRead, mailsSince, mailsTo } from "./mailbox.ts";
import { declaredText } from "./realm.ts";
import {
  A_PASSWORD,
  askForRecovery,
  type Registering,
  choosePassword as chooseOnForm,
  freshAddress,
  openConfirmation,
  pageOf,
  recoverPassword,
  register as registerAt,
  registrationForm,
} from "./registering.ts";
import {
  AFFIRMING_SOURCE_A,
  AFFIRMING_SOURCE_B,
  aNewcomerWhoseAddressIsAffirmed,
  arriving,
} from "./mock-identity-source.ts";

/**
 * The Local Credential (ADR-0005): an email address and a password the Broker
 * holds itself, for whoever has no other Identity Source to arrive through.
 *
 * The walk itself lives in `registering.ts`, because three other suites need
 * it: the cases about the join need a registration nobody answers,
 * `way-back.test.ts` needs one finished in a second browser, and
 * the Conformance Suite's mobile part (`e2e/mobile-split-flow.ts`) needs only
 * the Person at the end of it.
 * What is here is what the credential is held to once the walk is done.
 *
 * Each case registers at an address of its own: the suite shares one Broker,
 * and a Person outlives the case that created them.
 */

/** Registers at the address, and says where that left the Person. */
const register = (address: string) => registerAt(CONFIDENTIAL_CLIENT, address);

/**
 * Accepts the sign-in service's terms and presses Yes on the consent page,
 * each if that is where the Person is, and says where they came to rest. A
 * Person who reaches the application this way was granted a sign-in; one left
 * on any other page was not.
 */
async function pastConsent(
  browser: Browser,
  landing: Landing,
  client: Client = CONFIDENTIAL_CLIENT,
): Promise<Landing> {
  let current = landing;
  // The terms, then the grant: two pages at most.
  for (let page = 0; page < 2 && current.at === "a page"; page += 1) {
    const terms = termsFormOn(current.page);
    const consent = formsOn(current.page).find(
      (form) => "accept" in form.controls,
    );
    const pressed = terms
      ? { form: terms, control: ACCEPTS_THE_TERMS }
      : consent
        ? { form: consent, control: "accept" }
        : null;
    if (!pressed) return current;
    current = await follow(
      browser,
      await browser.postForm(pressed.form.action, {
        ...pressed.form.fields,
        [pressed.control]: "",
      }),
      client,
    );
  }
  return current;
}

/** The authorization code a landing carries, or null when the Person was
 *  sent back with none — or never sent back at all. */
const codeIn = (landing: Landing): string | null =>
  landing.at === "the application"
    ? new URL(landing.location).searchParams.get("code")
    : null;

/** Follows the link the Broker mailed, and returns the form asking for a
 *  password. `mailsAlreadyThere` is the mark a case asking for a second mail
 *  reads before it asks (`issue #319`). */
const confirmationForm = (
  browser: Browser,
  address: string,
  mailsAlreadyThere?: readonly string[],
) => openConfirmation(browser, CONFIDENTIAL_CLIENT, address, mailsAlreadyThere);

/** Chooses a password on that form, and says where it left the Person. */
async function choosePassword(
  browser: Browser,
  form: HtmlForm,
  password: string,
): Promise<Landing> {
  return pastConsent(
    browser,
    await follow(
      browser,
      await chooseOnForm(browser, form, password),
      CONFIDENTIAL_CLIENT,
    ),
  );
}

/**
 * Everything a Person does between registering and being signed in:
 * confirming the address, choosing a password, and coming back to the
 * application with a code, which is redeemed here as the application would.
 */
async function confirm(
  registering: Registering,
  address: string,
  password = A_PASSWORD,
): Promise<Record<string, unknown>> {
  const { browser } = registering;
  const form = await confirmationForm(browser, address);
  const code = codeIn(await choosePassword(browser, form, password));
  if (!code) {
    throw new Error("Confirming did not send the Person back signed in.");
  }
  const tokens = await redeemCode(CONFIDENTIAL_CLIENT, {
    code,
    code_verifier: registering.pkce.verifier,
  });
  return verifyIdToken(tokens.body.id_token ?? "", CONFIDENTIAL_CLIENT);
}

/** Signing in on the Broker's own form, with the address as the username. */
const signingIn = (address: string, password = A_PASSWORD) => ({
  as: { username: address, password },
  pkce: createPkce("S256"),
});

describe("registering a Local Credential", () => {
  it("asks for an email address, and for no username", async () => {
    const { form } = await registrationForm(CONFIDENTIAL_CLIENT);

    expect(Object.keys(form.fields)).toContain("email");
    expect(Object.keys(form.fields)).not.toContain("username");
  });

  it("grants nothing until the address is confirmed", async () => {
    const address = freshAddress();

    const { browser, landing } = await register(address);
    // The Person goes back to the application that sent them, as if to try
    // again, without having opened the mail.
    const again = await pastConsent(
      browser,
      await follow(
        browser,
        await requestAuthorization(browser, CONFIDENTIAL_CLIENT, {
          nonce: randomUUID(),
          code_challenge: createPkce("S256").challenge,
          code_challenge_method: "S256",
        }),
        CONFIDENTIAL_CLIENT,
      ),
    );

    expect(codeIn(await pastConsent(browser, landing))).toBeNull();
    expect(codeIn(again)).toBeNull();
  });

  it("signs the Person in once they confirm, as a Person Identifier", async () => {
    const address = freshAddress();

    const claims = await confirm(await register(address), address);

    expect(claims.sub).toMatch(PERSON_IDENTIFIER);
    // The address a Brokered App is told about is the one the mail proved, and
    // it arrives affirmed. A registration nobody answered reaches no
    // application at all, and holds the address against nobody:
    // `tests/verified-email-join.test.ts` is where that half is read.
    expect(claims).toMatchObject({ email: address, email_verified: true });
  });

  // ADR-0005: a first password is set, not changed.
  it("words the password page the confirmation leads to for a first password", async () => {
    const address = freshAddress();
    const { browser } = await register(address);

    const choosing = await pageOf(
      browser,
      await browser.get(await linkMailedTo(address)),
      CONFIDENTIAL_CLIENT,
    );

    expect(readableTextOf(choosing.html)).toContain(
      declaredText("updatePasswordTitle"),
    );
    expect(readableTextOf(choosing.html)).toContain(
      declaredText("updatePasswordMessage"),
    );
    // Recovery's message opens with the same words; this page has no
    // password to replace.
    expect(readableTextOf(choosing.html)).not.toContain(
      declaredText("resetPasswordMessage"),
    );
  });
});

/** What a Brokered App reads in each place: the claims it finds there, by name. */
const claimNames = (places: Array<[string, Record<string, unknown>]>) =>
  places.map(([place, body]) => [place, Object.keys(body).toSorted()]);

describe.each(CLIENT_TYPES)(
  "a %s Brokered App cannot tell a Local Credential from another source",
  (_shape, client) => {
    it("finds the Person Identifier in the same places, among the same claims", async () => {
      const address = freshAddress();
      await confirm(await register(address), address);

      const local = await everyPlace(client, signingIn(address));
      const delegated = await everyPlace(
        client,
        arriving(AFFIRMING_SOURCE_A, "merge-verified"),
      );

      expect(local.idToken.sub).toMatch(PERSON_IDENTIFIER);
      for (const [place, body] of local.places) {
        expect(body.sub, `sub in ${place}`).toBe(local.idToken.sub);
        expect(body.voperson_id, `voperson_id in ${place}`).toBe(
          local.idToken.sub,
        );
      }
      expect(claimNames(local.places)).toEqual(claimNames(delegated.places));
    });
  },
);

describe("the declared password policy", () => {
  it("refuses a password shorter than twelve characters", async () => {
    const address = freshAddress();
    const { browser } = await register(address);
    const form = await confirmationForm(browser, address);

    const landing = await choosePassword(browser, form, "elevenchars");

    expect(codeIn(landing)).toBeNull();
    // Still asked for one, rather than turned away.
    expect(
      landing.at === "a page" &&
        formsOn(landing.page).some((each) => "password-new" in each.fields),
    ).toBe(true);
  });

  it("accepts twelve characters of a single kind: there are no composition rules", async () => {
    const address = freshAddress();

    const claims = await confirm(
      await register(address),
      address,
      "aaaaaaaaaaaa",
    );

    expect(claims.sub).toMatch(PERSON_IDENTIFIER);
  });
});

/** A Person who has registered, confirmed their address and chosen a
 *  password: somebody with a Local Credential to sign in with. */
async function personWithALocalCredential(password = A_PASSWORD) {
  const address = freshAddress();
  const claims = await confirm(await register(address), address, password);
  return { address, sub: claims.sub };
}

const recover = (address: string, password: string) =>
  recoverPassword(CONFIDENTIAL_CLIENT, address, password);

describe("recovering a forgotten password", () => {
  it("is done by mail, and the new password replaces the old one", async () => {
    const { address, sub } = await personWithALocalCredential();

    await recover(address, "a new password, chosen by mail");

    const withNew = await authenticate(
      CONFIDENTIAL_CLIENT,
      signingIn(address, "a new password, chosen by mail"),
    );
    const withOld = await attempt(CONFIDENTIAL_CLIENT, signingIn(address));
    expect(withNew.claims.sub).toBe(sub);
    expect(withOld.outcome).toBe("refused-in-the-browser");
  });

  // ADR-0005.
  it("at an address nobody confirmed, verifies the address before it asks for a password", async () => {
    const address = freshAddress();
    await register(address);
    // Waits for the registration's mail, which nobody answers, so that the
    // mark below holds it.
    await linkMailedTo(address);
    const mailsBeforeRecovery = await mailsTo(address);

    const { browser } = await askForRecovery(CONFIDENTIAL_CLIENT, address);
    const recoveryLink = await linkMailedTo(address, mailsBeforeRecovery);
    const mailsBeforeFollowingIt = await mailsTo(address);
    const reached = await pageOf(
      browser,
      await browser.get(recoveryLink),
      CONFIDENTIAL_CLIENT,
    );

    // Keycloak's page saying a verification mail is on its way: no form.
    expect(formsOn(reached)).toEqual([]);
    const form = await confirmationForm(
      browser,
      address,
      mailsBeforeFollowingIt,
    );
    expect(await mailsSince(address, mailsBeforeRecovery)).toHaveLength(2);

    await choosePassword(browser, form, "a password, chosen after verifying");
    const { claims } = await authenticate(
      CONFIDENTIAL_CLIENT,
      signingIn(address, "a password, chosen after verifying"),
    );
    expect(claims.sub).toMatch(PERSON_IDENTIFIER);
    expect(claims).toMatchObject({ email: address, email_verified: true });
  });

  // ADR-0005: how a Person who arrived through a source adds a password.
  it("gives a Person who arrived through a source a Local Credential, under the same Person Identifier", async () => {
    const newcomer = aNewcomerWhoseAddressIsAffirmed();
    const first = await authenticate(
      CONFIDENTIAL_CLIENT,
      newcomer.through(AFFIRMING_SOURCE_A),
    );

    await recover(newcomer.address, "a first password, chosen by mail");

    const withPassword = await authenticate(
      CONFIDENTIAL_CLIENT,
      signingIn(newcomer.address, "a first password, chosen by mail"),
    );
    const throughTheSource = await authenticate(
      CONFIDENTIAL_CLIENT,
      newcomer.through(AFFIRMING_SOURCE_A),
    );
    expect(first.claims.sub).toMatch(PERSON_IDENTIFIER);
    expect(withPassword.claims.sub).toBe(first.claims.sub);
    expect(throughTheSource.claims.sub).toBe(first.claims.sub);
  });

  // ADR-0005: recovery reads as setting a first password, not only changing one.
  it("words both pages and the mail between them for a first password as well as a changed one", async () => {
    const newcomer = aNewcomerWhoseAddressIsAffirmed();
    await authenticate(
      CONFIDENTIAL_CLIENT,
      newcomer.through(AFFIRMING_SOURCE_A),
    );
    const mailsBefore = await mailsTo(newcomer.address);

    const { browser, page: asking } = await askForRecovery(
      CONFIDENTIAL_CLIENT,
      newcomer.address,
    );
    const link = await linkMailedTo(newcomer.address, mailsBefore);
    const [mailed] = await mailsSince(newcomer.address, mailsBefore);
    const mail = await mailRead(mailed ?? "");
    const choosing = await pageOf(
      browser,
      await browser.get(link),
      CONFIDENTIAL_CLIENT,
    );

    expect(readableTextOf(asking.html)).toContain(
      declaredText("emailInstruction"),
    );
    expect(mail.Subject).toBe(declaredText("passwordResetSubject"));
    // Mail travels with CRLF line ends, and the catcher adds attributes to a
    // link, so each body is held to its words rather than its bytes.
    const text = mail.Text.replaceAll("\r\n", "\n");
    for (const part of between(declaredText("passwordResetBody"))) {
      expect(text).toContain(part);
    }
    for (const part of between(
      readableTextOf(declaredText("passwordResetBodyHtml")),
    )) {
      expect(readableTextOf(mail.HTML)).toContain(part);
    }
    expect(readableTextOf(choosing.html)).toContain(
      declaredText("updatePasswordTitle"),
    );
    expect(readableTextOf(choosing.html)).toContain(
      declaredText("resetPasswordMessage"),
    );
  });
});

/** The fixed words of a mail template: what remains between the `{n}` the
 *  Broker fills in with a link, a realm name or a lifetime. */
const between = (template: string): string[] =>
  template
    .split(/\{\d\}/)
    .map((part) => part.trim())
    .filter(Boolean);

/** Authorization at the Account Console, in a browser of the Person's. */
async function toTheConsole(
  browser: Browser,
  pkce: Pkce,
  params: Record<string, string> = {},
): Promise<Landing> {
  return follow(
    browser,
    await requestAuthorization(browser, ACCOUNT_CONSOLE, {
      nonce: randomUUID(),
      code_challenge: pkce.challenge,
      code_challenge_method: pkce.method,
      ...params,
    }),
    ACCOUNT_CONSOLE,
  );
}

/** A Person signed in to the Account Console: the browser holding that
 *  session, and the access token the console holds. */
interface InTheConsole {
  browser: Browser;
  accessToken: string;
}

/** Signs a Person in to the Account Console with their Local Credential. */
async function signedInToTheConsole(address: string): Promise<InTheConsole> {
  const browser = new Browser();
  const pkce = createPkce("S256");
  const shown = await toTheConsole(browser, pkce);
  const signIn =
    shown.at === "a page"
      ? formsOn(shown.page).find((form) => "password" in form.fields)
      : undefined;
  if (!signIn) throw new Error("The Account Console asked nobody to sign in.");
  const code = codeIn(
    await pastConsent(
      browser,
      await follow(
        browser,
        await browser.postForm(signIn.action, {
          ...signIn.fields,
          username: address,
          password: A_PASSWORD,
          login: "",
        }),
        ACCOUNT_CONSOLE,
      ),
      ACCOUNT_CONSOLE,
    ),
  );
  if (!code) throw new Error("Signing in to the console sent back no code.");
  const tokens = await redeemCode(ACCOUNT_CONSOLE, {
    code,
    code_verifier: pkce.verifier,
  });
  return { browser, accessToken: tokens.body.access_token ?? "" };
}

/**
 * The Broker withholding a confirmation mail, in its own words, with the
 * seconds it will keep withholding for
 * (`docs/notes/2026-11-24-keycloak-withholds-a-second-confirmation-mail.md`).
 *
 * The rendered sentence, because the Broker offers nothing else: the message
 * key stays in Keycloak's bundle and the limit is never logged. A reworded
 * theme falls through to the refusal below, which quotes whatever the page did
 * say — the cost of this going stale is a vaguer failure, never a silent one.
 */
const WITHHOLDING_SENTENCE =
  /(\d+) seconds? before resending the verification email/i;

/**
 * The seconds a refusal says remain before the Broker will mail again, or null
 * when the refusal is not the cooldown at all.
 */
const secondsWithheld = (said: string): number | null => {
  const seconds = WITHHOLDING_SENTENCE.exec(said)?.[1];
  return seconds === undefined ? null : Number(seconds);
};

/**
 * Asks the Broker for one of the console's actions the way its own buttons do:
 * by sending the Person to the Broker's page for it, with `kc_action`. Fills
 * in the form that page shows, found by the field it carries, and sends it.
 * The console has no other way to change a password or an address: the account
 * API takes neither
 * (`docs/notes/2026-11-18-account-rest-api-credential-operations.md`).
 *
 * Answers null when the Broker carried the action out, and the page's own
 * words when it refused.
 *
 * The page the Broker answers with is read rather than dropped. An action it
 * carried out answers with something else; one it refused asks the same
 * question again, and the refusal is only ever written on that page. Dropped,
 * a withheld confirmation mail surfaced 10 seconds later as "No mail reached",
 * which reads like a broken Broker and sent issue #143 looking for one.
 *
 * Every call starts a fresh authorization request, which is what lets
 * `consoleAction` ask a second time: the form a refusal arrives on carries
 * one-shot state and cannot be posted twice.
 */
async function askTheConsoleOnce(
  browser: Browser,
  action: string,
  answer: Record<string, string>,
  field: string,
): Promise<string | null> {
  const asked = await toTheConsole(browser, createPkce("S256"), {
    kc_action: action,
  });
  const form =
    asked.at === "a page"
      ? formsOn(asked.page).find((each) => field in each.fields)
      : undefined;
  if (!form) throw new Error(`The console's ${action} asked for no ${field}.`);
  const response = await browser.postForm(form.action, {
    ...form.fields,
    ...answer,
  });
  const page: Page = { url: response.url, html: await response.text() };
  // Asked for the same thing twice is the Broker refusing, whatever it then
  // says about why: the field it wanted is still on the page it sent back.
  if (!formsOn(page).some((each) => field in each.fields)) return null;
  return readableTextOf(page.html);
}

/**
 * Waits the seconds a withheld mail named, saying so as it starts: silence
 * through a wait this long reads as a hang.
 *
 * One second more than the Broker counted, because it counts whole seconds
 * from a moment this process never saw — asking again as the last of them
 * elapses is refused again.
 */
async function waitOutWithholding(
  action: string,
  seconds: number,
): Promise<void> {
  process.stdout.write(
    `\nThe Broker mailed this Person recently, so it is withholding ` +
      `${action}'s confirmation mail for another ${seconds} seconds. ` +
      `Waiting those out and a second more, then asking once more.\n`,
  );
  await new Promise((resolve) => setTimeout(resolve, (seconds + 1) * 1_000));
}

/** The Broker withholding still, after the wait it asked for. */
const stillWithholding = (action: string, seconds: number) =>
  new Error(
    [
      `The Broker sent no confirmation mail for ${action}, and gives`,
      `${seconds} seconds to wait before it will send one.`,
      "Nothing here is broken, and no mail is on its way: a Person who was",
      "mailed recently is mailed again only once that has run down. Wait,",
      "or `pnpm broker:reset`.",
      "docs/notes/2026-11-24-keycloak-withholds-a-second-confirmation-mail.md",
    ].join("\n"),
  );

/** A refusal that is not the cooldown, in the page's own words. */
const refusedAgain = (action: string, field: string, said: string) =>
  new Error(
    `The console's ${action} was refused and asked for a ${field} again.\n` +
      `Says: ${said}`,
  );

/**
 * Carries out one of the console's actions, waiting a withheld confirmation
 * mail out rather than failing on it.
 *
 * The cooldown counts the Person, so a case that exists to be the same Person
 * every run meets it whenever two runs fall within half a minute of each
 * other — which `fileParallelism: false` makes the suite's own duration. That
 * is `issue #224`, and waiting is what it decided.
 *
 * Asking twice is the whole of the patience. A cooldown outliving the seconds
 * it named is not two runs falling too close together.
 */
async function consoleAction(
  { browser }: InTheConsole,
  action: string,
  answer: Record<string, string>,
): Promise<void> {
  const field = Object.keys(answer)[0] ?? "";
  const refusal = await askTheConsoleOnce(browser, action, answer, field);
  if (refusal === null) return;
  const seconds = secondsWithheld(refusal);
  if (seconds === null) throw refusedAgain(action, field, refusal);

  await waitOutWithholding(action, seconds);
  const second = await askTheConsoleOnce(browser, action, answer, field);
  if (second === null) return;
  const stillHeld = secondsWithheld(second);
  if (stillHeld !== null) throw stillWithholding(action, stillHeld);
  throw refusedAgain(action, field, second);
}

/** Asks for a new address. The Broker takes it and mails it, which is not yet
 *  a change. */
const askToChangeAddress = (console: InTheConsole, newAddress: string) =>
  consoleAction(console, "UPDATE_EMAIL", { email: newAddress });

/** Chooses a new password, which takes effect at once. */
const changePassword = (console: InTheConsole, password: string) =>
  consoleAction(console, "UPDATE_PASSWORD", {
    "password-new": password,
    "password-confirm": password,
  });

/**
 * Writes a new address straight into the Person's account, through the same
 * API the console reads it from, with no page and no mail in between — the
 * route that would exist if changing an address did not require confirming it.
 */
async function writeAddress(accessToken: string, newAddress: string) {
  const headers = {
    authorization: `Bearer ${accessToken}`,
    accept: "application/json",
    "content-type": "application/json",
  };
  const account = (await (
    await fetch(`${ISSUER}/account`, { headers })
  ).json()) as Record<string, unknown>;
  await fetch(`${ISSUER}/account`, {
    method: "POST",
    headers,
    body: JSON.stringify({ ...account, email: newAddress }),
  });
}

/** The address the Account Console shows the Person, read the way the console
 *  reads it. */
async function addressShownInTheConsole(accessToken: string): Promise<string> {
  const response = await fetch(`${ISSUER}/account`, {
    headers: {
      authorization: `Bearer ${accessToken}`,
      accept: "application/json",
    },
  });
  const body = (await response.json()) as { email?: string };
  return body.email ?? `HTTP ${response.status}, no address`;
}

describe("changing the address in the Account Console", () => {
  // Otherwise whoever holds an account could claim any address by typing it,
  // and be joined by whoever later arrives verified at it (ADR-0004).

  it("takes no address written straight into the account", async () => {
    const { address } = await personWithALocalCredential();
    const console = await signedInToTheConsole(address);

    await writeAddress(console.accessToken, freshAddress());

    expect(await addressShownInTheConsole(console.accessToken)).toBe(address);
  });

  it("keeps the old address until the new one is confirmed", async () => {
    const { address } = await personWithALocalCredential();
    const console = await signedInToTheConsole(address);

    await askToChangeAddress(console, freshAddress());

    expect(await addressShownInTheConsole(console.accessToken)).toBe(address);
  });

  it("keeps the Person Identifier once the new address is confirmed", async () => {
    const { address, sub } = await personWithALocalCredential();
    const newAddress = freshAddress();

    await askToChangeAddress(await signedInToTheConsole(address), newAddress);
    await new Browser().get(await linkMailedTo(newAddress));

    const withNew = await authenticate(
      CONFIDENTIAL_CLIENT,
      signingIn(newAddress),
    );
    const withOld = await attempt(CONFIDENTIAL_CLIENT, signingIn(address));
    expect(withNew.claims.sub).toBe(sub);
    expect(withOld.outcome).toBe("refused-in-the-browser");
  });

  // The only case here that is the same Person every run, so the only one
  // `askToChangeAddress` can find the confirmation mail withheld from. The
  // global timeout is shorter than the cooldown this case now waits out, so
  // this case alone carries one of its own, with room for the wait, the
  // second ask, and the four authorizations around them.
  it(
    "keeps every Identity joined to the Person once the new address is confirmed",
    { timeout: 90_000 },
    async () => {
      // One Person holding two Identities, joined by their verified address. On
      // a Broker that has run this before, both come back by their link instead,
      // to the same Person, whatever address they hold by now.
      const first = await authenticate(
        CONFIDENTIAL_CLIENT,
        arriving(AFFIRMING_SOURCE_A, "renamed-verified"),
      );
      const second = await authenticate(
        CONFIDENTIAL_CLIENT,
        arriving(AFFIRMING_SOURCE_B, "renamed-verified"),
      );
      expect(second.claims.sub, "the two Identities were never joined").toBe(
        first.claims.sub,
      );

      const browser = new Browser();
      const { accessToken } = await authenticate(ACCOUNT_CONSOLE, {
        ...arriving(AFFIRMING_SOURCE_A, "renamed-verified"),
        browser,
      });
      const newAddress = freshAddress();
      await askToChangeAddress({ browser, accessToken }, newAddress);
      await new Browser().get(await linkMailedTo(newAddress));

      const throughA = await authenticate(
        CONFIDENTIAL_CLIENT,
        arriving(AFFIRMING_SOURCE_A, "renamed-verified"),
      );
      const throughB = await authenticate(
        CONFIDENTIAL_CLIENT,
        arriving(AFFIRMING_SOURCE_B, "renamed-verified"),
      );
      expect(throughA.claims.sub).toBe(first.claims.sub);
      expect(throughB.claims.sub).toBe(first.claims.sub);
      // Both arrivals said renamed@mock.test. A source that writes its address
      // back on every sign-in, `syncMode: FORCE`, would have undone the change.
      expect(await addressShownInTheConsole(accessToken)).toBe(newAddress);
    },
  );
});

describe("changing the password in the Account Console", () => {
  it("replaces the old password with the new one", async () => {
    const { address, sub } = await personWithALocalCredential();

    await changePassword(
      await signedInToTheConsole(address),
      "a new password, chosen in the console",
    );

    const withNew = await authenticate(
      CONFIDENTIAL_CLIENT,
      signingIn(address, "a new password, chosen in the console"),
    );
    const withOld = await attempt(CONFIDENTIAL_CLIENT, signingIn(address));
    expect(withNew.claims.sub).toBe(sub);
    expect(withOld.outcome).toBe("refused-in-the-browser");
  });
});

/**
 * The subjects of the mails that reached `address` after the mark, newest
 * first. It first asks for a recovery mail and waits for it. The Broker sends
 * its mails in order, so every mail that an earlier step sent, a second
 * notice too, has arrived before that one.
 */
async function subjectsMailedSince(
  address: string,
  mailsAlreadyThere: readonly string[],
): Promise<string[]> {
  const beforeTheLast = await mailsTo(address);
  await askForRecovery(CONFIDENTIAL_CLIENT, address);
  await linkMailedTo(address, beforeTheLast);
  const mailed = await mailsSince(address, mailsAlreadyThere);
  return Promise.all(mailed.map(async (id) => (await mailRead(id)).Subject));
}

// Issue #551, and `docs/notes/2026-12-21-a-notice-when-a-password-changes.md`.
describe("the mail sent when a password is set", () => {
  it("is not sent for the first password a registration chooses", async () => {
    const { address } = await personWithALocalCredential();

    expect(await subjectsMailedSince(address, [])).toEqual([
      declaredText("passwordResetSubject"),
      declaredText("emailVerificationSubject"),
    ]);
  });

  it("is sent once when a recovery replaces the password", async () => {
    const { address } = await personWithALocalCredential();

    const { mailsBeforeChoosing } = await recover(
      address,
      "a new password, chosen by mail",
    );

    expect(await subjectsMailedSince(address, mailsBeforeChoosing)).toEqual([
      declaredText("passwordResetSubject"),
      declaredText("eventUpdateCredentialSubject"),
    ]);
  });

  it("is sent once when the Account Console changes the password", async () => {
    const { address } = await personWithALocalCredential();
    const console = await signedInToTheConsole(address);
    const mailsBeforeChoosing = await mailsTo(address);

    await changePassword(console, "a new password, chosen in the console");

    expect(await subjectsMailedSince(address, mailsBeforeChoosing)).toEqual([
      declaredText("passwordResetSubject"),
      declaredText("eventUpdateCredentialSubject"),
    ]);
  });

  it("is sent once when a Person who signed in through an Identity Source adds a password", async () => {
    const newcomer = aNewcomerWhoseAddressIsAffirmed();
    await authenticate(
      CONFIDENTIAL_CLIENT,
      newcomer.through(AFFIRMING_SOURCE_A),
    );

    const { mailsBeforeChoosing } = await recover(
      newcomer.address,
      "a first password, chosen by mail",
    );

    expect(
      await subjectsMailedSince(newcomer.address, mailsBeforeChoosing),
    ).toEqual([
      declaredText("passwordResetSubject"),
      declaredText("eventUpdateCredentialSubject"),
    ]);
  });
});

describe("the Account Console", () => {
  it("shows the Person the Identities they arrived with", async () => {
    const { accessToken } = await authenticate(
      ACCOUNT_CONSOLE,
      arriving(AFFIRMING_SOURCE_A, "merge-verified"),
    );

    const response = await fetch(`${ISSUER}/account/linked-accounts`, {
      headers: {
        authorization: `Bearer ${accessToken}`,
        accept: "application/json",
      },
    });
    const identities = (await response.json()) as Array<{
      displayName: string;
      connected: boolean;
    }>;

    expect(
      identities
        .filter((identity) => identity.connected)
        .map((identity) => identity.displayName),
    ).toContain(AFFIRMING_SOURCE_A);
  });
});
