/**
 * The root certificate of the proxy's local certificate authority, which
 * signs the certificate the Broker is served over HTTPS with.
 *
 * Caddy makes it the first time the proxy starts, in `proxy/data/`, and keeps
 * it there across restarts; the `proxy-ca` service copies it to where anyone
 * can read it (compose.yaml). Each machine has its own: nothing
 * here is shared, and a run on a machine that has never started the proxy
 * finds no file and fails to verify the Broker, which is the right failure.
 *
 * Trusted by adding it, never by turning verification off: a case that
 * passed against a Broker whose certificate nobody checked would prove
 * nothing a Brokered App could rely on.
 */

import { join } from "node:path";

export const PROXY_CA = join(
  import.meta.dirname,
  "..",
  "proxy/data/ca/root.crt",
);
