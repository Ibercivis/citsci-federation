/**
 * The single list of Brokered Apps that run a published Conformance Suite
 * release in their own CI (`docs/agents/brokered-app-integration.md`) and
 * receive one rolling bump pull request per release.
 *
 * Add an application here once its `federation` branch runs
 * `Ibercivis/citsci-federation/conformance@conformance-vX.Y.Z` and the
 * `ibercivis-sign-in-checks` GitHub App is installed on its repository.
 */

export interface ConformanceApp {
  readonly owner: string;
  readonly repo: string;
  readonly branch: string;
  readonly workflow: string;
}

export const CONFORMANCE_APPS: readonly ConformanceApp[] = [
  {
    owner: "Ibercivis",
    repo: "citscisort",
    branch: "federation",
    workflow: ".github/workflows/ibercivis-sign-in.yml",
  },
  {
    owner: "Ibercivis",
    repo: "refactored_platform",
    branch: "federation",
    workflow: ".github/workflows/ibercivis-sign-in.yml",
  },
];

if (import.meta.main) {
  process.stdout.write(`${JSON.stringify(CONFORMANCE_APPS)}\n`);
}
