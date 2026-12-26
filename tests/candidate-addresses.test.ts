import { describe, expect, it } from "vitest";
import { checkCandidateAddresses } from "./e2e/candidate-addresses.ts";

/** Why a pattern is refused: `docs/broker/clients.md`, "Two clients for a
 *  Candidate not yet integrated". */
const BASE_URL = "http://localhost:4000";
const REDIRECT_URI =
  "http://localhost:4000/accounts/oidc/ibercivis/login/callback/";

const NOT_EXACT: ReadonlyArray<[string, string]> = [
  ["a pattern", "http://localhost:4000/*"],
  ["a pattern in the host", "https://*.example.org/callback"],
  ["two addresses", "http://localhost:4000##http://localhost:5000"],
  ["no address at all", "/callback"],
  ["the redirect URIs, as Keycloak reads +", "+"],
  ["a custom scheme", "org.example.app:/callback"],
  // Keycloak takes a set name as given, so an empty value replaces the
  // realm's default, and a space stays part of the address.
  ["empty", ""],
  ["only spaces", "   "],
  ["an address with a space before it", " http://localhost:4000/callback"],
  ["an address with a space after it", "http://localhost:4000/callback "],
  ["an address with a fragment", "http://localhost:4000/callback#top"],
  ["an address with an empty fragment", "http://localhost:4000/callback#"],
  // Keycloak accepts every port for a loopback address that names none.
  ["the loopback by name with no port", "http://localhost/callback"],
  ["the IPv4 loopback with no port", "http://127.0.0.1/callback"],
  ["the IPv6 loopback with no port", "http://[::1]/callback"],
  ["the loopback with the default port", "http://localhost:80/callback"],
];

describe("the addresses a candidate gives its generic client", () => {
  it("are not needed by a candidate that signs in through its own client", () => {
    expect(() => checkCandidateAddresses({})).not.toThrow();
  });

  it("are taken as exact addresses", () => {
    expect(() =>
      checkCandidateAddresses({
        CONFORMANCE_CANDIDATE_BASE_URL: BASE_URL,
        CONFORMANCE_CANDIDATE_REDIRECT_URI: REDIRECT_URI,
      }),
    ).not.toThrow();
  });

  it.each([
    ["the base address alone", { CONFORMANCE_CANDIDATE_BASE_URL: BASE_URL }],
    [
      "the redirect URI alone",
      { CONFORMANCE_CANDIDATE_REDIRECT_URI: REDIRECT_URI },
    ],
  ])("are refused when the candidate gives %s", (_which, env) => {
    expect(() => checkCandidateAddresses(env)).toThrow(/both/);
  });

  it("are refused when the candidate sets both to nothing", () => {
    // Compose passes a name that the shell sets to "", and Keycloak then
    // imports "" in place of the realm's default.
    expect(() =>
      checkCandidateAddresses({
        CONFORMANCE_CANDIDATE_BASE_URL: "",
        CONFORMANCE_CANDIDATE_REDIRECT_URI: "",
      }),
    ).toThrow(/^CONFORMANCE_CANDIDATE_BASE_URL is ""/);
  });

  it.each(NOT_EXACT)("refuse a redirect URI that is %s", (_what, value) => {
    expect(() =>
      checkCandidateAddresses({
        CONFORMANCE_CANDIDATE_BASE_URL: BASE_URL,
        CONFORMANCE_CANDIDATE_REDIRECT_URI: value,
      }),
    ).toThrow(/^CONFORMANCE_CANDIDATE_REDIRECT_URI is /);
  });

  it.each(NOT_EXACT)("refuse a base address that is %s", (_what, value) => {
    expect(() =>
      checkCandidateAddresses({
        CONFORMANCE_CANDIDATE_BASE_URL: value,
        CONFORMANCE_CANDIDATE_REDIRECT_URI: REDIRECT_URI,
      }),
    ).toThrow(/^CONFORMANCE_CANDIDATE_BASE_URL is /);
  });
});
