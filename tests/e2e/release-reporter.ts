/**
 * What a failed run of the Conformance Suite says last: the suite's release
 * and the Broker's commit it ran against. An application's CI turns red for
 * two reasons, its own change or a new release of the suite, and these two
 * lines tell them apart without opening anything.
 *
 * Both come from the runner image, which the release workflow builds from the
 * same commit as the Broker it publishes beside it. A run from a checkout of
 * this repository has neither, and says so.
 */

import type { Reporter } from "vitest/node";

export function releaseReporter(
  env: Record<string, string | undefined> = process.env,
  write: (text: string) => void = (text) => process.stdout.write(text),
): Reporter {
  return {
    // An error outside any case fails the run while `reason` still says
    // "passed": Vitest reads that from the cases alone.
    onTestRunEnd(_modules, errors, reason) {
      if (reason !== "failed" && errors.length === 0) return;
      const version = env.SUITE_VERSION || "not a release";
      const commit = env.BROKER_COMMIT || "not a release";
      write(`\nConformance Suite: ${version}\nBroker commit: ${commit}\n`);
    },
  };
}
