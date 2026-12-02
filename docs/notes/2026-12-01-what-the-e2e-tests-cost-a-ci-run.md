<!-- Research note, not a decision. Measured on six runs of `.github/workflows/e2e-tests.yaml` on
     PR #276, 1 and 2 December 2026, all on `ubuntu-latest`, all from a cold runner with no cache of
     any kind. GitHub Actions runs, in order: 46705552426, 46707607235, 46709893530, 46712768057,
     46735958540 and 46851096956. Memory and disk were sampled on the first two. The sixth is the
     first since the Broker moved to HTTPS (PR #272). -->

# What the end-to-end tests cost a CI run

**Verdict.** A hosted `ubuntu-latest` runner holds the whole Brokered Composition with room to
spare. A run takes **6 to 11 minutes**. Starting the composition takes 4¾ to 7 of those, the tests 30
seconds, and the rest is installing Chromium's system libraries from Ubuntu's mirror, which varies.
Memory peaks at about **8.5 GB of 16**, and the composition takes about **17 GB of the 87 GB** of
free disk. No larger runner and no cache is needed. The repository is public, so the minutes cost
nothing. What a run on every pull request costs is wall time: it becomes the slowest check on a pull
request, two to four times as long as `tests`.

**Read on only if** you are changing when `e2e-tests` runs, adding a cache to it, making it a
required check, or adding a Brokered App to the composition and want to know how close the runner is
to its limits.

## The runner

4 vCPUs, 15,983 MB of memory, and 87 GB free of a 145 GB root filesystem at the start of the job.

## Where the time goes

| Step | Run 1 | Run 2 | Run 3 | Run 6, HTTPS |
|---|---|---|---|---|
| Setup, checkout, pnpm, Node, `pnpm install`, Compose | 0:10 | 0:18 | 0:11 | 0:35 |
| `playwright install --with-deps chromium` | 0:19 | 0:20 | 4:42 | 3:01 |
| `pnpm apps:up`: clone the five application repositories | 0:04 | 0:06 | 0:05 | 0:05 |
| `pnpm apps:up`: build every image | 2:41 | 3:08 | 2:25 | 2:10 |
| `pnpm apps:up`: containers up until healthy | 1:31 | 1:47 | 1:24 | 1:30 |
| `pnpm apps:up`: migrate and seed the three Django applications | 0:36 | 0:48 | 0:35 | 0:34 |
| `pnpm apps:up`: read every address back through the proxy | 0:34 | 1:08 | 0:52 | 0:53 |
| `pnpm test:e2e` (6 files, 14 cases, none skipped) | 0:29 | 0:31 | 0:27 | 0:29 |
| **Job** | **6:26** | **8:10** | **10:47** | **9:23** |

Runs 4 and 5 took 7:35 and 5:59, with the Chromium step at 25 and 40 seconds.

The Chromium step is 20 to 40 seconds when Ubuntu's mirror is fast, and was slow in two runs of six.
In run 3 the mirror served packages at 64 kB/s and `apt` gave up on several and fetched them again;
in run 6 it served them at 153 kB/s. HTTPS made no visible difference to any step.

Building the images is the largest part, and none of it is cached across runs. The longest single
step is the OpenRed database image, which compiles the H3 extension: 83 to 113 seconds. OpenRed's
`pip install` is next, at 51 to 70. No run needed `apps:up`'s second attempt.

"Until healthy" is mostly the Broker: the proxy starts only once it is healthy, and it came last but
for the proxy and OpenRed's front end. In run 6 that front end came 36 seconds after it.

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
- **Pull requests waiting on this check.** If the run starts to hold up merges, caching the image
  builds is the first thing to try, because it is the largest steady part of the run.
- **The mirror stalling often.** Then the system libraries are worth taking off `apt` on every run:
  Playwright's own container image already carries them.
