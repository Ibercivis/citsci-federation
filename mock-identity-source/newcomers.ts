/** The newcomers of `README.md`. Apart from `server.ts`, which the tests cannot
 *  import: it listens on a port as it loads. */

import { randomUUID } from "node:crypto";
import declaration from "./mock.json" with { type: "json" };

/** Missing only from userinfo: the Broker reads it in the ID token. */
export interface DeclaredIdentity {
  subject?: string;
  password: string;
  idToken: { email: string; email_verified: boolean };
  userinfo: { email: string; email_verified?: boolean };
}

export const NEWCOMERS = declaration.newcomers;

export type NewcomerShape = (typeof NEWCOMERS)[keyof typeof NEWCOMERS];

export function refuseOverlappingPrefixes(
  shapes: ReadonlyArray<{ usernamePrefix: string }>,
): void {
  for (const shape of shapes) {
    const inside = shapes.find(
      (other) =>
        other !== shape &&
        shape.usernamePrefix.startsWith(other.usernamePrefix),
    );
    if (inside) {
      throw new Error(
        `The newcomer prefix ${shape.usernamePrefix} begins with ` +
          `${inside.usernamePrefix}, so a username under the first is also ` +
          "under the second.",
      );
    }
  }
}

refuseOverlappingPrefixes(Object.values(NEWCOMERS));

const filledIn = <Claims extends { email: string }>(
  claims: Claims,
  username: string,
): Claims => ({
  ...claims,
  email: claims.email.replaceAll("{username}", username),
});

function subjectOf(
  shape: NewcomerShape,
  username: string,
): { subject?: string } {
  if (!("subjectEndsAt" in shape)) return {};
  const ending = username.indexOf(shape.subjectEndsAt);
  if (ending === -1) {
    throw new Error(
      `The username ${username} falls under the newcomer prefix ` +
        `${shape.usernamePrefix}, whose subject ends at ` +
        `${shape.subjectEndsAt}, but the username does not carry it, so it ` +
        "names no subject.",
    );
  }
  return { subject: username.slice(0, ending) };
}

export function newcomerNamed(username: string): DeclaredIdentity | undefined {
  const shape = Object.values(NEWCOMERS).find((candidate) =>
    username.startsWith(candidate.usernamePrefix),
  );
  if (!shape) return undefined;
  return {
    ...subjectOf(shape, username),
    password: shape.password,
    idToken: filledIn(shape.idToken, username),
    userinfo: filledIn(shape.userinfo, username),
  };
}

export function aNewcomerUnder(shape: NewcomerShape): {
  username: string;
  password: string;
  address: string;
} {
  const username = `${shape.usernamePrefix}${randomUUID()}`;
  return {
    username,
    password: shape.password,
    address: filledIn(shape.idToken, username).email,
  };
}

/** The `relocating` shape of `README.md`: one `sub`, an address per label. */
export function aRelocatingNewcomer(): {
  subject: string;
  password: string;
  username: (label: string) => string;
  address: (label: string) => string;
} {
  const shape = NEWCOMERS.relocating;
  const subject = `${shape.usernamePrefix}${randomUUID()}`;
  const username = (label: string) =>
    `${subject}${shape.subjectEndsAt}${label}`;
  return {
    subject,
    password: shape.password,
    username,
    address: (label) => filledIn(shape.idToken, username(label)).email,
  };
}
