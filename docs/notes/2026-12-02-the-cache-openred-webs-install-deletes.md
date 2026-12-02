<!-- Research note, not a decision. Measured on this machine on 2 December 2026, against the
     running `citsci-apps` composition: node v24.22.3, npm 11.19.1, react-scripts 5.0.1,
     docker 29.8.2, compose 5.5.0. -->

# The cache `openred-web`'s install deletes, and the health check that cannot see the wreckage

**Verdict.** `issue #267`'s failure is real and reproduces on demand: `npm ci` aborts with
`ENOTEMPTY` on `node_modules/.cache/babel-loader` when a `react-scripts` dev server is writing
there, and it leaves a tree with a third of its entries. Two of that issue's claims do not hold.
The container-start path does not race — the old dev server is dead before the new container's
install begins, and the install deletes all 546 MB without complaint. And the stamp never survives
the failure, so the guard does not pass in silence: the next start reinstalls. What *is* silent is
the health check, which reports `healthy` while webpack reports `Failed to compile`.

**Read on only if** you are changing `openred-web`'s install guard or its health check, you are
about to move a `create-react-app` cache out of `node_modules`, or you are measuring this race
again — the last two sections name the traps that make a clean result meaningless.

## The mechanism

`node_modules/.cache` holds 546 MB of dev-server state inside the directory `npm ci` deletes
before it installs:

| path | size | writer |
| --- | --- | --- |
| `.cache/default-development/` | 443 MB | webpack 5 filesystem cache |
| `.cache/babel-loader/` | 103 MB | babel-loader, `cacheDirectory: true` |
| `.cache/tsconfig.tsbuildinfo`, `.cache/.eslintcache` | 425 KB | tsc, eslint |

With a compile active, `npm ci` run inside the container fails:

```
npm error code ENOTEMPTY
npm error syscall rmdir
npm error path /app/node_modules/.cache/babel-loader
npm error ENOTEMPTY: directory not empty, rmdir '/app/node_modules/.cache/babel-loader'
```

Four attempts, each against a healthy tree with the dev server recompiling: three failed (exit
217), one installed cleanly. The failure leaves 310–332 of the 1067 healthy top-level entries, with
`react`, `react-dom` and `oauth4webapi` gone.

## What does not happen

**The container-start install does not race the dev server.** On a restart the old process dies
first, by 280 ms:

| time (UTC) | event |
| --- | --- |
| 06:28:49.93 | old process exits — `npm error signal SIGTERM` |
| 06:28:50.21 | new container starts |
| 06:29:11 | `added 1841 packages in 21s` |

The delete is real rather than skipped: packages land at 06:28:58 and every file under `.cache`
carries an mtime from 06:29:12 or later, when the dev server starts rebuilding it. So this bites
whoever runs the install by hand inside a running container — the move somebody makes while
debugging — and not `pnpm apps:up`.

**The stamp does not survive.** In all four observed failures `node_modules/.installed` was gone.
npm removes the whole tree in parallel, and it reached that file before the `rmdir` that aborts the
run, every time:

```
sample 1: npm_ci_exit=0    stamp=GONE  node_modules_entries=1067   (race did not land)
sample 2: npm_ci_exit=217  stamp=GONE  node_modules_entries=310
sample 3: npm_ci_exit=217  stamp=GONE  node_modules_entries=332
```

Recovery was confirmed twice: restart, `added 1841 packages`, whole tree, stamp matching the lock.
Four failures is not a proof that the stamp can never survive — the order is a race, and whoever
filed the issue reports having seen one match a lock whose package was absent. It is enough to say
the silent pass is not the common case, and that the loud, self-healing one is.

## What is actually silent

With the tree mutilated and the dev server answering:

```
openred-web: status=running health=healthy
openred.localhost -> HTTP 200
```

while the log says `Failed to compile. Module not found: Error: Can't resolve ...`. The health
check connects to port 3010, and a `react-scripts` dev server binds that port whether or not the
bundle compiles. This is independent of the install guard and survives any fix to it; `issue #284`
carries it.

## The fix space, corrected

Moving the cache out of `node_modules` cannot be done from the composition:

- **`BABEL_CACHE_PATH` is read by nothing here.** Not by `babel-loader`, not by `react-scripts`,
  not by `find-cache-dir`. What `find-cache-dir` honours is `CACHE_DIR`, which would relocate
  babel-loader's 103 MB.
- **webpack's own 443 MB cannot move.** create-react-app 5.0.1 sets `cacheDirectory` to
  `resolveApp('node_modules/.cache')` in its webpack config, with no environment override. Changing
  it means ejecting or rewriting that config, which lives in the application's repository.
- **A named volume at `/app/node_modules/.cache` makes it worse.** It turns that path into a mount
  point npm cannot remove, which should make the delete fail every time instead of occasionally.

So relocation reaches 103 MB of the 546. That is not the small half: **every abort whose path was
captured named `node_modules/.cache/babel-loader`**, never webpack's directory. babel-loader writes
many small files continuously while a compile runs; webpack's pack cache writes in bursts when one
finishes.

`CACHE_DIR` was measured, and it does relocate: with `CACHE_DIR=/cache` and that directory present,
babel-loader wrote 108 MB there and `node_modules/.cache` held none of its files. **The directory
has to exist** — `find-cache-dir` returns the path without creating it, and babel-loader then caches
nothing at all, silently: `/cache` absent, `/tmp` empty, no fresh file under
`node_modules/.cache/babel-loader`, compile still green and colder.

**So relocation is a mitigation, not a fix.** webpack's cache aborts the delete on its own.
Measured in a container of its own — same image, same application, its own `node_modules` volume,
nothing else in it — with both caches live at 103 MB relocated and 443 MB in `node_modules`, and a
loop keeping compiles running throughout each install:

```
sample 1: exit=0    entries=1067  abort_path=NONE
sample 2: exit=0    entries=1067  abort_path=NONE
sample 3: exit=217  entries=337   abort_path=/app/node_modules/.cache
sample 4: exit=0    entries=1067  abort_path=NONE
sample 5: exit=0    entries=1067  abort_path=NONE
```

```
npm error ENOTEMPTY: directory not empty, rmdir '/app/node_modules/.cache'
```

One in five rather than three in four, and the remaining cause is the one this repository cannot
move. The isolated container is why this reading is trustworthy: three attempts inside the
composition were destroyed by something recreating `openred-web` every few minutes and dropping
`CACHE_DIR` without a word, which produced one run that looked like evidence against relocation and
was not. Measure this outside the composition, or inside it only with the guards the next
section names.

## Why the residual rate moves, and what it costs to measure

A second run agrees, taken against `openred-web` in the composition rather than a container of its
own — readable despite the warning above because every attempt carried the guards it asks for:
**3 of 3** attempts abort with babel-loader in the tree, every path `…/.cache/babel-loader`, and
**2 in 13** with `CACHE_DIR=/cache`, every path `/app/node_modules/.cache`. Each attempt asserted
`CACHE_DIR` and refused a tree that was not a healthy 1067 entries, which is what makes it worth
reading beside the isolated one.

**The window is only the first instant of the delete**, which is what makes the remaining writer
bursty rather than certain. Sampling webpack's pack directory twice a second through an install
shows it emptied, then absent for ~34 s spanning the whole install, then written again only
afterwards: once npm has gutted `node_modules` the compile resolves nothing, so webpack has
nothing to flush. A bursty writer has to collide with that first moment or it never collides at
all. babel-loader, writing a small file per module continuously, meets it nearly every time.

So the rate depends entirely on where the install lands relative to a flush, and a protocol can
pick its own answer without meaning to. **A run of 5 with no abort and a run of 5 with one abort
are the same system**: the first started each install after webpack had flushed and was being kept
busy, the second while its first pack store was still settling.

The relocation itself is real, in the same runs: `/cache/babel-loader` holds 103 MB in ~14,250
files and `node_modules/.cache` holds no babel-loader directory, so this is relocation and not
caching switched off. A cold start from empty volumes reaches the same state. The composition does
not carry it: the comment on `openred-web` says why not.

Two things that are **not** the cause, each measured: a stale pre-relocation `babel-loader` tree
planted back inside `node_modules/.cache` (14,252 files, 558 MB total) aborted nothing in 2 of 2,
and the start-up install recovers a mutilated tree every time — `added 1841 packages` on each
restart through all of this.

Three of the four caches cannot be moved from outside, confirmed in the checkout's own
`react-scripts/config`: `appWebpackCache: resolveApp('node_modules/.cache')`,
`appTsBuildInfoFile` under it, and ESLint's `cacheLocation` resolved against `appNodeModules`.
Only babel-loader's `cacheDirectory: true` goes through `find-cache-dir`.

**Two more traps for whoever measures this again**, beside the recreation above. A continuous
`touch` loop keeps webpack from ever going idle, and it flushes its pack only when idle — so a loop
meant to provoke the race suppresses the writer under test. And `docker compose logs --since` reads
a naive timestamp as **local** time, so a UTC string on a machine at UTC+1 filters out an hour of
log and a readiness check waits for a compile that already happened; count the compile lines
instead.
