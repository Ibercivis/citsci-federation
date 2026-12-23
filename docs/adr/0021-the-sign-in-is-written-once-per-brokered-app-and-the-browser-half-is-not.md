# The sign-in is written once per Brokered App, and the browser half is not

A shared library for the Brokered App sign-in is rejected for the server half and already settled
for the browser half. The question arrived on CitSciSort's integration
([`Ibercivis/citscisort#1`](https://github.com/Ibercivis/citscisort/pull/1#discussion_r4757219499)):
if every application writes the same thing, make it a library. It will arrive again on the fifth,
which is why the answer is written here rather than in that thread.

**The server half repeats in name and not in body.** The three applications whose API redeems the
code declare the same four classes — `IbercivisAccountAdapter`, `VerifierForwardingClient`,
`IbercivisAccountLoginSerializer`, `IbercivisAccountLoginView` — over three generations of one
dependency's API:

| Application | Repository | `django-allauth` | Who verifies the ID token | Our module |
| --- | --- | --- | --- | --- |
| Geonity | `citsci-api` | 65.15.0 | the library, on its own | 112 lines |
| OpenRed | `OpenRed` | 65.0.2 | our call to allauth's `verify_and_decode` | 174 lines |
| CitSciSort | `citscisort` | 0.57.0 | `verify_id_token`, hand-written on PyJWT | 295 lines |

The pin decides how much code the integration writes, and the pin is not ours to raise
(`docs/agents/external-repos.md`, "Pins"). A library written now spans all three answers, and the
application furthest behind is the one that would need most from it — so the library is largest and least shared exactly where it would
help. On 65.15.0 the integration is thin enough that a library saves little, which is the argument
for waiting rather than for hurrying.

**LostAtNight is outside that table.** It is server-rendered and confidential, so it takes the
identity from `userinfo` over the back channel and reads no ID token (ADR-0016); its two adapters,
42 lines, are about closing its own registration rather than about the protocol.

**The Observatorio is outside it too, and for the reason that settles this.** It is
server-rendered and signs in through `python-social-auth` rather than `django-allauth`
(`issue #326`), so it shares not one line with the three above: a different library, a different
pipeline, a different place the ID token is verified. Its module is 140 lines, and the part of it
that is protocol code is a class with three attributes — the generic OpenID Connect backend of
`social-core` verifies the token, the nonce and all four refusals on its own, which is more than any
allauth release in that table does. A library written to span the three allauth generations would
not have reached this application at all, and the fifth integration is the one that would have
discovered that.

**The browser half shares a library already.** OpenRed, Geonity and CitSciSort do the PKCE, the
random values and the response check with
[`oauth4webapi`](https://github.com/panva/oauth4webapi). Nothing upstream constrains that choice,
so it needed no decision — recorded here because a fifth application should reach for the same
library instead of hand-writing what CitSciSort hand-wrote and then
[replaced](https://github.com/Ibercivis/citscisort/commit/e344ef6).

**The condition that reopens this is the pins converging.** When the three applications run a
release whose OpenID Connect provider verifies the ID token itself, there is one implementation to
share and this record is worth revisiting. Until then, raising a pin to reach that state is
the exception in `docs/agents/external-repos.md`, "Pins", available only where the move leaves the
application working.

## Considered Options

- **A library spanning the three pins**, branching internally on the allauth version. Rejected: it
  is three implementations behind one import, and the branch that matters most is the one no other
  application exercises. A dependency whose correctness depends on which of three code paths a
  given host takes is harder to audit than the 295 lines it replaces.
- **Raising every pin to 65.15.0 first, then writing the library.** Rejected as a precondition:
  we measured this on OpenRed, where the move breaks that project's own registration mail and
  two of its tests. A library cannot be gated on a change in somebody else's repository that we have
  already found we cannot make.
- **A library for the thin part only** — settings shaping, the claims kept, the error strings.
  Rejected on value: that part is already small, and it is the part each application words in its
  own vocabulary (`docs/agents/external-repos.md`). It would add a dependency to four production
  repositories to save the code that costs least to read.

## Consequences

**A rule every application needs is written as a rule, not as shared code.** ADR-0018 is the
instrument: the both-sides-verified guard is required of every application that enables linking,
stated once as a decision and implemented per application, with the argument for why that is the
right shape for it. A future security-critical requirement follows that pattern. This matters
because the recurrence, not the repetition, was the thing worth worrying about: four copies of
today's sign-in cost reading, while four divergent copies of tomorrow's guard would cost accounts.

**Each integration's pull request still answers for every line it adds**, as
`docs/agents/brokered-app-integration.md` requires. Rejecting the library does not make hand-written
protocol code cheap; it makes the table above the reason it is unavoidable.

**This record is where the modules are named**, so a fix that has to reach all of them can find
them. Each path is on that application's `federation` branch, and GitHub's code search reads only a
repository's default branch, so it answers nothing about any of them:

| Application | The module |
| --- | --- |
| Geonity | `citsci-api`, `users/ibercivis_account.py` |
| OpenRed | `OpenRed`, `users/ibercivis_account.py`, settings in `openred/ibercivis_account_settings.py` |
| CitSciSort | `citscisort`, `api/apps/authentication/ibercivis_account.py` |
| LostAtNight | `gdalface`, `gdalface/adapters.py` |
| Observatorio | `refactored_platform`, `src/accounts/ibercivis_account.py`, settings in `src/core_code/settings/spain.py` |

Nothing else in this repository indexes them.
