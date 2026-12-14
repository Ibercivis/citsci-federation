<!-- Research note, not a decision. Measured on PR #512 (issue #499), 14 December 2026, on
     `ubuntu-latest`: GitHub Actions run 49230019168, attempt 1 (an empty cache) and attempt 2 (a
     re-run of `e2e-tests` reading attempt 1's). The baseline is the last ten green `e2e-tests` runs
     on other pull requests, 12 to 14 December, all after OpenRed left the composition (PR #492):
     49229162744, 49226946699, 49226692516, 49200811523, 49200783043, 49095904218, 49092284718,
     49084677434, 49081914820 and 48958189503. Revises the timings of
     `2026-12-01-what-the-e2e-tests-cost-a-ci-run.md`; its memory and disk figures still stand. -->

# What the end-to-end tests cost with a cache

**Verdict.** With the image builds in GitHub's cache and Chromium installed without `--with-deps`,
`e2e-tests` takes **about 3 minutes** when the cache is warm, against **4¼ to 5½** without it. The
build of the images drops from 1:41 to 0:46. Containers, seeds and the address check are what is
left, and a cache cannot shorten them. Chromium takes 6 seconds and touches no Ubuntu mirror, so the
3 to 4 minute stalls the earlier note measured are gone. The runner's default builder exports the
`gha` cache with no builder of its own, because the runner's Docker keeps images in containerd.

**Read on only if** you are changing what `e2e-tests` builds or caches, a pull request's first run
is slower than this, or the repository's cache is near its limit.

## Where the time goes

| Step | 10 recent PRs, no cache | Run 1, empty cache | Run 2, warm cache |
|---|---|---|---|
| `playwright install chromium` | 0:18 – 0:29, `--with-deps` | 0:07 | 0:06 |
| `pnpm apps:up`: pull and build the images | not split out | 1:41 | 0:46 |
| `pnpm apps:up`, whole | 2:59 – 3:52 | 3:12 | 2:22 |
| **Job** | **4:19 – 5:33** | **4:06** | **3:10** |

Run 1 builds everything and also exports it, which overlaps the build. It still lands inside the
old range.

The Ubuntu mirror did not stall in any of the ten baseline runs: the Chromium step's typical saving
is 15 seconds. What it removes is the tail. In two of six runs on 1 and 2 December, the step took
3:01 and 4:42.

## What a hit covers

Every image installs its dependencies before it copies the code, so a hit stops at the code.
geonity-api is one example:

| Layer | Run 1 | Run 2 |
|---|---|---|
| `RUN apt-get install …` | 21.8 s | `CACHED` |
| `RUN pip install -r requirements.txt` | 18.8 s | `CACHED` |
| `COPY . /app` | ran | 11.3 s |

Run 2 restored 22 layers across the six images. A `federation` branch that moved changes the key
from its `COPY` onward and is built fresh. LostAtNight copies no code: `compose.apps.yaml` mounts
the checkout.

A hit hides drift in what the cached layers install without a pin: `apt` packages, and `pip`
resolving a range. They stay as cached until something above them changes. A base tag republished
upstream misses from its `FROM` onward. That costs time, never a wrong answer.

## Size

One set of the six images is **57 entries, 717 MB**. The repository held 3.4 GB of caches that day,
`main`'s 1.1 GB among them, against GitHub's default limit of 10 GB. GitHub evicts the least
recently used entry first, so `broker-extensions`' Maven layers, which every run reads, are the last
to go. An entry nobody reads for seven days is evicted regardless.

## Not measured

- **A pull request's first run, reading `main`'s cache.** `e2e-images.yaml` first wrote that cache
  on 14 December, in run 49236988523: 716 MB across `e2e-geonity-api`, `e2e-keycloak`,
  `e2e-lostatnight` and `e2e-mock-identity-source`. The first run should match run 2, because both
  jobs build the same targets from the same files in the same mode.
- **What such a run writes into its own scope.** Unknown whether BuildKit uploads again the blobs
  `main` already holds. If it does, every pull request adds about 700 MB until eviction.

## What would change the verdict

- **A pull request's first run near 4 minutes.** Then it is not reading `main`'s cache: compare its
  cache keys with `e2e-images`', and check whether the entries were evicted.
- **The repository's cache near 10 GB.** Then pull requests are writing whole image sets, and their
  `cache_to` should go, leaving `main` the only writer.
- **The runner image dropping a library Chromium links against.** Chromium fails at launch with
  Playwright's list of what is missing, and `--with-deps` comes back.
