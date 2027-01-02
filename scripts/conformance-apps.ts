// `docs/agents/brokered-app-integration.md`, "Releasing the Conformance Suite".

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
