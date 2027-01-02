import { PROXY_CA } from "./proxy-ca.ts";

// Node reads this variable once, as a process starts. A setup file is too late:
// it runs inside a worker. Threads share this process, which started without it.
process.env.NODE_EXTRA_CA_CERTS ??= PROXY_CA;

export const WORKERS_THAT_TRUST_THE_PROXY = "forks";
