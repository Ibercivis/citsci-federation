// The health check of the Vite front ends. Vite binds its port before it can
// serve anything, so this asks for the application's entry module
// (`issue #294`). A package missing from a module deeper than the imports of
// the entry module still passes.
//
// Restart the service after you edit this file. Most editors save by renaming
// a new file, the container keeps the old inode, and every probe fails with
// `Cannot find module`.

import http from "node:http";

// The port in the `command` of both services in compose.apps.yaml.
const PORT = 5173;

// No deadline here: `npm install` and Vite's pre-bundling may take any amount
// of time, and the healthcheck's own `timeout` kills this process.
const BETWEEN_ATTEMPTS_MS = 1_000;

type Answer = { status: number; type: string; body: string };

// Null means not ready yet. Vite answers `504` while it optimises dependencies
// again. It leaves a request unanswered while it pre-bundles, so no timeout here.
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

// Vite adds module scripts of its own before the application's, under `/@`, and
// `/@vite/client` answers `200` in any state. The `\s` before each attribute
// keeps `data-src="…"` out.
const MODULE_SCRIPT = /<script(?=[^>]*\stype="module")[^>]*\ssrc="([^"]+)"/g;

const entryIn = (html: string): string | null => {
  for (const [, src] of html.matchAll(MODULE_SCRIPT)) {
    if (src !== undefined && !src.startsWith("/@")) return src;
  }
  return null;
};

// Vite writes the reason as JSON in its 500 page.
const messageIn = (body: string): string =>
  /"message":"((?:[^"\\]|\\.)*)"/.exec(body)?.[1]?.replaceAll('\\"', '"') ??
  "no message in the body";

type Verdict =
  | { state: "healthy" }
  | { state: "failed"; why: string }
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

  // A missing module does not answer 404: the SPA fallback answers `200`.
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
