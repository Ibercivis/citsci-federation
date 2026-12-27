/**
 * The single list of Brokered Apps that run a published Conformance Suite
 * release in their own CI (`docs/agents/brokered-app-integration.md`) and
 * receive one rolling bump pull request per release. The example is not a
 * Brokered App, and it is the one repository of ours here: its pull requests
 * go to `main`, because the `federation` rule is for application repositories.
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
  {
    owner: "Ibercivis",
    repo: "OpenRed",
    branch: "federation",
    workflow: ".github/workflows/ibercivis-sign-in.yml",
  },
  {
    owner: "Ibercivis",
    repo: "citsci-federation-example",
    branch: "main",
    workflow: ".github/workflows/conformance-suite.yml",
  },
];

if (import.meta.main) {
  process.stdout.write(`${JSON.stringify(CONFORMANCE_APPS)}\n`);
}
