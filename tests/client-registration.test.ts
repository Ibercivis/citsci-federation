import { describe, expect, it } from "vitest";
import { ISSUER } from "./broker.ts";
import { readAsAnAdministrator } from "./administrator.ts";

/**
 * Only Keycloak's default policies refuse an anonymous registration and hold it
 * to the grant screen. The realm does not declare them, because `derive.ts`
 * would then own Keycloak's whole default set. No policy holds a client to the
 * screen if it is registered with an initial access token, so the realm has none.
 */

/** Keycloak's own provider, not the OIDC one that discovery advertises. The
 *  metadata of that one cannot name a PKCE method, so `code-flow-only` refuses
 *  every request there before Trusted Hosts runs. */
const REGISTRATION_ENDPOINT = `${ISSUER}/clients-registrations/default`;

/** `code-flow-only` accepts it, so a refusal is about who sent it. It names no
 *  URL: Trusted Hosts checks the sender and the URLs behind separate switches,
 *  and only the sender check can refuse this request. */
const VALID_METADATA = {
  clientId: "anonymously-registered",
  publicClient: true,
  standardFlowEnabled: true,
  implicitFlowEnabled: false,
  attributes: { "pkce.code.challenge.method": "S256" },
};

const POLICY_TYPE =
  "org.keycloak.services.clientregistration.policy.ClientRegistrationPolicy";

interface RegistrationPolicy {
  subType: "anonymous" | "authenticated";
  providerId: string;
  config?: Record<string, string[]>;
}

async function anonymousPolicies(): Promise<RegistrationPolicy[]> {
  const policies = (await readAsAnAdministrator(
    `components?type=${encodeURIComponent(POLICY_TYPE)}`,
  )) as RegistrationPolicy[];
  return policies.filter((policy) => policy.subType === "anonymous");
}

describe("the Broker registers no client nobody authorised", () => {
  it("refuses an anonymous registration with valid metadata", async () => {
    const response = await fetch(REGISTRATION_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(VALID_METADATA),
    });
    // Text first: the proxy answers for a Broker that is still starting with a
    // page that is not JSON.
    const text = await response.text();
    let body: Record<string, unknown>;
    try {
      body = JSON.parse(text) as Record<string, unknown>;
    } catch {
      body = { unparsed: text };
    }

    let removed = "";
    if (response.ok && "unparsed" in body) {
      removed =
        " It answered with no JSON, so no registration token came back to delete the client with.";
    } else if (response.ok) {
      // Delete it, so that one failure leaves no stranger in the realm.
      const deleted = await fetch(
        `${REGISTRATION_ENDPOINT}/${String(body.clientId)}`,
        {
          method: "DELETE",
          headers: {
            authorization: `Bearer ${String(body.registrationAccessToken)}`,
          },
        },
      );
      removed = deleted.ok
        ? " The client it registered was deleted again."
        : ` The client it registered is still there: deleting it answered ${deleted.status}.`;
    }
    // Trusted Hosts by name: with `invalid_client_metadata`, the Broker refused
    // the metadata and never tested anonymity.
    expect(
      { status: response.status, ...body },
      `Anyone can register a client at the Broker without an administrator.${removed}`,
    ).toEqual({
      status: 403,
      error: "insufficient_scope",
      error_description: expect.stringContaining("'Trusted Hosts'"),
    });
  });

  it("trusts no host to register anonymously", async () => {
    // The case above fails if the sender check is off. The URL check needs no
    // case: with the sender check on and this list empty, nobody is admitted.
    const trustedHosts = (await anonymousPolicies())
      .filter((policy) => policy.providerId === "trusted-hosts")
      .map(({ config = {} }) => config["trusted-hosts"] ?? []);

    expect(trustedHosts).toEqual([[]]);
  });

  it("holds an anonymously registered client to the grant screen", async () => {
    const providers = (await anonymousPolicies()).map(
      (policy) => policy.providerId,
    );

    expect(providers).toContain("consent-required");
  });

  it("holds no initial access token", async () => {
    const tokens = await readAsAnAdministrator("clients-initial-access");

    expect(
      tokens,
      "a client registered with an initial access token skips the grant screen (ADR-0028)",
    ).toEqual([]);
  });
});
