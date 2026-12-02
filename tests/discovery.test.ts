import { request as overHttp } from "node:http";
import { request as overHttps } from "node:https";
import { beforeAll, describe, expect, it } from "vitest";
import {
  DISCOVERY_URL,
  type Discovery,
  ISSUER,
  fetchDiscovery,
} from "./broker.ts";
import { inContainer, runningStack } from "./stack.ts";

interface Answer {
  status: number;
  body: string;
}

const ISSUER_URL = new URL(ISSUER);
const DISCOVERY_PATH = new URL(DISCOVERY_URL).pathname;

/** Collects a response without interpreting it: a hostname the composition
 *  does not serve is answered by the proxy itself, so there is no document to
 *  parse. */
function answerOf(call: ReturnType<typeof overHttp>): Promise<Answer> {
  return new Promise((resolve, reject) => {
    call.on("response", (response) => {
      let body = "";
      response.on("data", (chunk) => (body += chunk));
      response.on("end", () =>
        resolve({ status: response.statusCode ?? 0, body }),
      );
    });
    call.on("error", reject);
    call.end();
  });
}

/**
 * Asks the proxy's plain-HTTP port for the discovery path while claiming to be
 * a given host. That port serves the Brokered Apps and Mailpit, not the
 * Broker, and 8080 is spelled out because it is the address somebody types:
 * no configured value names it once the issuer moved to HTTPS.
 */
function overPlainHttpAsHost(host: string): Promise<Answer> {
  return answerOf(
    overHttp({
      host: "127.0.0.1",
      port: 8080,
      path: DISCOVERY_PATH,
      headers: { host },
    }),
  );
}

/**
 * Asks the issuer's own port over TLS, naming one host in the handshake (SNI)
 * and another, or the same, in the Host header. Verified against the
 * authority vitest.config.ts adds to Node's trust; nothing here turns
 * verification off.
 */
function overTlsAs(servername: string, host: string): Promise<Answer> {
  return answerOf(
    overHttps({
      host: "127.0.0.1",
      port: ISSUER_URL.port,
      servername,
      path: DISCOVERY_PATH,
      headers: { host },
    }),
  );
}

const STACK = runningStack();

/**
 * Fetches a URL from inside the compose network and prints the status line,
 * the headers and the body — which is how a containerised Brokered App reaches
 * the Broker, and the only place some of these properties are observable at
 * all.
 *
 * It asks compose for a shell in a container the stack already has up, so no
 * image tag and no network name is spelled out twice. A throwaway container
 * would read the same and used to: `tests/stack.ts` says what it left behind.
 *
 * It runs in the Mock Identity Source's container because that one carries
 * Node, and Node speaks TLS: the Broker is served over HTTPS, which the
 * shell's own TCP redirection the Keycloak image offers cannot. The proxy's
 * root certificate is mounted there (compose.yaml), and trusted the same way
 * a Brokered App trusts it, by adding it rather than by not checking.
 *
 * This is the one thing here that names a service of the stack rather than
 * speaking only the protocol. What the cases below assert is still what a
 * Brokered App observes from where it will actually run: replacing the
 * provider would change the service named on this line and nothing else.
 */
function fromInsideTheNetwork(url: string): string {
  const fetchAndPrint =
    "fetch(process.argv[1]).then(async (r) => {" +
    ' console.log("HTTP " + r.status);' +
    ' for (const [k, v] of r.headers) console.log(k + ": " + v);' +
    " console.log(); console.log(await r.text()); })";
  return inContainer(
    STACK,
    "mock-identity-source",
    `NODE_EXTRA_CA_CERTS=/proxy-ca/root.crt node -e '${fetchAndPrint}' '${url}'`,
  );
}

describe("the Broker announces itself as one issuer", () => {
  let discovery: Discovery;

  beforeAll(async () => {
    discovery = await fetchDiscovery();
  });

  it("serves a discovery document whose issuer is the configured value", () => {
    // Not a value assembled here from a hostname and a realm name, and not
    // one read out of a database: the string this repository configures, as
    // ADR-0001 requires.
    expect(discovery.issuer).toBe(ISSUER);
  });

  it("keeps /realms/<name> in the path", () => {
    // Stripping it fights Keycloak's multi-realm design and, with ADR-0001
    // and ADR-0002 in place, protects nothing still at risk. The reverse
    // proxy in front rewrites nothing.
    expect(new URL(discovery.issuer).pathname).toMatch(/^\/realms\/[^/]+$/);
  });

  it("gives a Brokered App the endpoints it needs to run a code flow", () => {
    expect(discovery.authorization_endpoint).toContain(ISSUER);
    expect(discovery.token_endpoint).toContain(ISSUER);
    expect(discovery.jwks_uri).toContain(ISSUER);
  });

  it("lets a Brokered App validate tokens knowing only the issuer", async () => {
    // What a Brokered App holds is one configured string, and everything it
    // needs to check a token has to be reachable from it: it persists no
    // issuer, keeps no copy of a key (ADR-0001). So this starts from the
    // string and walks, rather than from the helper the rest of the suite
    // uses — the walk is the evidence.
    const announced = await fetch(`${ISSUER}/.well-known/openid-configuration`);
    expect(announced.ok).toBe(true);
    const { jwks_uri } = (await announced.json()) as Discovery;

    const published = (await (await fetch(jwks_uri)).json()) as {
      keys?: unknown[];
    };

    expect(published.keys).toEqual(expect.any(Array));
    expect(published.keys?.length).toBeGreaterThan(0);
  });

  it("names the same issuer whoever asks, and from wherever", () => {
    // Unpinned, Keycloak derives the issuer from the host it was asked
    // through: a browser would be told one issuer and a container on the
    // compose network another. Two issuers for one Broker is what a Brokered
    // App must never see, and a Brokered App validates `iss` — so it would
    // break inside the network, with an error that names nothing.
    //
    // Asked at its service name, which is the one address that reaches the
    // provider without passing the proxy at all. The proxy used to forward
    // any hostname and this case faked a Host header through it; it now
    // serves only the names it is configured with (proxy/Caddyfile), so the
    // question has to be put to the provider directly or not at all.
    const asAContainerWouldAppear = fromInsideTheNetwork(
      `http://keycloak:8080${DISCOVERY_PATH}`,
    );

    expect(asAContainerWouldAppear).toContain("HTTP 200");
    expect(asAContainerWouldAppear).toContain(`"issuer":"${ISSUER}"`);
  });

  it("is not reachable through the proxy by a hostname it does not serve", async () => {
    // The composition's whole shape rests on a hostname being the only way
    // in (ADR-0001, ADR-0012): a request that reached the Broker as
    // `localhost:8080` would succeed, and would succeed with cookies and a
    // `redirect_uri` production never sees. So the proxy answers for itself
    // rather than forwarding, and what it answers is a refusal.
    //
    // `localhost` rather than an invented name on purpose: it is the address
    // somebody actually types, and the one a published port would have made
    // work.
    const refused = await overPlainHttpAsHost("localhost:8080");

    expect(refused.status).toBe(404);
    expect(refused.body).not.toContain('"issuer"');
  });

  it("serves no certificate for a hostname it does not serve", async () => {
    // The HTTPS port's refusal comes before HTTP does: the proxy holds a
    // certificate for the issuer's hostname and for nothing else, so the
    // handshake for any other name fails. Asked once by the issuer's own name
    // first, so that a port nothing listens on cannot pass for a refusal.
    expect((await overTlsAs(ISSUER_URL.hostname, ISSUER_URL.host)).status).toBe(
      200,
    );

    // The proxy ends the handshake with an alert of its own, which is what
    // tells this refusal apart from a certificate the client rejected.
    await expect(overTlsAs("localtest.me", "localtest.me")).rejects.toThrow(
      /alert internal error/,
    );
  });

  it("refuses a Host the handshake did not name", async () => {
    // The other way round: the right name in the handshake and another in
    // the request. Without strict SNI checking the proxy would route by the
    // Host header alone, after a certificate check that vouched for a
    // different name.
    const refused = await overTlsAs(ISSUER_URL.hostname, "localhost:8443");

    expect(refused.status).toBe(421);
    expect(refused.body).not.toContain('"issuer"');
  });

  it("answers to that issuer's own hostname from inside the network", () => {
    // The other half of one issuer: the name has to resolve on both sides of
    // the port mapping, or a Brokered App cannot reach the issuer it is told
    // to trust — a Person would sign in and the application would fail to
    // fetch a key. Nothing on the host can prove that, so this case runs
    // inside the compose network, where the applications will run.
    const probe = fromInsideTheNetwork(DISCOVERY_URL);

    expect(probe).toContain("HTTP 200");
    expect(probe).toContain(`"issuer":"${ISSUER}"`);
    // Through the proxy, and provably so. Public DNS sends the issuer's
    // hostname to 127.0.0.1, so without the proxy's network alias the name
    // would resolve to the probing container itself. `Via` is what only the
    // proxy adds (RFC 9110), and what tells the alias apart from anything
    // else that might happen to answer.
    expect(probe).toContain("via: 1.1 Caddy");
  });
});
