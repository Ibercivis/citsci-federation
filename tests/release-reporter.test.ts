/**
 * Issue #485: a failed run of the published runner says which release of the
 * suite ran and which commit of the Broker it ran against, so a red run in an
 * application's CI can be told apart from a Broker that changed under it.
 * Needs neither the Broker nor a browser.
 */

import { describe, expect, it } from "vitest";
import { releaseReporter } from "./e2e/release-reporter.ts";

/** What the reporter writes at the end of a run that ended as `reason`,
 *  with `errors` unhandled errors outside any case. */
function endOfRun(
  env: Record<string, string>,
  reason: "passed" | "failed" | "interrupted",
  errors = 0,
): string {
  let written = "";
  const reporter = releaseReporter(env, (text) => {
    written += text;
  });
  const unhandled = Array.from({ length: errors }, () => ({
    message: "an unhandled rejection",
  }));
  reporter.onTestRunEnd?.([], unhandled, reason);
  return written;
}

const RELEASE = {
  SUITE_VERSION: "conformance-v1.2.3",
  BROKER_COMMIT: "0123456789abcdef0123456789abcdef01234567",
};

describe("the end of a run of the Conformance Suite", () => {
  it("names the suite's release and the Broker's commit when the run failed", () => {
    const written = endOfRun(RELEASE, "failed");
    expect(written).toContain("conformance-v1.2.3");
    expect(written).toContain("0123456789abcdef0123456789abcdef01234567");
  });

  it("names them when every case passed and an error outside any case failed the run", () => {
    expect(endOfRun(RELEASE, "passed", 1)).toContain("conformance-v1.2.3");
  });

  it("says nothing when the run passed", () => {
    expect(endOfRun(RELEASE, "passed")).toBe("");
  });

  it("says the run was no release when it has neither", () => {
    expect(endOfRun({}, "failed")).toMatch(/not a release/);
  });
});
