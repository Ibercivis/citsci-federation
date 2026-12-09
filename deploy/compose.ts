// The `docker compose` arguments of each project the deploy runs, from the
// repository root. The tests render through these too.
import { folderOf, type OutsideApp, overlay } from "./apps.ts";
import type { Config } from "./config.ts";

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
  composeFile = `apps/${folderOf(app)}/${app.composeFile}`,
): string[] => [
  "compose",
  "--env-file",
  envFile,
  "--project-directory",
  `apps/${folderOf(app)}`,
  "-f",
  composeFile,
  "-f",
  overlay(app),
];

export const CONFIG = ["config", "--format", "json"];

/**
 * The services of a rendered configuration that bind-mount something from the
 * host. A running container keeps a file the checkout has since replaced, so
 * the deploy makes these again. The data of every other service is in a
 * volume, and `up` leaves it running unless its image or configuration
 * changed.
 */
export const bindMounting = (config: Config): string[] =>
  Object.entries(config.services)
    .filter(([, service]) =>
      (service.volumes ?? []).some((volume) => volume.type === "bind"),
    )
    .map(([name]) => name);
