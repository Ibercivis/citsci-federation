// The `docker compose` arguments of each project the deploy runs, from the
// repository root. The tests render through these too.
import { type OutsideApp, overlay } from "./apps.ts";

/** The composition: the laptop's two files, with deploy/'s changes on top. */
export const composition = (envFile: string): string[] => [
  "compose",
  "--env-file",
  envFile,
  "-f",
  "compose.yaml",
  "-f",
  "compose.apps.yaml",
  "-f",
  "deploy/compose.staging.yaml",
];

/** The composition as a laptop runs it, which the rules compare against. */
export const development = (): string[] => [
  "compose",
  "-f",
  "compose.yaml",
  "-f",
  "compose.apps.yaml",
];

/**
 * An application outside the composition: its own compose file, with its
 * overlay on top. Paths in the overlay are read from its checkout.
 */
export const outside = (
  envFile: string,
  app: OutsideApp,
  composeFile = `apps/${app.folder}/${app.composeFile}`,
): string[] => [
  "compose",
  "--env-file",
  envFile,
  "--project-directory",
  `apps/${app.folder}`,
  "-f",
  composeFile,
  "-f",
  overlay(app),
];

export const CONFIG = ["config", "--format", "json"];
