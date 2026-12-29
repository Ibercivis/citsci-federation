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

/** 8080, because somebody types it and no configured value names that port. */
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

/** `servername` goes in the TLS handshake (SNI), `host` in the Host header. */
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

/** Fetches from inside the compose network, where a containerised Brokered App
 *  reaches the Broker. The Mock Identity Source's container has Node: the shell
 *  of the Keycloak image cannot speak TLS. */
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
    // Why: ADR-0002, "configuration, not data".
    expect(discovery.issuer).toBe(ISSUER);
  });

  it("keeps /realms/<name> in the path", () => {
    // Why: docs/specs/spec-shared-identification.md, "stays in the path".
    expect(new URL(discovery.issuer).pathname).toMatch(/^\/realms\/[^/]+$/);
  });

  it("gives a Brokered App the endpoints it needs to run a code flow", () => {
    expect(discovery.authorization_endpoint).toContain(ISSUER);
    expect(discovery.token_endpoint).toContain(ISSUER);
    expect(discovery.jwks_uri).toContain(ISSUER);
  });

  it("lets a Brokered App validate tokens knowing only the issuer", async () => {
    // From the issuer alone, which is all a Brokered App has (ADR-0002).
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
    // Unpinned, Keycloak would take the issuer from the Host of the request.
    // Only the service name reaches Keycloak past the proxy.
    const asAContainerWouldAppear = fromInsideTheNetwork(
      `http://keycloak:8080${DISCOVERY_PATH}`,
    );

    expect(asAContainerWouldAppear).toContain("HTTP 200");
    expect(asAContainerWouldAppear).toContain(`"issuer":"${ISSUER}"`);
  });

  it("is not reachable through the proxy by a hostname it does not serve", async () => {
    // docs/specs/spec-shared-identification.md, "reached through the proxy".
    const refused = await overPlainHttpAsHost("localhost:8080");

    expect(refused.status).toBe(404);
    expect(refused.body).not.toContain('"issuer"');
  });

  it("serves no certificate for a hostname it does not serve", async () => {
    // The issuer's own name first: a closed port would look like a refusal.
    expect((await overTlsAs(ISSUER_URL.hostname, ISSUER_URL.host)).status).toBe(
      200,
    );

    // The proxy's own alert, not a certificate that this client rejected.
    await expect(overTlsAs("localtest.me", "localtest.me")).rejects.toThrow(
      /alert internal error/,
    );
  });

  it("refuses a Host the handshake did not name", async () => {
    // `strict_sni_host` in `proxy/Caddyfile`.
    const refused = await overTlsAs(ISSUER_URL.hostname, "localhost:8443");

    expect(refused.status).toBe(421);
    expect(refused.body).not.toContain('"issuer"');
  });

  it("answers to that issuer's own hostname from inside the network", () => {
    // The name resolves here by the proxy's network alias in `compose.yaml`.
    const probe = fromInsideTheNetwork(DISCOVERY_URL);

    expect(probe).toContain("HTTP 200");
    expect(probe).toContain(`"issuer":"${ISSUER}"`);
    // Without the alias, public DNS sends the probe to its own container.
    expect(probe, "answered by the proxy, not the probing container").toContain(
      "via: 1.1 Caddy",
    );
  });
});
