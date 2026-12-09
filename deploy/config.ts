// What `docker compose config --format json` prints, as far as the deploy
// reads it, and the check that what it printed has that shape. The type alone
// would only be a promise: a field Compose rendered another way would read as
// missing, and a rule that finds nothing to refuse passes.
//
// A problem names where it is, and never shows a value.

export interface Volume {
  readonly type?: string;
  readonly source?: string;
  readonly target?: string;
}

export interface Service {
  readonly ports?: ReadonlyArray<{
    readonly host_ip?: string;
    readonly published?: string;
    readonly target?: number;
  }>;
  readonly environment?: Readonly<Record<string, string | null>>;
  readonly healthcheck?: Readonly<Record<string, unknown>> & {
    readonly test?: readonly string[];
  };
  readonly volumes?: readonly Volume[];
  readonly extra_hosts?: unknown;
  readonly networks?: Readonly<
    Record<string, { readonly aliases?: readonly string[] } | null>
  >;
  readonly restart?: string;
  readonly mem_limit?: string | number;
  /** Null where the image's own command runs. */
  readonly command?: readonly string[] | null;
}

export interface Config {
  readonly name: string;
  readonly services: Readonly<Record<string, Service>>;
  readonly networks?: Readonly<
    Record<string, { readonly name?: string; readonly external?: boolean }>
  >;
}

type Say = (text: string) => void;
type Check = (value: unknown, path: string, say: Say) => void;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const typed =
  (type: "string" | "number" | "boolean"): Check =>
  (value, path, say) => {
    if (typeof value !== type) say(`${path} is not a ${type}`);
  };
const string = typed("string");
const number = typed("number");
const boolean = typed("boolean");

const stringOrNumber: Check = (value, path, say) => {
  if (typeof value !== "string" && typeof value !== "number") {
    say(`${path} is neither a string nor a number`);
  }
};

const nullable =
  (check: Check): Check =>
  (value, path, say) => {
    if (value !== null) check(value, path, say);
  };

const list =
  (item: Check): Check =>
  (value, path, say) => {
    if (!Array.isArray(value)) return say(`${path} is not a list`);
    value.forEach((each, index) => item(each, `${path}[${index}]`, say));
  };

const record =
  (item: Check): Check =>
  (value, path, say) => {
    if (!isObject(value)) return say(`${path} is not an object`);
    for (const [key, each] of Object.entries(value)) {
      item(each, `${path}.${key}`, say);
    }
  };

/** The fields read, each checked when present. Others are let through. */
const fields =
  (shape: Record<string, Check>, required: readonly string[] = []): Check =>
  (value, path, say) => {
    if (!isObject(value)) return say(`${path} is not an object`);
    for (const [key, check] of Object.entries(shape)) {
      const field = value[key];
      if (field !== undefined) check(field, `${path}.${key}`, say);
      else if (required.includes(key)) say(`${path}.${key} is missing`);
    }
  };

const service = fields({
  ports: list(fields({ host_ip: string, published: string, target: number })),
  environment: record(nullable(string)),
  healthcheck: fields({ test: list(string) }),
  volumes: list(fields({ type: string, source: string, target: string })),
  networks: record(nullable(fields({ aliases: list(string) }))),
  restart: string,
  mem_limit: stringOrNumber,
  command: nullable(list(string)),
});

const config = fields(
  {
    name: string,
    services: record(service),
    networks: record(fields({ name: string, external: boolean })),
  },
  ["name", "services"],
);

/** Whether a rendered configuration has the shape the deploy reads. */
export function isConfig(value: unknown, say: Say): value is Config {
  let fits = true;
  config(value, "the configuration", (text) => {
    fits = false;
    say(text);
  });
  return fits;
}
