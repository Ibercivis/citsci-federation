import { type RequestListener, type Server, createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { requireAnswering } from "./e2e/composition.ts";

const servers: Server[] = [];

async function listening(answer: RequestListener): Promise<string> {
  const server = createServer(answer);
  servers.push(server);
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const close = (server: Server): Promise<void> =>
  new Promise((resolve) => {
    server.close(() => resolve());
    server.closeAllConnections();
  });

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(servers.splice(0).map(close));
});

describe("the check that an application answers", () => {
  it("passes when only the first request fails, and logs why it failed", async () => {
    const warned = vi.spyOn(console, "warn").mockReturnValue();
    let requests = 0;
    const base = await listening((_request, response) => {
      requests += 1;
      response.writeHead(requests === 1 ? 503 : 200).end();
    });

    await requireAnswering([base]);

    expect(warned.mock.calls.flat().join("\n")).toContain(
      `${base}, attempt 1 of 5: HTTP 503`,
    );
  });

  it("fails with the network error when nothing listens there", async () => {
    vi.spyOn(console, "warn").mockReturnValue();
    const base = await listening((_request, response) => response.end());
    await Promise.all(servers.splice(0).map(close));

    await expect(requireAnswering([base])).rejects.toThrow(
      /Not answering: .*ECONNREFUSED/s,
    );
  });

  it("names only the address that does not answer", async () => {
    vi.spyOn(console, "warn").mockReturnValue();
    const up = await listening((_request, response) => response.end());
    const down = await listening((_request, response) =>
      response.writeHead(502).end(),
    );

    const failure = await requireAnswering([up, down]).catch(String);

    expect(failure).toContain(`${down} (HTTP 502)`);
    expect(failure).not.toContain(up);
  });
});
