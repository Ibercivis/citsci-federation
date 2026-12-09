// The Brokered Apps the staging deploy runs, and those of them a laptop runs.
// The deploy, its tests, the rules on the rendered configuration, and the
// laptop's scripts/checkout-apps.sh and scripts/app-steps.ts all read them
// from here.
//
// Everything the deploy can read off the rendered configuration (ports,
// network aliases, mounts) is read there, not written down here.
//
// Run by Node on the host with its types stripped: see deploy/README.md.

/** One address read back after a deploy, by a marker only its application could answer with. */
export interface SmokeCheck {
  /** What the public output calls it. */
  readonly label: string;
  /** The env file variable holding the address. */
  readonly address: string;
  readonly path: string;
  readonly marker: string;
}

/** A repository checked out under apps/ at its `federation` branch. */
export interface Repository {
  /**
   * Named after the repository rather than the application, because what
   * lands in it is that repository and `git` is run in it by hand.
   */
  readonly folder: string;
  readonly remote: string;
}

interface Common {
  /**
   * Lower case. Its upper case is the prefix of the application's variables in
   * the env file (`<PREFIX>_CLIENT_ID`, `_CLIENT_SECRET`, `_DB_PASSWORD`,
   * `_SECRET_KEY`), and `staging_<name>` its settings module in
   * deploy/settings/.
   */
  readonly name: string;
  /** Its Django services. The migrations and the seed run in the first. */
  readonly django: readonly [string, ...string[]];
  readonly checks: readonly SmokeCheck[];
  /**
   * What it builds from. Those of the composition are the paths
   * compose.apps.yaml builds from, and the two have to agree. One outside it
   * has its compose file in the first.
   */
  readonly repositories: readonly [Repository, ...Repository[]];
}

/**
 * A service of compose.apps.yaml, with its staging changes in
 * deploy/compose.staging.yaml. scripts/checkout-apps.sh checks its code out,
 * as it does for a laptop. Its `seed_local` takes the password.
 */
export interface ComposedApp extends Common {
  readonly kind: "composition";
}

/**
 * Run beside the composition from the compose file of its own `federation`
 * branch, with deploy/compose.<name>.yaml on top (ADR-0026). Its `seed_local`
 * sets a password of its own, which the deploy replaces.
 */
export interface OutsideApp extends Common {
  readonly kind: "outside";
  /** Its own compose file, in its checkout. */
  readonly composeFile: string;
  /** A management command run after the migrations, before the seed. */
  readonly afterMigrate?: readonly string[];
  /**
   * The env file variable each variable of every Django service has to hold.
   * Its names are the application's, so they are written down.
   */
  readonly djangoEnvironment: Readonly<Record<string, string>>;
  /** The same, for its other services, by service. */
  readonly environment: Readonly<
    Record<string, Readonly<Record<string, string>>>
  >;
}

export type App = ComposedApp | OutsideApp;

export const apps: readonly App[] = [
  {
    kind: "composition",
    name: "lostatnight",
    repositories: [
      {
        folder: "gdalface",
        remote: "https://github.com/Ibercivis/gdalface.git",
      },
    ],
    django: ["lostatnight", "lostatnight-worker"],
    checks: [
      {
        label: "lostatnight",
        address: "LOSTATNIGHT_BASE_URL",
        path: "/",
        marker: "<title>Lost At Night</title>",
      },
    ],
  },
  {
    kind: "composition",
    name: "geonity",
    repositories: [
      {
        folder: "citsci-api",
        remote: "https://github.com/Ibercivis/citsci-api.git",
      },
      { folder: "geonity", remote: "https://github.com/Ibercivis/Geonity.git" },
    ],
    django: ["geonity-api", "geonity-worker"],
    checks: [
      // The schema carries the title the application set, and generating it
      // imports every serializer. Neither application customised its admin,
      // so their login pages are the same page and could pass for each other.
      {
        label: "geonity-api",
        address: "GEONITY_API_BASE_URL",
        path: "/api/schema/",
        marker: "title: citsci-api",
      },
      // The two front ends are one template, and differ only in the icon.
      {
        label: "geonity-web",
        address: "GEONITY_WEB_BASE_URL",
        path: "/",
        marker: 'href="/favicon.webp"',
      },
      {
        label: "geonity-admin",
        address: "GEONITY_ADMIN_BASE_URL",
        path: "/",
        marker: 'href="/favicon.png"',
      },
    ],
  },
  {
    kind: "composition",
    name: "openred",
    repositories: [
      { folder: "openred", remote: "https://github.com/Ibercivis/OpenRed.git" },
      {
        folder: "openred-react",
        remote: "https://github.com/Ibercivis/openred-react.git",
      },
    ],
    django: ["openred-api", "openred-worker"],
    checks: [
      {
        label: "openred-api",
        address: "OPENRED_API_BASE_URL",
        path: "/api/schema/",
        marker: "title: OpenRed API",
      },
      {
        label: "openred-web",
        address: "OPENRED_WEB_BASE_URL",
        path: "/",
        marker: "<title>Open-red</title>",
      },
    ],
  },
  {
    kind: "outside",
    name: "citscisort",
    repositories: [
      {
        folder: "citscisort",
        remote: "https://github.com/Ibercivis/citscisort.git",
      },
    ],
    composeFile: "docker-compose.local.yml",
    django: ["api", "worker", "scheduler"],
    environment: { db: { POSTGRES_PASSWORD: "CITSCISORT_DB_PASSWORD" } },
    djangoEnvironment: {
      DB_PASSWORD: "CITSCISORT_DB_PASSWORD",
      SECRET_KEY: "CITSCISORT_SECRET_KEY",
      IBERCIVIS_ACCOUNT_ISSUER: "BROKER_ISSUER",
      IBERCIVIS_ACCOUNT_CLIENT_ID: "CITSCISORT_CLIENT_ID",
      IBERCIVIS_ACCOUNT_CLIENT_SECRET: "CITSCISORT_CLIENT_SECRET",
      FRONTEND_URL: "CITSCISORT_WEB_BASE_URL",
    },
    checks: [
      {
        label: "citscisort",
        address: "CITSCISORT_WEB_BASE_URL",
        path: "/",
        marker: "<title>CitSci Sort",
      },
      {
        label: "citscisort-api",
        address: "CITSCISORT_WEB_BASE_URL",
        path: "/api/schema/",
        marker: "title: CitSciSort API",
      },
    ],
  },
  {
    kind: "outside",
    name: "observatorio",
    repositories: [
      {
        folder: "refactored_platform",
        remote: "https://github.com/Ibercivis/refactored_platform.git",
      },
    ],
    composeFile: "docker-compose.local.yml",
    django: ["web", "worker"],
    // The three placeholder images every card without a picture asks for. It
    // skips the ones the media volume has already.
    afterMigrate: ["local_media_placeholders"],
    environment: { db: { POSTGRES_PASSWORD: "OBSERVATORIO_DB_PASSWORD" } },
    djangoEnvironment: {
      DATABASE_PASSWORD: "OBSERVATORIO_DB_PASSWORD",
      SECRET_KEY: "OBSERVATORIO_SECRET_KEY",
      SOCIAL_AUTH_IBERCIVIS_OIDC_ENDPOINT: "BROKER_ISSUER",
      SOCIAL_AUTH_IBERCIVIS_KEY: "OBSERVATORIO_CLIENT_ID",
      SOCIAL_AUTH_IBERCIVIS_SECRET: "OBSERVATORIO_CLIENT_SECRET",
      HOST: "OBSERVATORIO_BASE_URL",
    },
    checks: [
      // The PLATFORM_NAME its compose file sets, which its pages carry here.
      {
        label: "observatorio",
        address: "OBSERVATORIO_BASE_URL",
        path: "/",
        marker:
          '<meta property="og:site_name" content="Observatorio de la Ciencia Ciudadana en España">',
      },
    ],
  },
];

export const outsideApps: readonly OutsideApp[] = apps.filter(
  (app): app is OutsideApp => app.kind === "outside",
);

/** Where the compose file of an application outside the composition is. */
export const folderOf = (app: OutsideApp): string => app.repositories[0].folder;

export const prefix = (app: App): string => app.name.toUpperCase();
export const settingsModule = (app: App): string => `staging_${app.name}`;
export const overlay = (app: OutsideApp): string =>
  `deploy/compose.${app.name}.yaml`;
export const projectName = (app: OutsideApp): string =>
  `citsci-staging-${app.name}`;

/** The Docker network the proxy reaches the applications outside the composition on. */
export const EDGE = "citsci-staging-edge";
