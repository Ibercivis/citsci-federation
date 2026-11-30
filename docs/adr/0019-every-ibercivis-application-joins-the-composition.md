# Every Ibercivis application joins the composition

Every Brokered App of the foundation's own is containerised in the Brokered Composition as it is
integrated. There is nothing to decide per application: the integration that adds a client to
`broker/realm/base.json` adds a stack to `compose.apps.yaml`, a block to the proxy's Caddyfile, a
local environment and a seed, and `pnpm apps:up` brings it up with the others. ADR-0009 is read as
it is written — "every Brokered App that has been integrated" — and this record is here because a
branch read it otherwise.

**Delegating sign-in and ceding data are separate steps.** An application may route authentication
through the Broker and hand nothing to the catalogue that is coming; that is where every integration
starts, and it has no bearing on this. The composition declares what *runs*, not what is published.

**An application that is not ours is left undecided.** Everything above says "the foundation's own",
because what makes the default cheap is that we can cut a branch in the repository, build the image
and invent the data. None of that is given for an application somebody else runs. The first such
candidate settles it, and this record is where the answer goes.

## What this refuses

The version of this record proposed on `issue #242`'s branch, which exempted CitSciSort from the
composition and moved the whole of its coverage into its own repository. Four reasons:

- **A realm with four clients and three stacks.** The asymmetry is in the two files anybody reads
  first, and every reader pays for it. One client per stack is cheap to keep and worth keeping: a
  client with no service in `compose.apps.yaml` is then a mistake rather than a case.
- **Nobody but the author can start it.** The composition is how somebody who did not write the
  integration watches it work. An application outside it is a page of instructions and a second
  stack to bring up by hand, which is the thing ADR-0009 exists to remove.
- **The arrow lands nowhere.** A change here — the client, the Keycloak version, a realm policy —
  can turn no test red in that repository. ADR-0010's earliest-signal-of-drift would not exist for
  that application.
- **The saving was smaller than it looked.** The Dockerfile, the dataset and the seed get written
  anyway: every Brokered App gets a local environment as it is integrated, and CitSciSort's was
  already built. What the composition adds on top is a stack, a proxy block and a build to keep
  green.

What that version got right is kept. **A suite in the application's own repository stays a practice
and not a requirement**: ADR-0010 is unqualified, CitSciSort keeps the suite and the workflow its
integration wrote on `federation`, and an application that wants one is welcome to it.

## Considered Options

- **Decide per application.** Rejected: the question comes back with every integration and the
  answer is the same for every application of ours. A default is free to overturn — by writing a
  record, which is what this one is.
- **Exempt an application when the evidence it adds is small**, which is what the replaced version
  did: three applications already show one Person crossing several without a second sign-in, so a
  fourth demonstrates nothing new. Rejected on the four reasons above. The claim about evidence is
  true and is not the only thing the composition is for.
- **Every integrated application, ours or not.** Not rejected — undecided, and postponed until
  something arrives to decide it on. An application we do not run may carry a licence we cannot
  redistribute, a datastore no laptop can hold, or no branch for us to put a recipe on.

## Consequences

**`pnpm apps:up` is every integrated application again**, and `scripts/apps-up.sh` reads every
address back. The one list in `docs/local-development.md` is the composition's list.

**The promise made to the application repositories is ADR-0009's, unchanged**: the authentication
hook, the registration link, and a container recipe on the `federation` branch — plus the local
environment and the seed that CLAUDE.md already asks for. A CI workflow is welcome and not owed.

**What each integration costs is known in advance**: a Dockerfile on that branch, a seeded dataset,
a proxy block, a stack here, an address in `.env` and a build that has to stay green. This is the
price of a demonstration somebody else can start, and it is accepted rather than weighed again.

**The registration closure is still checked by hand.** ADR-0010 expected a browser to assert it;
nothing in `tests/` does yet, and joining the composition does not change that today. Each
integration still records who checks it by name (ADR-0007). What membership changes is that anybody
can look.

**`issue #243` is unblocked.** The Observatorio is ours, so it joins the composition on the same
terms. What is unlike the first four stays its own: a `federation` branch cut from the branch it
runs rather than from `main`, and another library at seam 1.

**What would reopen this**: an application of ours whose container nobody can build — a datastore
no laptop runs, data that cannot be invented — or the composition growing past the point where one
command and one wait brings it up.
