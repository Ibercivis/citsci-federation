/** Why each address is refused: `docs/broker/clients.md`, "Two clients for a
 *  Candidate not yet integrated". */
export function checkCandidateAddresses(
  env: Readonly<Record<string, string | undefined>> = process.env,
): void {
  const given = ADDRESSES.filter((name) => env[name] !== undefined);
  if (given.length === 0) return;
  for (const name of given) checkExact(name, env[name] ?? "");
  if (given.length < ADDRESSES.length) {
    throw new Error(
      `Only ${given.join(", ")} is set: give both ${ADDRESSES.join(" and ")}, ` +
        "or neither for an application that signs in through its own client.",
    );
  }
}

const ADDRESSES = [
  "CONFORMANCE_CANDIDATE_BASE_URL",
  "CONFORMANCE_CANDIDATE_REDIRECT_URI",
] as const;

function checkExact(name: string, value: string): void {
  const refuse = (why: string): never => {
    throw new Error(
      `${name} is ${JSON.stringify(value)}, ${why}. Give one exact http or ` +
        "https address.",
    );
  };
  if (value.trim() === "") refuse("empty");
  if (value !== value.trim()) refuse("with a space that Keycloak would keep");
  if (value.includes("*")) refuse("a pattern");
  if (value.includes("##")) refuse("more than one address");
  const parsed = URL.parse(value);
  if (parsed === null) refuse("not an address");
  if (!["http:", "https:"].includes(parsed?.protocol ?? "")) {
    refuse("not an http or https address");
  }
  if (
    parsed?.protocol === "http:" &&
    parsed.port === "" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname)
  ) {
    refuse("every port of the loopback, because it names none");
  }
  if (value.includes("#")) refuse("an address with a fragment");
}
