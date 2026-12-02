// The Vite front ends' health check: whether the dev server can serve the
// application's entry module, not whether it has bound its port. Vite binds
// before it has served anything, so a TCP connect reports `healthy` over a
// front end that can resolve nothing and a browser that gets an error overlay
// (`issue #294`).
//
// There is no compile to ask about, as there is for `openred-web`: Vite
// transforms one module per request and its HMR socket answers
// `{"type":"connected"}` and nothing else. So the entry module answers for
// itself — `200` with a JavaScript content type means Vite resolved and
// transformed it, imports and all.
//
// **This sees the entry module's own imports and no further.** A package
// missing from a module deeper down still answers `200` here, because Vite
// resolves `./App.tsx` without transforming it. Walking the graph would be the
// bundler Vite deliberately is not.
//
// Run as the healthcheck of each Vite service, which is where the compose file
// mounts it. That mount is of this one file, so a tool that saves it by writing
// a new one and renaming — `oxfmt` does, and so do most editors — leaves the
// running containers pointing at the inode that was replaced, and every probe
// then fails with `Cannot find module`. Restart the service after editing this.

import http from "node:http";

// The port both services' own `command` tells Vite to serve. A command that
// changed it and left this behind fails loudly rather than quietly: nothing
// would answer here, and the service would never turn healthy.
const PORT = 5173;

// Two states this probe must not confuse. A container still running
// `npm install`, or one whose first transform waits on Vite's dependency
// pre-bundling, is not ready *yet*, and deserves any amount of time. A module
// the server answered an error for will never turn healthy by waiting. Only
// the second is a failure, and reporting nothing else is what lets the compose
// file keep its retries low.
//
// So there is no deadline in here: the healthcheck's own `timeout` is the
// ceiling, it kills this process, and that is the failure it counts.

const BETWEEN_ATTEMPTS_MS = 1_000;

type Answer = { status: number; type: string; body: string };

// Resolves to null for every state that is not ready *yet*: the port refused
// us, the connection broke, or Vite answered `504`, which it does while it
// re-optimizes dependencies and which is transient by design. A request the
// server takes and does not answer stays pending on purpose — that is Vite
// pre-bundling, and waiting is the right thing to do with it.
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

// The entry path is read rather than written down here, so that it stays
// declared in the one place it already is: each application's `index.html`.
//
// Vite serves that file transformed, and injects two module scripts of its own
// ahead of what it declares — an inline react-refresh preamble, which has no
// `src`, and `/@vite/client`, which answers `200` whatever state the
// application is in. Everything Vite serves of its own lives under `/@`, so
// the first `src` outside that namespace is the application's.
// Each attribute is matched with the whitespace in front of it, so that
// `data-src="…"` is not read as this tag's `src`.
const MODULE_SCRIPT = /<script(?=[^>]*\stype="module")[^>]*\ssrc="([^"]+)"/g;

const entryIn = (html: string): string | null => {
  for (const [, src] of html.matchAll(MODULE_SCRIPT)) {
    if (src !== undefined && !src.startsWith("/@")) return src;
  }
  return null;
};

// Vite's error overlay carries the reason as JSON in the document it serves
// with the 500 — `Failed to resolve import "…" from "src/main.tsx"`. Worth
// repeating into the health log, which is all `docker inspect` has to go on.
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
