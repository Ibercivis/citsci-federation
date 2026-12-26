import { describe, expect, it } from "vitest";
import { checkCandidateRedirectUri } from "./e2e/candidate-redirect.ts";

/** Why a pattern is refused: `docs/broker/clients.md`, "Two clients for a
 *  Candidate not yet integrated". */
describe("the redirect URI a candidate gives its generic client", () => {
  it("is not needed by a candidate that signs in through its own client", () => {
    expect(() => checkCandidateRedirectUri({})).not.toThrow();
  });

  it("is taken as an exact address", () => {
    expect(() =>
      checkCandidateRedirectUri({
        CONFORMANCE_CANDIDATE_REDIRECT_URI:
          "http://localhost:4000/accounts/oidc/ibercivis/login/callback/",
      }),
    ).not.toThrow();
  });

  it.each([
    ["a pattern", "http://localhost:4000/*"],
    ["a pattern in the host", "https://*.example.org/callback"],
    ["no address at all", "/callback"],
    ["a custom scheme", "org.example.app:/callback"],
  ])("is refused when it is %s", (_what, value) => {
    expect(() =>
      checkCandidateRedirectUri({ CONFORMANCE_CANDIDATE_REDIRECT_URI: value }),
    ).toThrow(/CONFORMANCE_CANDIDATE_REDIRECT_URI/);
  });
});
