# Citizen Science Federation

Glossary for the Broker that authenticates people on behalf of the citizen science apps, and for
the identity concepts shared across them.

This file is **only a glossary**. Decisions live in `docs/adr/`.

## The system

**Broker**:
The single point through which a Brokered App authenticates a Person. It names a frontier rather
than a process: an app sees one issuer and cannot tell how many pieces answer behind it.
_Avoid_: proxy, reverse proxy, gateway, API gateway, auth server, identity provider, IdP

**Brokered App**:
An application that delegates authentication to the Broker instead of holding credentials of its own.
The project's name, `citsci-federation`, and the `federation` branch in each application's
repository predate this term and keep the word only as names: neither says these applications form
a federation.
_Avoid_: Federated App (federation is kept for its OpenID Federation sense), client, consumer,
relying party, RP, app federada

**Brokered Composition**:
The Broker and the Brokered Apps containerised beside it, declared in this repository as one set of
containers and brought up with a single command. It holds two applications, LostAtNight and Geonity
(ADR-0030); every other Brokered App is tested in its own repository instead (ADR-0026). It is where single
sign-on is tried by hand and where the end-to-end tests run. Built from each application's `federation` branch, and **grown
rather than replaced**: each phase hardens the same composition instead of throwing it away.
_Avoid_: Pilot Composition (a name from before this was delivered in phases; the composition
outlives any one of them, which is why no command is named after a phase), staging, the
environment, dev environment, deployment, entorno de pruebas, disposable, throwaway, desechable
(the code grows, it is not expendable)

**Conformance Suite**:
The checks that show a Brokered App keeps what the Broker asks of every Brokered App, run against
the Broker alone. A Person who signs in there holds a Broker session that lets them into another
client unasked, as the same Person, and a Broker session started elsewhere lets them in there
unasked. Signing out there ends the Broker session. The application creates no accounts. With its
switch open, as it runs until the Cutover, its accounts from before the Broker sign in with their
email and password in its own form. With its switch closed, as it runs after the Cutover, no way in
of its own opens, and an account from before the Broker is reached through the Broker as the same
Person (ADR-0027). Anonymous use never reaches the Broker. A mobile app
signs in in the split flow (ADR-0022). Each check but the crossing is a part the Candidate may
declare absent, with the reason, when it has no such thing; a part neither checked nor declared
absent fails. One suite, run for every Brokered App, whether it is in the Brokered Composition or
not.
_Avoid_: kit, harness, e2e suite, integration suite (integration names joining the Broker),
EOSC conformance (that is this project measured against EOSC, not an application against the Broker),
Mock Brokered App (no second application takes part: the suite crosses to a client of its own,
ADR-0029)

**Candidate**:
The application one run of the Conformance Suite checks. A Brokered App, or an application on its way
to being one.
_Avoid_: system under test, SUT, target, app under test

## The subject

**Person**:
One human being, as far as the system can tell. The subject that stays the same no matter which of
their Identities they used to arrive. One human reachable at two unrelated Verified Emails is two
Persons, which is a known limit of the model rather than a defect.
_Avoid_: user, account, cuenta, usuario

**Person Identifier**:
The one opaque, permanent value by which every Brokered App knows a Person: a UUID minted by the
Broker and scoped with the organisation's domain. One per Person however many Identities they have,
never reassigned and never recycled.
_Avoid_: sub, subject, user id, voperson_id, external id, UUID

**Anonymous Contribution**:
Work a Brokered App records without any Person behind it. It has no Person Identifier, and that
absence is the only mark of it; no Person, shared or otherwise, ever stands in for an anonymous
contributor.
_Avoid_: anonymous user, guest, anonymous Person, usuario anónimo

**Hidden**:
A Person choosing not to be seen by others. It is a matter of visibility, decided and enforced where
the Profile lives, and it is **not** an authentication concept: the Broker neither knows nor says
anything about it.
_Avoid_: private user, anonymous (that is an Anonymous Contribution), usuario oculto

## The ways in

**Identity**:
A Person's authenticated account at one Identity Source. A Person may have several, and they are the
only thing an Identity Source can vouch for.
_Avoid_: login, credential, profile, identidad

**Identity Source**:
A mechanism by which a Person proves who they are to the Broker — Google, GitHub, a Local Credential,
an institutional login. Pluggable, and adding one is invisible to every Brokered App.
_Avoid_: identity provider (ambiguous with the Broker), upstream, social login, fuente de identidad

**Local Credential**:
An Identity whose Identity Source is the Broker itself: an email address and a password the Broker
holds. It is one Identity Source among the others, and no Brokered App can tell it apart from them.
_Avoid_: local account, password login, native user, usuario local

**Mock Identity Source**:
An Identity Source this repository runs only so the tests can decide what a source says about an
address. It vouches for nobody, it is never a launch source, and its name says so wherever a Person
could see it.
_Avoid_: laboratory source, test IdP, lab IdP

**Verified Email**:
An email address belonging to an Identity, affirmed as verified either by the Identity Source or by
the Broker's own confirmation. It is the one key that decides whether a new Identity belongs to an
existing Person, read once when that Identity first arrives and never consulted again.
_Avoid_: email, email address, primary email, correo

**Identity Link**:
The association the Broker records between a Person and one of their Identities. It is what makes two
different Identity Sources resolve to the same Person, and it is established automatically, at first
arrival, when the Verified Email matches one already held.
_Avoid_: account linking, merge, mapping, vínculo

**Account Link**:
The association a Brokered App records between an account it already held and a Person: the Person
Identifier stored beside that account, with nothing re-keyed. It lives in the application, which is
the only place that can see both sides, and it is not an Identity Link — that one is the Broker's,
between a Person and one of their Identities.
In Spanish, _enlazar_ a cuenta.
_Avoid_: migration, merge, fusionar, claiming an account, vinculación de cuentas

**Cutover**:
The moment a Brokered App stops accepting every way in of its own — registration and sign-in, on
every client — so that the Broker is the only one left. In Spanish, _el corte_.
_Avoid_: migration (that is the programme, not the moment), switch-off, sunset, apagado

## Attributes

**Profile**:
Declarative attributes a Person states about themselves — display name, affiliation, language,
interests, external links. Mutable, and it grants no rights by itself. A Brokered App may define a
local type it calls `Profile` which is not this Profile.
_Avoid_: user data, account details, perfil

## Names from outside

**AS2**:
Here, **Activity Streams 2.0**: the W3C Recommendation of 23 May 2017, in two documents — [Core
Syntax](https://www.w3.org/TR/activitystreams-core/) and [Activity
Vocabulary](https://www.w3.org/TR/activitystreams-vocabulary/) — with the context URL
`https://www.w3.org/ns/activitystreams` and the media type `application/activity+json`. To a far
larger audience the abbreviation means **Applicability Statement 2**, RFC 4130 of July 2005: MIME
and S/MIME business data over HTTP, for EDI and e-invoicing, succeeded in the EU by AS4. The two
have nothing in common, a web search for the abbreviation returns mostly the second, and a reader
who knows that one reads our documents wrong without noticing — so a document writes Activity
Streams 2.0 before it writes AS2.
Two properties of it are counter-intuitive, and both are read straight off the spec. It requires no
fields at all — "All properties are optional (including the `id` and `type`)" (Core §4.1) — so any
required-field discipline has to come from a profile layered on top. And it carries no access
control: `to`, `cc` and `audience` record the creator's intent, and every obligation it places on
audience targeting falls on `bto`/`bcc` — an intermediary "MUST remove those values prior to
redistributing the object", and systems "MUST NOT disclose that fact to any other party". Beyond
those it "leaves it up to implementations to determine how the audience targeting information is
used" (Vocabulary §5.1).
_Avoid_: a bare AS2 on first use, Activity Streams without its version (1.0 is a different format)
