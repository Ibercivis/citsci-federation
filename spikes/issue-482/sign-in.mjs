// Spike for issue #482: drive one sign-in at CitSciSort's local environment
// through the Broker, as the `demo` Identity, and report where it ended.
//
// It succeeds only when CitSciSort's API answers the code redemption
// (`POST /api/auth/ibercivis/`) with a token, and the account that token reads
// is the `demo` Identity's address. That answer means the browser and
// the API used the same issuer: the API redeemed the code at the Broker and
// verified an ID token whose `iss` is the address it was configured with.
//
// Plain JavaScript so it runs unchanged on the host and in a container.
//
//   APP_URL         where the browser opens CitSciSort (default http://localhost:3020)
//   CHROMIUM_ARGS   extra Chromium flags, as a JSON array: a rule may hold spaces
//   HEADED          any value: show the browser (host only)

import { chromium } from "playwright";

const APP_URL = process.env.APP_URL ?? "http://localhost:3020";
const BROKER_HOST = "broker.localtest.me:8443";
const args = JSON.parse(process.env.CHROMIUM_ARGS ?? "[]");
if (args.length) console.log(`[sign-in] chromium ${args.join(" ")}`);

const step = (message) => console.log(`[sign-in] ${message}`);

const browser = await chromium.launch({ args, headless: !process.env.HEADED });
// The Broker's certificate is signed by the proxy's local authority. Trusting
// it is not the question here, so the spike does not.
const context = await browser.newContext({ ignoreHTTPSErrors: true });
const page = await context.newPage();
page.setDefaultTimeout(20_000);

const redemption = page.waitForResponse(
  (r) =>
    r.url().includes("/api/auth/ibercivis/") && r.request().method() === "POST",
  { timeout: 60_000 },
);

let ok = false;
try {
  step(`opening ${APP_URL}/login`);
  await page.goto(`${APP_URL}/login`);
  await page.getByRole("button", { name: /Ibercivis/ }).click();

  await page.waitForURL((url) => url.host === BROKER_HOST);
  step(`on the Broker: ${new URL(page.url()).origin}`);
  await page.locator("input[name=username]").fill("demo");
  await page.locator("input[type=password]").fill("demo-password");
  await page.locator("input[type=password]").press("Enter");

  // Consent is asked once per Person and application (ADR-0020).
  const consent = page.locator("[name=accept]");
  const next = await Promise.race([
    consent.waitFor().then(() => "consent"),
    page.waitForURL((url) => url.host !== BROKER_HOST).then(() => "left"),
  ]);
  if (next === "consent") {
    step("consent asked, accepting");
    await consent.click();
  }

  const account = page.waitForResponse((r) =>
    r.url().endsWith("/api/auth/user/"),
  );
  const response = await redemption;
  const body = await response.json().catch(() => ({}));
  step(`code redemption answered ${response.status()}`);
  if (!response.ok() || !body.key) {
    throw new Error(`no API token in the answer: ${JSON.stringify(body)}`);
  }
  // The front end reads the account with the token it was just given.
  const user = await (await account).json();
  step(`signed in at CitSciSort as ${user.email}`);
  ok = user.email === "demo@example.org";
} catch (error) {
  step(`failed at ${page.url()}: ${error.message.split("\n")[0]}`);
} finally {
  await browser.close();
}

step(ok ? "PASS" : "FAIL");
process.exit(ok ? 0 : 1);
