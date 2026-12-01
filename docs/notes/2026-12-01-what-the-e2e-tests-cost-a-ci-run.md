<!-- Research note, not a decision. Measured on two runs of `.github/workflows/e2e-tests.yaml` on
     PR #276, 1 December 2026: GitHub Actions run 46705552426 and run 46707607235, both on
     `ubuntu-latest`, both from a cold runner with no cache of any kind. -->

# What the end-to-end tests cost a CI run

**Verdict.** A hosted `ubuntu-latest` runner holds the whole Brokered Composition with room to
spare. A run takes **6½ to 8 minutes**, and starting the composition is all but 30 seconds of that.
Memory peaks at about **8.5 GB of 16**, and the composition takes about **17 GB of the 87 GB** of
free disk. No larger runner and no cache is needed. The repository is public, so the minutes cost
nothing. What a run on every pull request costs is wall time: it becomes the slowest check on a pull
request, about three times as long as `tests`.

**Read on only if** you are changing when `e2e-tests` runs, adding a cache to it, making it a
required check, or adding a Brokered App to the composition and want to know how close the runner is
to its limits.

## The runner

4 vCPUs, 15,983 MB of memory, and 87 GB free of a 145 GB root filesystem at the start of the job.

## Where the time goes

| Step | Run 1 | Run 2 |
|---|---|---|
| Setup, checkout, pnpm, Node, `pnpm install`, Compose | 0:10 | 0:18 |
| `playwright install --with-deps chromium` | 0:19 | 0:20 |
| `pnpm apps:up`: clone the five application repositories | 0:04 | 0:06 |
| `pnpm apps:up`: build every image | 2:41 | 3:08 |
| `pnpm apps:up`: containers up until healthy | 1:31 | 1:47 |
| `pnpm apps:up`: migrate and seed the three Django applications | 0:36 | 0:48 |
| `pnpm apps:up`: read every address back through the proxy | 0:34 | 1:08 |
| `pnpm test:e2e` (6 files, 14 cases, none skipped) | 0:29 | 0:31 |
| **Job** | **6:26** | **8:10** |

Building the images is the largest part, and none of it is cached across runs. The longest single
step is the OpenRed database image, which compiles the H3 extension: 96 and 113 seconds. OpenRed's
`pip install` is next, at 59 and 70. Neither run needed `apps:up`'s second attempt.

"Until healthy" is mostly the Broker: the proxy starts only once it is healthy, and it came last but
for the proxy and OpenRed's front end.

Reading the addresses back is slow mostly because of OpenRed's API: its line came 21 seconds after
the one before it in run 1, and 43 in run 2. `curl` is limited to 15 there, so something other than
that request is in the gap. Not investigated.

## Memory and disk

Sampled every ten seconds. Memory peaked just before the tests, as the addresses were read
back: 8,602 MB in run 1 and 8,459 MB in run 2. Two containers hold half of it: OpenRed's front end (2.7 GB, a `react-scripts` dev server) and
Keycloak (1.9 GB). Every other container is under 450 MB.

Disk use went from 58 GB to 75 GB in both runs: images, build cache and the front ends'
`node_modules`.

## What a CI run does not exercise

Every run starts from an empty composition. ADR-0020 makes the tests hold on a used composition as
well, and some regressions show only on a second arrival. On CI those regressions are never
reached. A laptop that keeps its composition still reaches them.

## What would change the verdict

- **A Brokered App that pushes memory past about 12 GB.** That leaves too little margin on this
  runner; a larger runner or dropping a dev server for a built front end would be the options.
- **Pull requests waiting on this check.** If the eight minutes start to hold up merges, caching
  the image builds is the first thing to try, because it is half the run.
