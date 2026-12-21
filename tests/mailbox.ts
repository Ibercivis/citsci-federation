/**
 * The mail the Broker sent, read where it lands in the declared stack: the
 * mail catcher `compose.yaml` runs in place of a real mail server.
 *
 * A Person proves they hold an address by following a link that only reached
 * that address. Reading the link from here is the same proof, and a case that
 * builds the link itself instead proves nothing about the Broker.
 */

import { ISSUER, configured } from "./broker.ts";

// The inbox is declared once, as the address the proxy serves it at: the
// composition's applications send here too, and a second variable for the
// same URL is a variable that can disagree with the one the proxy reads.
// Read when a mail is, not on import: the released runner imports this module
// for every Candidate, and only the parts that read mail need the inbox.
const mailbox = (): string => configured("MAIL_BASE_URL");

/** How long a mail may take to arrive before a case calls it never sent. */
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
 * How many mails an address has received. A case that expects none reads this
 * rather than waiting for a link that should never come.
 *
 * **For an address the case minted**, where every mail in the catcher is one
 * this case caused. An address that outlives the case — a fixed Identity's —
 * accumulates across runs and is read against a mark instead
 * ({@link mailsTo}), because a count cannot tell an arrival from a departure
 * once the catcher starts dropping its oldest.
 */
export async function mailCountTo(address: string): Promise<number> {
  return (await mailTo(address)).length;
}

/**
 * The mails an address holds now, newest first, each by the identifier the
 * catcher gave it.
 *
 * **This is what a case takes as a mark**, and the reason it is identifiers
 * rather than a count: the catcher holds a bounded number of mails and drops
 * its oldest to stay there, so on a long-lived stack a mail arriving and a
 * mail being dropped leave the count where it was. An address a case minted
 * is safe either way; one a fixed Identity accumulates across runs is not
 * (`issue #319`).
 *
 * The catcher answers with its newest first and caps how many it returns, so
 * a mark taken on a very full address is the newest of them. That costs
 * nothing here: what is read against a mark is only ever what arrived after
 * it, and anything that arrives is newer than everything in it.
 */
export async function mailsTo(address: string): Promise<string[]> {
  return (await mailTo(address)).map(({ ID }) => ID);
}

/**
 * The mails `address` holds that are not in `mailsAlreadyThere`, newest
 * first — the ones that arrived since that mark was read.
 *
 * What a case counts when it holds the Broker to a number of mails — one per
 * bad arrival, which is the price ADR-0004 accepts. Taking a mark off a count
 * answers that wrongly on a long-lived stack, for the reason above.
 */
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

/** A mail as the catcher holds it: its subject, and its body as text and as
 *  HTML. For a case that holds the Broker to what a mail says. */
export const mailRead = (id: string) => json<Mail>(`/api/v1/message/${id}`);

/**
 * The newest mail sent to `address` that is not in `mailsAlreadyThere`, read,
 * waiting for one to arrive.
 *
 * Newest rather than only: it returns as soon as one mail is there and says
 * nothing about a second. Counting them is {@link mailsSince}, asked after
 * this has done the waiting.
 */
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

/**
 * The link to the Broker in the newest mail sent to `address` that is not in
 * `mailsAlreadyThere`, waiting for one to arrive, as {@link mailArrivedAt}
 * does.
 *
 * Only a link back to this Broker's issuer counts: a mail may carry others,
 * and following the wrong one would be a Person clicking on a footer.
 */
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
