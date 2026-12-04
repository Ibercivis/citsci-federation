<!-- Research note, not a decision. Measured on 3 and 4 December 2026: the staging host's container
     logs for the deploy of PR #345, and the local image citsci-apps-keycloak built on 2 December. -->

# Keycloak builds again on every new container

**Verdict.** `broker/Dockerfile` runs `kc.sh build`, but `kc.sh start` without `--optimized` built
again on every new container. The build records each provider jar's modification time in
milliseconds (`1796046162435`). The jar in the image has whole seconds (`1796046162.000`). Keycloak
sees a changed provider and builds. Locally that took about 2 seconds. On the staging host it took
about 2 minutes 45 seconds of a start of about 3 minutes, with the realm already in the database. The
realm import took 1 second. `start --optimized` skips the comparison.

**Read on only if** Keycloak is slow to start, a staging deploy fails on Keycloak's health check, or
you are about to change the start command or a build-time option.

## What was measured

On the staging host, a Keycloak container started at 16:42:07. Its log:

| Time | Line |
| --- | --- |
| 16:42:17 to 16:42:19 | warnings from `build-N` threads: the build |
| 16:45:05 | next line |
| 16:45:11 | `started in 9.848s` |
| 16:45:16 | `Realm 'citsci' already exists. Import skipped`, `Import finished successfully` |

The failed reset's own container had been replaced by then, so its log is gone. That start also
created Keycloak's tables in an empty database. It ran past the health check's limit of about
5 minutes 20 seconds (`start_period: 20s`, 60 retries every 5 seconds).

Locally, `kc.sh show-config` on the image lists the two `last-modified` values as `Persisted`, and
`stat` on the jars gives the same seconds with zero milliseconds. A throwaway container with the
current command printed `Updating the configuration and installing your custom providers`. With
`--optimized` it did not.

## What it does not show

Why the host is that much slower. Its disk was slow in the same deploy: Geonity's database took
about 10 seconds for one checkpoint at shutdown. Many containers also start at once during a reset.
