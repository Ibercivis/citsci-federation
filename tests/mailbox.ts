/** The mail the Broker sent. A case reads a link from here and never builds it:
 *  only a link that was mailed proves that the Person holds the address. */

import { ISSUER, configured } from "./broker.ts";

// Read per call: the released runner imports this module for every Candidate,
// and most of them never read mail.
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

/** Only for an address the case minted. For any other, see {@link mailsTo}. */
export async function mailCountTo(address: string): Promise<number> {
  return (await mailTo(address)).length;
}

/**
 * The identifiers of an address's mails, newest first. A case takes them as a
 * mark and never compares counts: on a long-lived stack the catcher drops its
 * oldest mail, so a count can stay the same when a mail arrives (`issue #319`).
 */
export async function mailsTo(address: string): Promise<string[]> {
  return (await mailTo(address)).map(({ ID }) => ID);
}

/** The mails that arrived since the mark, newest first. */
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

/** Waits for the newest mail that is not in the mark. It does not notice a
 *  second one: count with {@link mailsSince} after it. */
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

/** Only a link to this Broker's issuer: a mail may contain other links. */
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
