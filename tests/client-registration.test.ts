import { describe, expect, it } from "vitest";
import { ISSUER } from "./broker.ts";
import { readAsAnAdministrator } from "./administrator.ts";

/**
 * Only Keycloak's default policies refuse an anonymous registration and hold it
 * to the grant screen. The realm does not declare them, because `derive.ts`
 * would then own Keycloak's whole default set. No policy holds a client to the
 * screen if it is registered with an initial access token, so the realm has none.
 */

/** Keycloak's own provider. The OIDC one, which discovery gives, cannot name a
 *  PKCE method, so `code-flow-only` refuses before Trusted Hosts runs. */
const REGISTRATION_ENDPOINT = `${ISSUER}/clients-registrations/default`;

/** `code-flow-only` accepts it, and it has no URL, which Trusted Hosts checks
 *  behind a separate switch. So a refusal is about who sent it. */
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
    // While the Broker starts, the proxy answers with a page and not with JSON.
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
    // `invalid_client_metadata` would be a refusal of the metadata, and not of
    // the anonymous sender.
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
    // With the sender check on and this list empty, nobody is admitted.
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
      "a client registered with an initial access token skips the grant screen",
    ).toEqual([]);
  });
});
