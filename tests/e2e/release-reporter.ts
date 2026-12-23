/**
 * Names the suite's release and the Broker's commit after a failed run, so that
 * an application can tell a new release of the suite from a change of its own.
 * Both come from the runner image. A run from a checkout has neither.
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
