// `openred-web`'s health check: what its last compile did, not whether its
// port answers. `react-scripts start` binds before webpack compiles, so a TCP
// connect reports `healthy` while the page it serves holds no application
// (`issue #284`).
//
// webpack-dev-server replays the last compile's status to whoever connects to
// its `/ws` path: a WebSocket handshake, then a `hash` frame and the status
// frames for it. `errors` is a failure; `ok` and `warnings` are not.
//
// Run as that service's healthcheck, which is where the compose file mounts it.
// It is a file rather than a `node -e` string because of the patience below,
// which is more logic than a healthcheck string should carry.

import { randomBytes } from "node:crypto";
import net from "node:net";

// Two states this probe must not confuse. A container still running `npm ci`,
// or one whose first compile has not finished, is not ready *yet*, and deserves
// any amount of time. A compile that reported `errors` will never turn healthy
// by waiting. Only the second is a failure, which is what lets the service hold
// three retries rather than buy the first one's patience with ninety.
//
// So there is no deadline in here. The ceiling on this probe is the
// healthcheck's own `timeout`, which kills it and counts a failure — one number,
// declared in the compose file alone.

// Long enough to still be connected when a cold first compile lands, because
// the server pushes the status to every client then. Short enough that a server
// which went quiet without closing is asked again rather than waited on.
const ATTEMPT_MS = 30_000;

// `sendStats` sends `warnings` *and* `errors` for a compile that has both,
// warnings first (webpack-dev-server 4.15.2), so the first status frame is not
// the verdict. One synchronous call writes both, so they reach the socket
// together: this is slack over that, not a guess at how long a frame takes.
const SETTLE_MS = 500;

const BETWEEN_ATTEMPTS_MS = 1_000;

type Compile = "failed" | "compiled";

const handshake = (): string =>
  "GET /ws HTTP/1.1\r\n" +
  "Host: openred-web\r\n" +
  "Upgrade: websocket\r\n" +
  "Connection: Upgrade\r\n" +
  "Sec-WebSocket-Version: 13\r\n" +
  `Sec-WebSocket-Key: ${randomBytes(16).toString("base64")}\r\n\r\n`;

// The frames are unmasked text, so the JSON is in the stream verbatim and no
// frame parser is needed. `errors` is tested first because of the pair above.
// Both tests are anchored on `"type":` because an `overlay` frame carrying
// `"errors":true` arrives before the status on every connection, and a looser
// test reads that as a failed compile.
const compileIn = (frames: string): Compile | null => {
  if (/"type":"errors"/.test(frames)) return "failed";
  if (/"type":"(ok|warnings)"/.test(frames)) return "compiled";
  return null;
};

// One connection, resolving to what the dev server replayed — or to null, which
// is this probe's "not ready": the port refused us, or the server took the
// connection and said nothing, which is what its own handler does while it has
// no stats to send.
const askDevServer = (port: number): Promise<Compile | null> =>
  new Promise((resolve) => {
    let frames = "";
    let settle: ReturnType<typeof setTimeout> | undefined;

    const socket = net.connect(port, "127.0.0.1", () =>
      socket.write(handshake()),
    );

    const conclude = (): void => {
      clearTimeout(settle);
      clearTimeout(attempt);
      socket.destroy();
      resolve(compileIn(frames));
    };

    const attempt = setTimeout(conclude, ATTEMPT_MS);

    socket.on("data", (chunk) => {
      frames += chunk;
      if (compileIn(frames) !== null) {
        clearTimeout(settle);
        settle = setTimeout(conclude, SETTLE_MS);
      }
    });
    // Both ask the same question of whatever arrived first. A connection refused
    // during `npm ci` leaves `frames` empty and reads as not ready; a reset
    // after the status does not throw that status away.
    socket.on("error", conclude);
    socket.on("close", conclude);
  });

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

const port = Number(process.env["PORT"]);
if (!Number.isInteger(port)) {
  console.error(
    `openred-web-health: PORT is not a port number: ${process.env["PORT"]}`,
  );
  process.exit(1);
}

for (;;) {
  const compile = await askDevServer(port);
  if (compile === "failed") {
    console.error("openred-web-health: the last compile failed");
    process.exit(1);
  }
  if (compile !== null) process.exit(0);
  await sleep(BETWEEN_ATTEMPTS_MS);
}
