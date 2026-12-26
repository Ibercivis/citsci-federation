/**
 * The redirect URI a candidate gives a generic candidate client. Keycloak
 * would import a pattern without an error, and the suite would then pass an
 * application that the production Broker refuses: every Brokered App's
 * redirect URI is exact (`docs/broker/clients.md`, "No redirect URI here is a
 * pattern").
 */
export function checkCandidateRedirectUri(
  env: Readonly<Record<string, string | undefined>> = process.env,
): void {
  const value = env.CONFORMANCE_CANDIDATE_REDIRECT_URI?.trim();
  if (!value) return;
  const refuse = (why: string): never => {
    throw new Error(
      `CONFORMANCE_CANDIDATE_REDIRECT_URI is ${JSON.stringify(value)}, ${why}. ` +
        "Give the application's callback as one exact http or https address.",
    );
  };
  if (value.includes("*")) refuse("a pattern");
  if (!URL.canParse(value)) refuse("not an address");
  if (!["http:", "https:"].includes(new URL(value).protocol)) {
    refuse("not an http or https address");
  }
}
