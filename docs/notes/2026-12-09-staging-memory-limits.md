<!-- Research note, not a decision. Measured on 9 December 2026 with one `docker stats --no-stream`
     on the staging host, the composition idle, as deploy.sh had deployed it from main. -->

# Memory limits for every service on staging

**Verdict.** Every service on staging gets a memory limit, and `deploy/rules.ts` refuses one
without. Each limit is at least four times what its service uses idle. They cap a runaway
service. They are no budget: their sum is larger than the host's memory, and need not be smaller.
OpenRed's front end is the exception. It runs at 83% of its 3 GiB cap while idle, so a compile
spike can kill it.

**Read on only if** a service on staging is killed for memory, a limit is being chosen for a new
service, or the host's memory is being planned.

## What each service used, idle

| Services | Used | Limit |
| --- | --- | --- |
| PostgreSQL, each of six | 33 to 50 MiB | 1 GiB |
| Redis, each of five | 4 to 7 MiB | 256 MiB |
| Mailpit, each of three | 8 to 11 MiB | 256 MiB |
| The proxy | 15 MiB | 256 MiB |
| Django services and workers, each of the ten running | 64 to 230 MiB | 1 GiB |
| CitSciSort's front end, built into its image | 12 MiB | 512 MiB |
| Geonity's two front ends, compiling from the checkout | 216 and 461 MiB | 1.5 GiB |
| Keycloak | 970 MiB | 2 GiB |
| OpenRed's front end, compiling from the checkout | 2.49 GiB | 3 GiB |

A migration, a seed or a request takes more than idle, and the sample is one. The limits leave
that room. None was measured under load.
