/**
 * ADR-0004's join, checked against the stack by an independent model over
 * constructed histories of arrivals (`issue #407`). The model is
 * `oracles/join-model.ts`; this file holds the histories, the driver, the
 * check and the calibrations that show the check can reject a wrong answer.
 *
 * Spike code. It stays on its branch; adopting `@tanstack/oracles` is a
 * separate decision, taken on the note the spike writes.
 */

import {
  oracleProperty,
  pass,
  violation,
  type Observation,
} from "@tanstack/oracles";
import { isDeepStrictEqual } from "node:util";
import { CONFIDENTIAL_CLIENT } from "./clients.ts";
import {
  Browser,
  attempt,
  createPkce,
  follow,
  formsOn,
  readableTextOf,
  type Landing,
} from "./brokered-app.ts";
import { PERSON_IDENTIFIER } from "./broker.ts";
import {
  A_PASSWORD,
  choosePassword,
  offeredOnSignIn,
  register,
} from "./registering.ts";
import { linkMailedTo, mailsSince, mailsTo } from "./mailbox.ts";
import {
  AFFIRMING_SOURCE_A,
  AFFIRMING_SOURCE_B,
  AFFIRMING_SOURCE_SENDING_NO_ADDRESS,
  SOURCE_AFFIRMING_NOTHING,
} from "./mock-identity-source.ts";
import {
  NEWCOMERS,
  aNewcomerUnder,
  aRelocatingNewcomer,
} from "../mock-identity-source/newcomers.ts";
import {
  type Address,
  type Expected,
  type History,
  type Relocated,
  type Source,
  type StepObservation,
  type Typist,
  LAWS,
  STATES,
  expectedOf,
} from "./oracles/join-model.ts";

// ---------------------------------------------------------------- histories

const arrive = (who: "x" | "y", through: Source) =>
  ({ kind: "arrive", who, through }) as const;
const answer = (step: number) => ({ kind: "answer", step }) as const;
const typing = (who: Typist, types: "x" | "y") =>
  ({ kind: "arrive-typing", who, types }) as const;
const relocating = (through: Source, as: Relocated) =>
  ({ kind: "arrive-as", through, as }) as const;

/** Every order of one address arriving through A, B and the source affirming
 *  nothing, with the mail that last arrival causes answered or not, and each
 *  Identity read back at the end. */
const ORDERS: History[] = (
  [
    ["A", "B", "none"],
    ["A", "none", "B"],
    ["B", "A", "none"],
    ["B", "none", "A"],
    ["none", "A", "B"],
    ["none", "B", "A"],
  ] as const
).flatMap((order) =>
  [false, true].map((answered): History => {
    const none = order.indexOf("none");
    const steps = order.map((through) => arrive("x", through));
    const withAnswer = answered
      ? [...steps.slice(0, none + 1), answer(none), ...steps.slice(none + 1)]
      : steps;
    return {
      name: `order ${order.join(" ")}${answered ? ", answered" : ""}`,
      steps: [
        ...withAnswer,
        arrive("x", "A"),
        arrive("x", "B"),
        arrive("x", "none"),
      ],
    };
  }),
);

const HISTORIES: History[] = [
  ...ORDERS,
  // An unaffirmed address that somebody affirms later.
  {
    name: "unverified claim gives an address, answered, then the source affirms it",
    steps: [
      { kind: "arrive-unverified", who: "u", through: "B", gives: "x" },
      answer(0),
      arrive("x", "A"),
      { kind: "arrive-unverified", who: "u", through: "B", gives: "x" },
    ],
  },
  {
    name: "unverified claim gives an address, the source affirms it before the answer",
    steps: [
      { kind: "arrive-unverified", who: "u", through: "none", gives: "x" },
      arrive("x", "A"),
      answer(0),
      { kind: "arrive-unverified", who: "u", through: "none", gives: "x" },
    ],
  },
  {
    name: "unverified claim gives an address a Person already holds",
    steps: [
      arrive("x", "A"),
      { kind: "arrive-unverified", who: "u", through: "B", gives: "x" },
      arrive("x", "B"),
    ],
  },
  {
    name: "two addresses stay two Persons",
    steps: [
      arrive("x", "A"),
      arrive("y", "A"),
      arrive("x", "B"),
      arrive("y", "B"),
    ],
  },
  // An address typed on the review page, over what a trusted source sent.
  {
    name: "typed over an unusable address, at an address a Person holds",
    steps: [arrive("x", "A"), typing("t", "x"), answer(1), typing("t", "x")],
  },
  {
    name: "typed where no address arrived, at an address a Person holds",
    steps: [arrive("x", "A"), typing("s", "x"), answer(1), typing("s", "x")],
  },
  {
    name: "typed at an address nobody holds, answered, then the source affirms it",
    steps: [typing("s", "x"), answer(0), typing("s", "x"), arrive("x", "A")],
  },
  {
    name: "typed at an address nobody holds, the source affirms it before the answer",
    steps: [typing("t", "x"), arrive("x", "A"), answer(0), typing("t", "x")],
  },
  {
    name: "typed at an unconfirmed registration's address, answered",
    steps: [
      { kind: "register", at: "x" },
      typing("s", "x"),
      answer(1),
      typing("s", "x"),
    ],
  },
  {
    name: "typed at a registration's address, which the source then takes",
    steps: [
      { kind: "register", at: "x" },
      typing("s", "x"),
      arrive("x", "A"),
      answer(1),
    ],
  },
  // One Identity whose source gives another address on a later arrival.
  {
    name: "re-arrival with another Person's address",
    steps: [
      relocating("A", "r1"),
      relocating("B", "r2"),
      relocating("A", "r2"),
      relocating("B", "r2"),
      relocating("none", "r1"),
      answer(4),
      relocating("none", "r2"),
    ],
  },
  {
    name: "re-arrival with an address nobody holds",
    steps: [
      relocating("A", "r1"),
      relocating("A", "r2"),
      relocating("B", "r2"),
      relocating("B", "r1"),
    ],
  },
  // A registration with a Local Credential at an address a source affirms.
  {
    name: "registration, then the source affirms the address",
    steps: [
      { kind: "register", at: "x" },
      arrive("x", "A"),
      answer(0),
      arrive("x", "B"),
    ],
  },
  {
    name: "registration, then an unaffirmed arrival answers its mail",
    steps: [
      { kind: "register", at: "x" },
      arrive("x", "none"),
      answer(1),
      arrive("x", "none"),
      arrive("x", "A"),
    ],
  },
  {
    name: "registration answered, then the source affirms the address",
    steps: [{ kind: "register", at: "x" }, answer(0), arrive("x", "A")],
  },
  {
    name: "registration at an address a Person holds",
    steps: [arrive("x", "A"), { kind: "register", at: "x" }],
  },
  // Recovery for a Person holding no password (ADR-0005).
  {
    name: "recovery for a Person who arrived through a source",
    steps: [arrive("x", "A"), { kind: "recover", at: "x" }, arrive("x", "B")],
  },
  {
    name: "recovery for a Person whose address the Broker confirmed",
    steps: [
      arrive("x", "none"),
      answer(0),
      { kind: "recover", at: "x" },
      arrive("x", "none"),
    ],
  },
  {
    name: "recovery at an address nobody holds",
    steps: [{ kind: "recover", at: "x" }],
  },
  {
    name: "recovery for an abandoned registration, then the source affirms",
    steps: [
      { kind: "register", at: "x" },
      { kind: "recover", at: "x" },
      arrive("x", "A"),
    ],
  },
];

// ------------------------------------------------------------------- driver

const SOURCES: Record<Source, string> = {
  A: AFFIRMING_SOURCE_A,
  B: AFFIRMING_SOURCE_B,
  none: SOURCE_AFFIRMING_NOTHING,
};

const RECOVERED = "a password chosen by mail";

/** A mail is sent inside the request that caused it, and the catcher indexes
 *  it a moment later: read until two reads agree. */
async function settledMailsSince(
  marks: ReadonlyMap<Address, readonly string[]>,
  addresses: ReadonlyMap<Address, string>,
): Promise<Partial<Record<Address, number>>> {
  const read = async () => {
    const counts: Partial<Record<Address, number>> = {};
    for (const [label, mark] of marks) {
      const fresh = await mailsSince(addresses.get(label)!, mark);
      if (fresh.length) counts[label] = fresh.length;
    }
    return counts;
  };
  let last = await read();
  for (let tries = 0; tries < 8; tries += 1) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    const now = await read();
    if (isDeepStrictEqual(now, last)) return now;
    last = now;
  }
  return last;
}

function pageKind(complaint: string): string {
  if (/already (exists|associated)/i.test(complaint)) return "address-taken";
  if (/verify your email|email has been sent|check your email/i.test(complaint))
    return "awaiting-mail";
  return `other: ${complaint.replace(/\s+/g, " ").slice(0, 240)}`;
}

/** Whether a landing after following a mailed link carried the flow on: back
 *  at the application, on its consent page, or told the address is now the
 *  Person's. A refusal is a page saying otherwise. */
function carriedOn(landing: Landing): boolean {
  if (landing.at === "the application") return true;
  if (formsOn(landing.page).some((form) => "accept" in form.controls))
    return true;
  return /successfully updated/i.test(readableTextOf(landing.page.html));
}

async function drive(
  plan: History,
  observe: (checkpoint: string, value: unknown) => void,
  sources: Record<Source, string> = SOURCES,
): Promise<void> {
  type Newcomer = { username: string; password: string; address: string };
  const identities = new Map<Exclude<Address, Relocated>, Newcomer>();
  const identity = (label: Exclude<Address, Relocated>) => {
    if (!identities.has(label)) {
      const shape =
        label === "x" || label === "y"
          ? NEWCOMERS.verified
          : NEWCOMERS.unverified;
      identities.set(label, aNewcomerUnder(shape));
    }
    return identities.get(label)!;
  };
  // A typist's own address is never sent, so it is no label of a history's:
  // `t`'s will not validate and `s`'s source is asked for none.
  const typists = new Map<Typist, Newcomer>();
  const typist = (who: Typist) => {
    if (!typists.has(who)) {
      typists.set(
        who,
        aNewcomerUnder(
          who === "t" ? NEWCOMERS.affirmedButNoAddress : NEWCOMERS.verified,
        ),
      );
    }
    return typists.get(who)!;
  };
  const relocated = aRelocatingNewcomer();
  for (const step of plan.steps) {
    if (step.kind === "arrive") identity(step.who);
    if (step.kind === "arrive-unverified") {
      identity(step.who);
      identity(step.gives);
    }
    if (step.kind === "arrive-typing") identity(step.types);
    if (step.kind === "register" || step.kind === "recover") identity(step.at);
  }
  const addresses = new Map<Address, string>(
    [...identities].map(([label, { address }]) => [label, address]),
  );
  if (plan.steps.some((step) => step.kind === "arrive-as")) {
    for (const label of ["r1", "r2"] as const)
      addresses.set(label, relocated.address(label));
  }
  const labelOf = (address: unknown): string =>
    [...addresses].find(([, each]) => each === address)?.[0] ?? `other`;

  const persons = new Map<string, string>();
  const personOf = (sub: unknown): string => {
    if (typeof sub !== "string" || !PERSON_IDENTIFIER.test(sub))
      return "malformed";
    if (!persons.has(sub)) persons.set(sub, `P${persons.size + 1}`);
    return persons.get(sub)!;
  };
  const revealedIn = (anything: unknown) => {
    const text = JSON.stringify(anything);
    return [...persons]
      .filter(([sub]) => text.includes(sub))
      .map(([, label]) => label);
  };

  const browsers: Browser[] = [];
  const mailsOf: Array<
    { address: string; mark: readonly string[] } | undefined
  > = [];

  for (const [index, step] of plan.steps.entries()) {
    const marks = new Map<Address, readonly string[]>();
    for (const [label, address] of addresses)
      marks.set(label, await mailsTo(address));
    const browser = new Browser();
    browsers[index] = browser;

    let seen: Record<string, unknown>;
    if (
      step.kind === "arrive" ||
      step.kind === "arrive-unverified" ||
      step.kind === "arrive-typing" ||
      step.kind === "arrive-as"
    ) {
      const as =
        step.kind === "arrive"
          ? {
              through: sources[step.through],
              ...identity(step.who),
            }
          : step.kind === "arrive-unverified"
            ? {
                through: sources[step.through],
                ...identity(step.who),
                address: identity(step.gives).address,
              }
            : step.kind === "arrive-typing"
              ? {
                  through:
                    step.who === "t"
                      ? sources.B
                      : AFFIRMING_SOURCE_SENDING_NO_ADDRESS,
                  username: typist(step.who).username,
                  password: typist(step.who).password,
                  typesOnReview: identity(step.types).address,
                  address: identity(step.types).address,
                }
              : {
                  through: sources[step.through],
                  username: relocated.username(step.as),
                  password: relocated.password,
                  address: relocated.address(step.as),
                };
      const result = await attempt(CONFIDENTIAL_CLIENT, {
        browser,
        pkce: createPkce("S256"),
        as,
      });
      seen =
        result.outcome === "authenticated"
          ? {
              outcome: "signed-in",
              person: personOf(result.claims.sub),
              email: labelOf(result.claims.email),
              verified: result.claims.email_verified,
              revealed: [],
            }
          : result.outcome === "refused-in-the-browser"
            ? {
                outcome: "held",
                page: pageKind(result.complaint),
                revealed: revealedIn(result),
              }
            : { outcome: result.outcome, revealed: revealedIn(result) };
    } else if (step.kind === "register") {
      const registering = await register(
        CONFIDENTIAL_CLIENT,
        identity(step.at).address,
      );
      // The mail is answered where the registration was made.
      browsers[index] = registering.browser;
      const { landing } = registering;
      const text =
        landing.at === "a page" ? readableTextOf(landing.page.html) : "";
      seen = {
        outcome: /already (exists|associated)/i.test(text)
          ? "refused"
          : "registered",
        revealed: [],
      };
    } else if (step.kind === "answer") {
      const owed = mailsOf[step.step];
      if (!owed) {
        seen = { outcome: "no-mail", revealed: [] };
      } else {
        const answering = browsers[step.step]!;
        let landing = await follow(
          answering,
          await answering.get(await linkMailedTo(owed.address, owed.mark)),
          CONFIDENTIAL_CLIENT,
        );
        const form =
          landing.at === "a page"
            ? formsOn(landing.page).find(
                (each) => "password-new" in each.fields,
              )
            : undefined;
        if (form) {
          landing = await follow(
            answering,
            await choosePassword(answering, form, A_PASSWORD),
            CONFIDENTIAL_CLIENT,
          );
        }
        seen = {
          outcome: carriedOn(landing) ? "continued" : "refused",
          revealed: [],
        };
      }
    } else {
      const address = identity(step.at).address;
      const { browser: asking, form } = await offeredOnSignIn(
        CONFIDENTIAL_CLIENT,
        /forgot/i,
        "username",
        "recovery",
      );
      await asking.postForm(form.action, { ...form.fields, username: address });
      const mailed = await settledMailsSince(
        new Map([[step.at, marks.get(step.at)!]]),
        addresses,
      );
      if (!mailed[step.at]) {
        seen = { outcome: "no-mail", revealed: [] };
      } else {
        const landing = await follow(
          asking,
          await asking.get(await linkMailedTo(address, marks.get(step.at))),
          CONFIDENTIAL_CLIENT,
        );
        const choose =
          landing.at === "a page"
            ? formsOn(landing.page).find(
                (each) => "password-new" in each.fields,
              )
            : undefined;
        if (!choose) {
          const text =
            landing.at === "a page" ? readableTextOf(landing.page.html) : "";
          seen = { outcome: "held", page: pageKind(text), revealed: [] };
        } else {
          await follow(
            asking,
            await choosePassword(asking, choose, RECOVERED),
            CONFIDENTIAL_CLIENT,
          );
          const result = await attempt(CONFIDENTIAL_CLIENT, {
            pkce: createPkce("S256"),
            as: { username: address, password: RECOVERED },
          });
          seen =
            result.outcome === "authenticated"
              ? {
                  outcome: "signed-in",
                  person: personOf(result.claims.sub),
                  email: labelOf(result.claims.email),
                  verified: result.claims.email_verified,
                  revealed: [],
                }
              : result.outcome === "refused-in-the-browser"
                ? {
                    outcome: "held",
                    page: pageKind(result.complaint),
                    revealed: [],
                  }
                : { outcome: result.outcome, revealed: [] };
        }
      }
    }

    const mailed = await settledMailsSince(marks, addresses);
    const [first] = Object.keys(mailed) as Address[];
    mailsOf[index] = first
      ? { address: addresses.get(first)!, mark: marks.get(first)! }
      : undefined;
    observe(`step ${index}`, { ...seen, mailed });
  }
}

// -------------------------------------------------------------------- check

function check(
  plan: History,
  trace: ReadonlyArray<Observation>,
  expected: Expected,
) {
  for (const [index, owed] of expected.steps.entries()) {
    const checkpoint = `step ${index}`;
    const recorded = trace.find((each) => each.checkpoint === checkpoint);
    if (!recorded)
      return violation(
        checkpoint,
        "the driver recorded no observation",
        owed.law,
      );
    const seen = recorded.value as StepObservation & Record<string, unknown>;
    const step = JSON.stringify(plan.steps[index]);
    if (seen.outcome === "signed-in" && seen.person === "malformed") {
      return violation(
        checkpoint,
        `${step}: a sub that is no Person Identifier`,
        LAWS.minted,
      );
    }
    const { revealed, mailed, ...shown } = seen;
    const {
      revealed: owedRevealed,
      mailed: owedMailed,
      ...owedShown
    } = owed.seen;
    if (!isDeepStrictEqual(shown, owedShown)) {
      return violation(
        checkpoint,
        `${step}: shown ${JSON.stringify(shown)}`,
        owed.law,
        {
          actual: shown,
          expected: owedShown,
        },
      );
    }
    if (!isDeepStrictEqual(revealed, owedRevealed)) {
      return violation(
        checkpoint,
        `${step}: revealed ${revealed.join(", ")}`,
        LAWS.reveal,
        {
          actual: revealed,
          expected: owedRevealed,
        },
      );
    }
    if (!isDeepStrictEqual(mailed, owedMailed)) {
      return violation(
        checkpoint,
        `${step}: mailed ${JSON.stringify(mailed)}`,
        LAWS.mail,
        {
          actual: mailed,
          expected: owedMailed,
        },
      );
    }
  }
  return pass;
}

// ------------------------------------------------------------- calibrations

/** A copy of the trace with one step's observation replaced. */
const rewrite =
  (
    index: number,
    change: (seen: Record<string, unknown>) => Record<string, unknown>,
  ) =>
  (trace: ReadonlyArray<Observation>) =>
    trace.map((each) =>
      each.checkpoint === `step ${index}`
        ? { ...each, value: change(each.value as Record<string, unknown>) }
        : each,
    );

const by = (name: string) => ({ enumerated: name });

oracleProperty({
  id: "adr-0004-join",
  law: {
    statement:
      "An Identity arriving with a Verified Email held by a Person becomes that Person's; " +
      "any other arrival makes a new Person, or is held until the Broker's mail is answered. " +
      "The address is read once, on first arrival, and a Person Identifier never changes.",
    authority: "ADR-0004; ADR-0002 (the identifier); ADR-0005 (recovery)",
    limits:
      "Constructed histories over fresh Identities: two verified, two unverified, two that " +
      "type an address on the review page and one whose source changes its address. Three " +
      "sources, the one sending no address, and one client. Not modelled: Keycloak's " +
      "30-second limit on a second confirmation mail to one Person (no history asks for " +
      "one), a Person with no address relocating, GitHub, consent, refresh tokens. A held step's response is searched only for identifiers the " +
      "history has already seen.",
  },
  histories: { enumerated: HISTORIES, states: [...STATES] },
  label: (history) => history.name,
  model: (plan) => expectedOf(plan),
  reached: (_plan, _trace, expected) => expected.states,
  driver: (plan, observe) => drive(plan, observe),
  check,
  timeout: 600_000,
  calibrations: [
    {
      name: "a verified arrival given a Person of its own",
      law: LAWS.join,
      history: by("order A B none"),
      corrupt: rewrite(1, (seen) => ({ ...seen, person: "P9" })),
    },
    {
      name: "an unaffirmed arrival let in",
      law: LAWS.held,
      history: by("order A none B"),
      corrupt: rewrite(1, (seen) => ({
        outcome: "signed-in",
        person: "P1",
        email: "x",
        verified: true,
        revealed: [],
        mailed: seen.mailed,
      })),
    },
    {
      name: "a first arrival joined to nobody",
      law: LAWS.create,
      history: by("two addresses stay two Persons"),
      corrupt: rewrite(1, (seen) => ({ ...seen, person: "P1" })),
    },
    {
      name: "a re-arrival that read the address again",
      law: LAWS.once,
      history: by("order none A B"),
      corrupt: rewrite(3, (seen) => ({ ...seen, person: "P9" })),
    },
    {
      name: "a typed address let in on a trusted source's verdict",
      law: LAWS.held,
      history: by(
        "typed over an unusable address, at an address a Person holds",
      ),
      corrupt: rewrite(1, (seen) => ({
        outcome: "signed-in",
        person: "P1",
        email: "x",
        verified: true,
        revealed: [],
        mailed: seen.mailed,
      })),
    },
    {
      name: "a re-arrival that took its changed address",
      law: LAWS.once,
      history: by("re-arrival with an address nobody holds"),
      corrupt: rewrite(1, (seen) => ({ ...seen, email: "r2" })),
    },
    {
      name: "a registration that kept the address",
      law: LAWS.move,
      history: by("registration, then the source affirms the address"),
      corrupt: rewrite(1, (seen) => ({
        ...seen,
        outcome: "held",
        page: "awaiting-mail",
      })),
    },
    {
      name: "a late answer that landed",
      law: LAWS.answer,
      history: by("registration, then the source affirms the address"),
      corrupt: rewrite(2, (seen) => ({ ...seen, outcome: "continued" })),
    },
    {
      name: "a second Person at a held address",
      law: LAWS.unique,
      history: by("registration at an address a Person holds"),
      corrupt: rewrite(1, (seen) => ({ ...seen, outcome: "registered" })),
    },
    {
      name: "recovery that made another Person",
      law: LAWS.recover,
      history: by("recovery for a Person who arrived through a source"),
      corrupt: rewrite(1, (seen) => ({ ...seen, person: "P2" })),
    },
    {
      name: "a held arrival shown the holder",
      law: LAWS.reveal,
      history: by("order A none B"),
      corrupt: rewrite(1, (seen) => ({ ...seen, revealed: ["P1"] })),
    },
    {
      name: "a held arrival mailed twice",
      law: LAWS.mail,
      history: by("order A none B"),
      corrupt: rewrite(1, (seen) => ({ ...seen, mailed: { x: 2 } })),
    },
    {
      name: "a sub that is not a Person Identifier",
      law: LAWS.minted,
      history: by("order A B none"),
      corrupt: rewrite(0, (seen) => ({ ...seen, person: "malformed" })),
    },
    {
      // Production set up wrongly rather than a trace rewritten: the source
      // affirming nothing swapped for one the Broker trusts, as flipping its
      // `trustEmail` in the realm would.
      name: "the untrusted source trusted",
      law: LAWS.held,
      history: by("order A none B"),
      driver: (plan, observe) =>
        drive(plan, observe, { ...SOURCES, none: AFFIRMING_SOURCE_B }),
    },
  ],
});
