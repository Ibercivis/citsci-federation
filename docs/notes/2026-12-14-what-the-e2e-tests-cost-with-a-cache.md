<!-- Research note, not a decision. Measured on PR #512 (issue #499), 14 December 2026, on
     `ubuntu-latest`: GitHub Actions run 49230019168, attempt 1 (an empty cache) and attempt 2 (a
     re-run of `e2e-tests` reading attempt 1's). A pull request's first run reading `main`'s cache:
     run 49247731567, attempt 1, on PR #513, cut from PR #512's merge; `main`'s cache was first
     written by `e2e-images.yaml` run 49236988523. A moved `federation` branch: run 49248895671,
     PR #513's second. The baseline is the last ten green `e2e-tests` runs on other pull requests,
     12 to 14 December, all after OpenRed left the composition (PR #492): 49229162744, 49226946699,
     49226692516, 49200811523, 49200783043, 49095904218, 49092284718, 49084677434, 49081914820 and
     48958189503. Revises the timings of `2026-12-01-what-the-e2e-tests-cost-a-ci-run.md`; its
     memory and disk figures still stand. -->

# What the end-to-end tests cost with a cache

**Verdict.** With the image builds in GitHub's cache and Chromium installed without `--with-deps`,
`e2e-tests` takes **about 3 minutes** when the cache is warm, against **4¼ to 5½** without it. The
build of the images drops from 1:41 to 0:46. Containers, seeds and the address check are what is
left, and a cache cannot shorten them. Chromium takes 6 seconds and touches no Ubuntu mirror, so the
3 to 4 minute stalls the earlier note measured are gone. The runner's default builder exports the
`gha` cache with no builder of its own, because the runner's Docker keeps images in containerd.
A pull request's first run reads `main`'s cache, matches the warm run, and writes 31 KB of its own.

**Read on only if** you are changing what `e2e-tests` builds or caches, a pull request's first run
is slower than this, or the repository's cache is near its limit.

## Where the time goes

| Step | 10 recent PRs, no cache | Run 1, empty cache | Run 2, warm cache | PR #513, `main`'s cache |
|---|---|---|---|---|
| `playwright install chromium` | 0:18 – 0:29, `--with-deps` | 0:07 | 0:06 | 0:07 |
| `pnpm apps:up`: pull and build the images | not split out | 1:41 | 0:46 | 0:30 |
| `pnpm apps:up`, whole | 2:59 – 3:52 | 3:12 | 2:22 | 2:15 |
| **Job** | **4:19 – 5:33** | **4:06** | **3:10** | **3:27** |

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
from its `COPY` onward and is built fresh. In run 49248895671, geonity's `federation` was at
`b5e38b0` against `main`'s cached `3abaad6`: `apt` and `pip` came back `CACHED`, and `COPY . /app`
ran. LostAtNight copies no code: `compose.apps.yaml` mounts the checkout.

A hit hides drift in what the cached layers install without a pin: `apt` packages, and `pip`
resolving a range. They stay as cached until something above them changes. A base tag republished
upstream misses from its `FROM` onward. That costs time, never a wrong answer.

## Size

One set of the six images is **57 entries, 717 MB**. The repository held 3.4 GB of caches that day,
`main`'s 1.1 GB among them, against GitHub's default limit of 10 GB. GitHub evicts the least
recently used entry first, so `broker-extensions`' Maven layers, which every run reads, are the last
to go. An entry nobody reads for seven days is evicted regardless.

## A pull request's first run

PR #513's first run hit every dependency layer `main`'s cache holds: the `apt`, `pip`, `pnpm` and
realm layers, 18 in all. It rebuilt the top layer of each image instead: the code `COPY`s and
Keycloak's `kc.sh build`. Run 2 had restored those four from its own scope, which attempt 1 wrote
from the same commit. Rebuilding them took 2 to 10 seconds; restoring them had taken 11 to 17. Why
they miss `main`'s keys is unknown, and costs nothing while rebuilding stays the faster path.

The job took 17 seconds more than run 2, all of it before Chromium: the actions' setup took 0:30
against 0:09. Run 2 was a re-run, and a first attempt fetches its actions cold. The composition
itself came up 7 seconds faster.

The run wrote **7 entries, 31 KB** into `refs/pull/513/merge`: BuildKit's indexes for the four
image scopes and `broker-extensions`, and no layer. BuildKit uploads no blob the cache already
holds, so the layers it rebuilt came out byte-identical to `main`'s. A pull request costs the cache
almost nothing until its dependencies change.

## What would change the verdict

- **A pull request's first run near 4 minutes.** Then it is not reading `main`'s cache: compare its
  cache keys with `e2e-images`', and check whether the entries were evicted.
- **The repository's cache near 10 GB.** Then pull requests are writing whole image sets, and their
  `cache_to` should go, leaving `main` the only writer.
- **The runner image dropping a library Chromium links against.** Chromium fails at launch with
  Playwright's list of what is missing, and `--with-deps` comes back.
