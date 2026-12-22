// The health check of the Vite front ends: it asks whether the dev server can
// serve the entry module of the application, not whether the port is bound.
// Vite binds the port before it can serve anything (`issue #294`).
//
// A `200` with a JavaScript content type means that Vite resolved and
// transformed the entry module and its imports. Vite has no compile step to
// ask about, and its HMR socket only answers `{"type":"connected"}`.
//
// **This sees the imports of the entry module and no further.** A package
// missing from a module deeper down still answers `200` here.
//
// The compose file mounts this one file into each Vite service. A tool that
// saves by writing a new file and renaming it (`oxfmt` does, and so do most
// editors) leaves the running containers on the old inode, and every probe
// fails with `Cannot find module`. Restart the service after editing this.

import http from "node:http";

// The port in the `command` of both services. If that changes and this does
// not, the service never turns healthy.
const PORT = 5173;

// A container that runs `npm install`, or waits on Vite's dependency
// pre-bundling, is not ready yet, and may take any amount of time. A module
// that the server answered with an error never turns healthy. Only the second
// is a failure. There is no deadline here: the healthcheck's own `timeout`
// kills this process.

const BETWEEN_ATTEMPTS_MS = 1_000;

type Answer = { status: number; type: string; body: string };

// Resolves to null for every state that is not ready yet: the port refused,
// the connection broke, or Vite answered `504`, which it does while it
// optimises dependencies again. A request that the server takes and does not
// answer stays pending on purpose: that is Vite pre-bundling.
const askDevServer = (path: string): Promise<Answer | null> =>
  new Promise((resolve) => {
    const request = http.get(
      { host: "127.0.0.1", port: PORT, path },
      (response) => {
        let body = "";
        response.setEncoding("utf8");
        response.on("data", (chunk: string) => (body += chunk));
        response.on("error", () => resolve(null));
        response.on("end", () =>
          resolve(
            response.statusCode === 504
              ? null
              : {
                  status: response.statusCode ?? 0,
                  type: response.headers["content-type"] ?? "",
                  body,
                },
          ),
        );
      },
    );
    request.on("error", () => resolve(null));
  });

// The entry path is read from each application's `index.html`, where it is
// already declared. Vite adds two module scripts of its own before it: an
// inline react-refresh preamble with no `src`, and `/@vite/client`, which
// answers `200` in any state. Vite serves its own modules under `/@`, so the
// first `src` outside it is the application's. Each attribute is matched with
// the whitespace before it, so that `data-src="…"` is not read as `src`.
const MODULE_SCRIPT = /<script(?=[^>]*\stype="module")[^>]*\ssrc="([^"]+)"/g;

const entryIn = (html: string): string | null => {
  for (const [, src] of html.matchAll(MODULE_SCRIPT)) {
    if (src !== undefined && !src.startsWith("/@")) return src;
  }
  return null;
};

// Vite's error overlay carries the reason as JSON in the 500 page. The health
// log, which is all `docker inspect` shows, repeats it.
const messageIn = (body: string): string =>
  /"message":"((?:[^"\\]|\\.)*)"/
    .exec(body)?.[1]
    // The message is JSON inside JSON, so the import it names arrives escaped.
    ?.replaceAll('\\"', '"') ?? "no message in the body";

type Verdict =
  | { state: "healthy" }
  | { state: "failed"; why: string }
  // Not ready yet. Nothing to report and nothing to decide: ask again.
  | { state: "waiting" };

const probe = async (): Promise<Verdict> => {
  const shell = await askDevServer("/");
  if (shell === null) return { state: "waiting" };
  if (shell.status !== 200) {
    return { state: "failed", why: `GET / answered ${shell.status}` };
  }

  const entry = entryIn(shell.body);
  if (entry === null) {
    return {
      state: "failed",
      why: "the page it serves declares no entry module",
    };
  }

  const entryModule = await askDevServer(entry);
  if (entryModule === null) return { state: "waiting" };

  if (entryModule.status !== 200) {
    return {
      state: "failed",
      why: `GET ${entry} answered ${entryModule.status}: ${messageIn(entryModule.body)}`,
    };
  }

  // The SPA fallback serves the same shell as `/`, with a `200`, for any path
  // that is not a module the server has — a missing module does not 404. So
  // the content type is what separates a transform from that fallback, and
  // an entry that moved fails this check rather than passing it.
  if (!/^(?:text|application)\/javascript\b/.test(entryModule.type)) {
    return {
      state: "failed",
      why: `GET ${entry} answered ${entryModule.type}, which is the SPA fallback rather than a module`,
    };
  }

  return { state: "healthy" };
};

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

for (;;) {
  const verdict = await probe();
  if (verdict.state === "failed") {
    console.error(`vite-health: ${verdict.why}`);
    process.exit(1);
  }
  if (verdict.state === "healthy") process.exit(0);
  await sleep(BETWEEN_ATTEMPTS_MS);
}
