/**
 * The mail the Broker sent, read from the mail catcher of `compose.yaml`. A
 * case reads a link from here and never builds it: following a link that only
 * reached the address is what proves the Person holds it.
 */

import { ISSUER, configured } from "./broker.ts";

// The address the proxy serves the inbox at: a second variable for the same
// URL could disagree with it. Read per call, because the released runner
// imports this module for every Candidate and most never read mail.
const mailbox = (): string => configured("MAIL_BASE_URL");

const PATIENCE_MS = 10_000;
const POLL_MS = 250;

interface Summary {
  ID: string;
  Subject: string;
}

const notRunning = (): string =>
  [
    `The mail catcher is not answering at ${mailbox()}.`,
    "Start the stack with:  pnpm broker:up",
  ].join("\n");

async function json<T>(path: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${mailbox()}${path}`);
  } catch (cause) {
    throw new Error(notRunning(), { cause });
  }
  if (!response.ok) {
    throw new Error(`The mail catcher answered HTTP ${response.status}.`);
  }
  return (await response.json()) as T;
}

async function mailTo(address: string): Promise<Summary[]> {
  const query = new URLSearchParams({ query: `to:"${address}"` });
  const { messages } = await json<{ messages: Summary[] }>(
    `/api/v1/search?${query.toString()}`,
  );
  return messages;
}

/**
 * Only for an address the case minted. Once the catcher drops its oldest, a
 * count cannot tell an arrival from a drop, so a fixed Identity's address is
 * read against a mark ({@link mailsTo}).
 */
export async function mailCountTo(address: string): Promise<number> {
  return (await mailTo(address)).length;
}

/**
 * The identifiers of the mails an address holds, newest first: what a case
 * takes as a mark. The catcher holds a bounded number and drops its oldest,
 * so on a long-lived stack an arrival and a drop leave a count unchanged
 * (`issue #319`). It also caps how many it returns, which costs nothing: what
 * is read against a mark is always newer than the mark.
 */
export async function mailsTo(address: string): Promise<string[]> {
  return (await mailTo(address)).map(({ ID }) => ID);
}

/** The mails that arrived since the mark, newest first. A case that holds the
 *  Broker to a number of mails counts these, never a count minus a mark. */
export async function mailsSince(
  address: string,
  mailsAlreadyThere: readonly string[],
): Promise<string[]> {
  return (await mailsTo(address)).filter(
    (id) => !mailsAlreadyThere.includes(id),
  );
}

export interface Mail {
  Subject: string;
  Text: string;
  HTML: string;
}

export const mailRead = (id: string) => json<Mail>(`/api/v1/message/${id}`);

/** Waits for the newest mail that is not in the mark. It returns at the first
 *  and says nothing about a second: count with {@link mailsSince} after it. */
export async function mailArrivedAt(
  address: string,
  mailsAlreadyThere: readonly string[] = [],
): Promise<Mail> {
  const deadline = Date.now() + PATIENCE_MS;
  while (Date.now() < deadline) {
    // Newest first, as the catcher lists them.
    const newest = (await mailTo(address)).find(
      ({ ID }) => !mailsAlreadyThere.includes(ID),
    );
    if (newest) return mailRead(newest.ID);
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  throw new Error(`No mail reached ${address} within ${PATIENCE_MS} ms.`);
}

/** The link to this Broker's issuer in the mail {@link mailArrivedAt} waits
 *  for. A mail may carry other links, a footer's for example. */
export async function linkMailedTo(
  address: string,
  mailsAlreadyThere: readonly string[] = [],
): Promise<string> {
  const { Subject, Text } = await mailArrivedAt(address, mailsAlreadyThere);
  const link = Text.match(/https?:\/\/\S+/g)?.find((url) =>
    url.startsWith(ISSUER),
  );
  if (!link) {
    throw new Error(
      `"${Subject}" reached ${address} with no link to ${ISSUER}.`,
    );
  }
  return link;
}
