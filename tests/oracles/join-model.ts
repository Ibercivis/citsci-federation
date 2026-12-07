/**
 * ADR-0004's join as a state machine over a history of arrivals, written
 * from the ADR alone: it imports nothing from `broker/`, reads no realm and
 * shares no helper with the driver. A reader should be able to check every
 * branch below against a sentence of ADR-0004, ADR-0002 or ADR-0005.
 *
 * Spike code for `issue #407`. It stays on its branch.
 */

/** An address a history names. A label of the `x`/`y` kind is also a fresh
 *  Identity whose source verifies that address; `u`/`w` are fresh Identities
 *  whose source says their own address is unverified. */
export type Verified = "x" | "y";
export type Unverified = "u" | "w";
/** The two addresses one relocating Identity can arrive with: the same
 *  Identity at a source, whichever it names, as when a Person changes the
 *  address on their account upstream. */
export type Relocated = "r1" | "r2";
export type Address = Verified | Unverified | Relocated;
/** Fresh Identities that type an address on the review page, through a
 *  source the Broker trusts: `t`'s source affirms an address that will not
 *  validate, `s`'s sends none. Neither has an address a history names. */
export type Typist = "t" | "s";

/** `A` and `B` are sources the Broker trusts on addresses; `none` is one it
 *  does not. */
export type Source = "A" | "B" | "none";

export type Step =
  /** Identity `who` arrives through `through` with its own verified claim,
   *  and gives its own address if the Broker asks for one. */
  | { kind: "arrive"; who: Verified; through: Source }
  /** Identity `who` arrives with an unverified claim to its own address,
   *  and gives `gives` if the Broker asks for one. */
  | {
      kind: "arrive-unverified";
      who: Unverified;
      through: Source;
      gives: Verified;
    }
  /** Identity `who` arrives and types `types` over what its source sent, on
   *  the review page, and gives it again if the Broker asks for an address. */
  | { kind: "arrive-typing"; who: Typist; types: Verified }
  /** The relocating Identity arrives through `through`, its source giving
   *  `as` this time. */
  | { kind: "arrive-as"; through: Source; as: Relocated }
  /** A Local Credential registration at `at`, which nobody confirms yet. */
  | { kind: "register"; at: Verified }
  /** The mail step `step` caused is answered, in that step's browser. */
  | { kind: "answer"; step: number }
  /** "Forgot password?" at `at`; the mail is followed, a password chosen,
   *  and the Person signs in with it. */
  | { kind: "recover"; at: Verified };

export interface History {
  name: string;
  steps: ReadonlyArray<Step>;
}

/** What a step shows, in the vocabulary the driver can observe. Persons are
 *  named `P1`, `P2`… by first appearance, so two runs compare. */
export type Outcome =
  | { outcome: "signed-in"; person: string; email: Address; verified: true }
  | { outcome: "held"; page: "awaiting-mail" | "address-taken" }
  | { outcome: "registered" | "continued" | "refused" | "no-mail" };

export type StepObservation = Outcome & {
  /** Person labels a held step's response carried. */
  revealed: string[];
  /** How many mails each address received during the step. */
  mailed: Partial<Record<Address, number>>;
};

export const LAWS = {
  join: "a Verified Email joins the Person that holds it",
  create: "any other arrival makes a new Person",
  held: "an unverified address joins nobody until its mail is answered",
  once: "an Identity's address is read once, on first arrival",
  move: "a registration nobody confirmed keeps no address against a verified arrival",
  answer: "an answered mail lands only while the address is where it was",
  unique: "two Persons never hold one address",
  recover: "recovery keeps the Person and its identifier",
  reveal: "a held arrival is shown nobody's Person Identifier",
  mail: "one mail per arrival held at an address, and none otherwise",
  minted: "a Person Identifier is minted by the Broker",
} as const;

export type Law = (typeof LAWS)[keyof typeof LAWS];

export interface ExpectedStep {
  seen: StepObservation;
  /** The law that decides what this step shows. */
  law: Law;
}

/** The states the laws depend on, named so a run can count them. */
export const STATES = [
  "joined by a Verified Email",
  "held at an address a Person holds",
  "created without an address",
  "address moved off a registration",
  "answer refused after the address moved",
  "joined by an answered mail",
  "address confirmed by the Broker",
  "given an address another Person holds",
  "recovery minted a credential",
  "recovery asked for a second mail",
  "re-arrival read nothing new",
  "re-arrival ignored a changed address",
  "typed address affirmed by nobody",
] as const;

export type State = (typeof STATES)[number];

export interface Expected {
  steps: ExpectedStep[];
  states: State[];
}

interface Person {
  id: number;
  address?: Address;
  affirmed: boolean;
  password: boolean;
}

type Pending =
  | { kind: "join"; identity: string; person: Person; address: Address }
  | { kind: "confirm"; person: Person; address: Address }
  | { kind: "registration"; person: Person; address: Address };

export function expectedOf(history: History): Expected {
  const persons: Person[] = [];
  const links = new Map<string, Person>();
  /** The address each Identity arrived with first, kept only to name the
   *  state a changed one reaches: the join never reads it again. */
  const firstClaims = new Map<string, Address>();
  const pending = new Map<number, Pending>();
  const states = new Set<State>();
  const steps: ExpectedStep[] = [];

  const holderOf = (address: Address) =>
    persons.find((person) => person.address === address);
  const newPerson = (fields: Omit<Person, "id">): Person => {
    const person = { id: persons.length, ...fields };
    persons.push(person);
    return person;
  };
  const quiet = { revealed: [], mailed: {} };
  const signedIn = (person: Person, law: Law, mailed = {}): ExpectedStep => {
    if (!person.address) throw new Error("model: signed in with no address");
    return {
      law,
      seen: {
        outcome: "signed-in",
        person: `#${person.id}`,
        email: person.address,
        verified: true,
        revealed: [],
        mailed,
      },
    };
  };

  /** The Broker asks a Person holding no address for one, and is given
   *  `given`. */
  const askForAddress = (
    person: Person,
    given: Address,
    index: number,
    law: Law,
  ): ExpectedStep => {
    if (holderOf(given)) {
      states.add("given an address another Person holds");
      return {
        law: LAWS.unique,
        seen: { outcome: "held", page: "address-taken", ...quiet },
      };
    }
    pending.set(index, { kind: "confirm", person, address: given });
    return {
      law,
      seen: {
        outcome: "held",
        page: "awaiting-mail",
        revealed: [],
        mailed: { [given]: 1 },
      },
    };
  };

  const arrive = (
    identity: string,
    own: Address,
    affirmed: boolean,
    gives: Address,
    index: number,
  ): ExpectedStep => {
    const linked = links.get(identity);
    if (linked) {
      states.add("re-arrival read nothing new");
      if (firstClaims.get(identity) !== own)
        states.add("re-arrival ignored a changed address");
      return linked.address
        ? signedIn(linked, LAWS.once)
        : askForAddress(linked, gives, index, LAWS.once);
    }
    firstClaims.set(identity, own);
    const holder = holderOf(own);
    if (affirmed) {
      if (holder?.affirmed) {
        links.set(identity, holder);
        states.add("joined by a Verified Email");
        return signedIn(holder, LAWS.join);
      }
      if (holder) {
        delete holder.address;
        states.add("address moved off a registration");
      }
      const person = newPerson({
        address: own,
        affirmed: true,
        password: false,
      });
      links.set(identity, person);
      return signedIn(person, holder ? LAWS.move : LAWS.create);
    }
    if (holder) {
      pending.set(index, {
        kind: "join",
        identity,
        person: holder,
        address: own,
      });
      states.add("held at an address a Person holds");
      return {
        law: LAWS.held,
        seen: {
          outcome: "held",
          page: "awaiting-mail",
          revealed: [],
          mailed: { [own]: 1 },
        },
      };
    }
    // Keycloak writes the link whether or not the flow finishes (ADR-0004,
    // "A Person who never answers is not stranded").
    const person = newPerson({ affirmed: false, password: false });
    links.set(identity, person);
    states.add("created without an address");
    return askForAddress(person, gives, index, LAWS.create);
  };

  const answer = (step: number): ExpectedStep => {
    const owed = pending.get(step);
    if (!owed) throw new Error(`model: step ${step} left no mail to answer`);
    pending.delete(step);
    const refused = (): ExpectedStep => {
      states.add("answer refused after the address moved");
      return { law: LAWS.answer, seen: { outcome: "refused", ...quiet } };
    };
    const continued: ExpectedStep = {
      law: LAWS.answer,
      seen: { outcome: "continued", ...quiet },
    };
    if (owed.kind === "confirm") {
      if (holderOf(owed.address)) return refused();
      owed.person.address = owed.address;
      owed.person.affirmed = true;
      states.add("address confirmed by the Broker");
      return continued;
    }
    if (owed.person.address !== owed.address) return refused();
    owed.person.affirmed = true;
    if (owed.kind === "join") {
      links.set(owed.identity, owed.person);
      states.add("joined by an answered mail");
    } else {
      owed.person.password = true;
    }
    return continued;
  };

  for (const [index, step] of history.steps.entries()) {
    switch (step.kind) {
      case "arrive":
        steps.push(
          arrive(
            `${step.who}@${step.through}`,
            step.who,
            step.through !== "none",
            step.who,
            index,
          ),
        );
        break;
      case "arrive-unverified":
        steps.push(
          arrive(
            `${step.who}@${step.through}`,
            step.who,
            false,
            step.gives,
            index,
          ),
        );
        break;
      case "arrive-typing": {
        // A verdict is about the address its source sent, and an address
        // changed on the review page is affirmed by nobody (ADR-0004), however
        // much the source is trusted.
        const linked = links.has(step.who);
        steps.push(arrive(step.who, step.types, false, step.types, index));
        if (!linked) states.add("typed address affirmed by nobody");
        break;
      }
      case "arrive-as":
        steps.push(
          arrive(
            `r@${step.through}`,
            step.as,
            step.through !== "none",
            step.as,
            index,
          ),
        );
        break;
      case "register": {
        if (holderOf(step.at)) {
          steps.push({
            law: LAWS.unique,
            seen: { outcome: "refused", ...quiet },
          });
          break;
        }
        const person = newPerson({
          address: step.at,
          affirmed: false,
          password: false,
        });
        pending.set(index, { kind: "registration", person, address: step.at });
        steps.push({
          law: LAWS.create,
          seen: {
            outcome: "registered",
            revealed: [],
            mailed: { [step.at]: 1 },
          },
        });
        break;
      }
      case "answer":
        steps.push(answer(step.step));
        break;
      case "recover": {
        const holder = holderOf(step.at);
        if (!holder) {
          steps.push({
            law: LAWS.recover,
            seen: { outcome: "no-mail", ...quiet },
          });
          break;
        }
        if (!holder.affirmed) {
          // Measured, not decided: no ADR says what recovery owes a Person
          // whose address nobody affirmed. Keycloak puts the registration's
          // own VERIFY_EMAIL before the password and mails it again, so the
          // reset link alone neither affirms the address nor sets a password.
          states.add("recovery asked for a second mail");
          steps.push({
            law: LAWS.recover,
            seen: {
              outcome: "held",
              page: "awaiting-mail",
              revealed: [],
              mailed: { [step.at]: 2 },
            },
          });
          break;
        }
        if (!holder.password) states.add("recovery minted a credential");
        holder.password = true;
        steps.push(signedIn(holder, LAWS.recover, { [step.at]: 1 }));
        break;
      }
    }
  }

  // Persons by first appearance, as the driver can only name them.
  const names = new Map<string, string>();
  for (const { seen } of steps) {
    if (seen.outcome === "signed-in" && !names.has(seen.person)) {
      names.set(seen.person, `P${names.size + 1}`);
    }
  }
  for (const { seen } of steps) {
    if (seen.outcome === "signed-in") seen.person = names.get(seen.person)!;
  }
  return { steps, states: [...states] };
}
