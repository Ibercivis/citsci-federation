import { describe, expect, it } from "vitest";
import { ISSUER } from "./broker.ts";
import { readAsAnAdministrator } from "./administrator.ts";

/**
 * The registration endpoint is no way in: nobody registers a client without
 * an administrator, and a client registered anonymously would still have to
 * show the grant screen (ADR-0028).
 *
 * Both hold only by policies Keycloak adds when it imports the realm. The
 * declaration says nothing about them, and is not meant to: `derive.ts` would
 * then own Keycloak's whole default set. So these cases hold the defaults in
 * place, and fail the day a trusted host, an initial access token, or the
 * removal of the consent policy turns registration into a door.
 */

/** Keycloak's own registration provider. The OIDC one, the endpoint discovery
 *  advertises, cannot carry a PKCE method in its metadata, so `code-flow-only`
 *  refuses every request there before Trusted Hosts runs. A refusal there
 *  would pass whether or not anonymity is refused. Both providers answer to
 *  the same policies. */
const REGISTRATION_ENDPOINT = `${ISSUER}/clients-registrations/default`;

/** Metadata `code-flow-only` accepts: a public client, code flow only,
 *  S256 PKCE. Anything refused for this request is refused for who sent it.
 *
 *  It names no URL. Trusted Hosts checks the sender's host and every URL the
 *  client names, each check behind its own switch, so a client that names
 *  none passes on the URL check alone: only the host check refuses it. */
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
    // Read as text first: the proxy answers a Broker that is still starting
    // with a page that is not JSON, and only the status says so.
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
      // A client now exists. Take it back out with the token it came with,
      // so one failure does not leave a stranger registered in the realm.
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
    // Trusted Hosts by name: `invalid_client_metadata` would mean the
    // metadata was refused and anonymity never tested.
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
    // The host check is left to the refusal above: the probe names no URL, so
    // it is admitted the day that check is turned off. The URL check needs no
    // case: with the host check on and this list empty, nobody is admitted.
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
    // A client registered with one is held to the authenticated policies,
    // and none of those requires the grant screen. With none in the realm,
    // only an administrator can register, and an administrator can make a
    // client without the screen anyway.
    const tokens = await readAsAnAdministrator("clients-initial-access");

    expect(tokens).toEqual([]);
  });
});
