# Citizen Science Federation

This glossary defines the Broker, which authenticates people for the citizen science apps, and the
identity concepts that these apps share.

This file is **only a glossary**. Decisions are in `docs/adr/`.

## The system

**Broker**:
The single point through which a Brokered App authenticates a Person. The name is for a boundary,
not for a process. An app sees one issuer, and it cannot tell how many components answer behind
that issuer.
_Avoid_: proxy, reverse proxy, gateway, API gateway, auth server, identity provider, IdP

**Brokered App**:
An application that delegates authentication to the Broker, instead of storing credentials of its
own. The project's name, `citsci-federation`, and the `federation` branch in the repository of each
application are older than this term. They keep the word only as a name. Neither name means that
these applications form a federation.
_Avoid_: Federated App (federation is kept for its OpenID Federation sense), client, consumer,
relying party, RP, app federada

**Brokered Composition**:
The Broker and the Brokered Apps that this repository declares beside it, as one set of containers.
A single command starts them. The composition contains two applications, LostAtNight and Geonity
(ADR-0009). Every other Brokered App is tested in its own repository instead (ADR-0029). In the
composition, people try the crossing by hand, and the end-to-end tests run. It is built from the
`federation` branch of each application. It is **grown rather than replaced**: each phase makes the
same composition more robust, instead of throwing it away.
_Avoid_: Pilot Composition (a name from before this was delivered in phases; the composition
outlives any one of them, which is why no command is named after a phase), staging, the
environment, dev environment, deployment, entorno de pruebas, disposable, throwaway, desechable
(the code grows, it is not expendable)

**Crossing**:
A Person who is signed in at one client of the Broker opens another client, and that client lets
them in as the same Person, without asking them to sign in again. When the Person then signs out at
either client, the Broker session ends. In the Brokered Composition, people try a crossing between
two real applications by hand. The Conformance Suite checks a crossing between the Candidate
and the suite's own client (ADR-0029).
_Avoid_: single sign-on (the name of what the Broker offers, not of one Person using it), hop,
salto entre aplicaciones

**Conformance Suite**:
The checks that show that a Brokered App does what the Broker asks of every Brokered App. There is
one suite, and it runs for every Brokered App, whether that Brokered App is in the Brokered
Composition or not. Each run checks one Candidate, against the Broker alone, with the Candidate's
switch open or closed. The suite has five parts:

- **The crossing.** When a Person signs in at the Candidate, they get a Broker session. That session
  lets them into another client as the same Person, and nobody asks them to sign in. A Broker
  session that started at another client lets them into the Candidate in the same way. When the
  Person signs out at the Candidate or at the other client, the Broker session ends (ADR-0025).
- **Existing accounts.** It runs with the switch open, the state before the Cutover. An account
  from before the Broker signs in with its email and password, in the Candidate's own form, and the
  Candidate still offers its own registration (ADR-0027).
- **The closed state.** It runs with the switch closed, the state after the Cutover. None of the
  Candidate's own ways in is open, registration included, and a newcomer is sent to the Broker.
  The owner of an account from before the Broker reaches that account through the Broker, as the
  same Person (ADR-0027).
- **Anonymous use.** Anonymous use never reaches the Broker.
- **The mobile split flow.** A mobile app signs in through the split flow (ADR-0022).

For each part except the crossing, the Candidate may declare the part absent, with the reason,
when the Candidate does not have what that part checks. A part that the Candidate neither gives nor
declares absent fails.
_Avoid_: kit, harness, e2e suite, integration suite (integration names joining the Broker),
EOSC conformance (that is this project measured against EOSC, not an application against the Broker),
Mock Brokered App (no second application takes part: the suite crosses to a client of its own,
ADR-0029)

**Candidate**:
The application that one run of the Conformance Suite checks. It is a Brokered App, or an
application that is becoming one.
_Avoid_: system under test, SUT, target, app under test

## The subject

**Person**:
One human being, as far as the system can tell. A Person stays the same, whichever of their
Identities they sign in with. One human who uses two unrelated Verified Emails is two Persons.
This is a known limit of the model, not a defect.
_Avoid_: user, account, cuenta, usuario

**Person Identifier**:
The one opaque, permanent value that every Brokered App uses to identify a Person. It is a UUID that
the Broker creates and scopes with the domain of the organisation. Each Person has one Person
Identifier, however many Identities they have. A Person Identifier is never reassigned and never
recycled.
_Avoid_: sub, subject, user id, voperson_id, external id, UUID

**Anonymous Contribution**:
Work that a Brokered App records without any Person. It has no Person Identifier, and that missing
Person Identifier is the only thing that marks it. No Person, shared or otherwise, ever takes the
place of an anonymous contributor.
_Avoid_: anonymous user, guest, anonymous Person, usuario anónimo

**Hidden**:
A Person who chooses not to be seen by others. This choice is about visibility. It is decided and
enforced where the Profile is stored. It is **not** an authentication concept: the Broker does not
know about it, and the Broker gives no information about it.
_Avoid_: private user, anonymous (that is an Anonymous Contribution), usuario oculto

## The ways in

**Identity**:
A Person's authenticated account at one Identity Source. A Person may have several Identities. An
Identity is the only thing that an Identity Source can vouch for.
_Avoid_: login, credential, profile, identidad

**Identity Source**:
A mechanism that a Person uses to prove to the Broker who they are — Google, GitHub, a Local
Credential, an institutional sign-in. Identity Sources are pluggable. When somebody adds one, no
Brokered App can see the change.
_Avoid_: identity provider (ambiguous with the Broker), upstream, social login, fuente de identidad

**Local Credential**:
An Identity whose Identity Source is the Broker itself: an email address and a password that the
Broker stores. It is one Identity Source among the others, and no Brokered App can tell it apart
from them.
_Avoid_: local account, password login, native user, usuario local

**Mock Identity Source**:
An Identity Source that this repository runs only so that the tests can decide what an Identity
Source states about an address. It vouches for nobody. It is never one of the Identity Sources
at launch. Its name shows this wherever a Person could see it.
_Avoid_: laboratory source, test IdP, lab IdP

**Verified Email**:
An email address that belongs to an Identity. Either the Identity Source states that the address is
verified, or the Broker confirms it itself. The Verified Email is the one key that decides whether a
new Identity belongs to an existing Person. The Broker makes this decision once, the first time it
sees that Identity, and never makes it again.
_Avoid_: email, email address, primary email, correo

**Identity Link**:
The association that the Broker records between a Person and one of their Identities. The Identity
Link is what makes two different Identity Sources resolve to the same Person. The first time the
Broker sees that Identity, it creates the Identity Link if the Verified Email matches one that it
already has.
_Avoid_: account linking, merge, mapping, vínculo

**Account Link**:
The association that a Brokered App records between an account it already had and a Person. The
application stores the Person Identifier beside that account, and it changes no key. The Account
Link is stored in the application, because only the application can see both sides. It is not an
Identity Link: the Broker records an Identity Link, between a Person and one of their Identities.
In Spanish, _enlazar_ a cuenta.
_Avoid_: migration, merge, fusionar, claiming an account, vinculación de cuentas

**Cutover**:
The moment when a Brokered App stops accepting every way in of its own, so that the Broker is the
only way in left. These ways in are registration and sign-in, on every client. In Spanish,
_el corte_.
_Avoid_: migration (that is the programme, not the moment), switch-off, sunset, apagado

## Attributes

**Profile**:
Declarative attributes that a Person states about themselves — display name, affiliation, language,
interests, external links. A Profile can be changed, and it grants no rights by itself. A Brokered
App may define a local type that it calls `Profile`, and that type is not this Profile.
_Avoid_: user data, account details, perfil

## Authorisation

**Scoped Grant**:
A permission that names an object inside one Brokered App: "coordinates this campaign", "edits this
entry". It is stored in that application, and the Broker never emits it (ADR-0003). Membership of
an organisation is not a Scoped Grant, because it names no object of an application.
_Avoid_: project role, project permission. Do not use *project* for a scope that several applications
share: Geonity, OpenRed and the Observatorio each have an entity called `Project`, and the three are
unrelated.

## Names from outside

**AS2**:
In this repository, AS2 means **Activity Streams 2.0**: the W3C Recommendation of 23 May 2017. It
has two documents, [Core Syntax](https://www.w3.org/TR/activitystreams-core/) and [Activity
Vocabulary](https://www.w3.org/TR/activitystreams-vocabulary/). Its context URL is
`https://www.w3.org/ns/activitystreams`, and its media type is `application/activity+json`. For a
much larger audience, the abbreviation means **Applicability Statement 2**: RFC 4130 of July 2005.
That standard sends MIME and S/MIME business data over HTTP, for EDI and e-invoicing. In the EU,
AS4 replaced it. The two standards have nothing in common. A web search for the abbreviation
returns mostly Applicability Statement 2. A reader who knows that standard misreads our documents
and does not notice. So a document names Activity Streams 2.0 in full before it uses AS2.
Two properties of Activity Streams 2.0 are counter-intuitive, and the spec states both directly.
It requires no fields at all: "All properties are optional (including the `id` and `type`)" (Core
§4.1). So any rule that makes a field required must come from a profile on top of the spec. It also
has no access control. The properties `to`, `cc` and `audience` record what the creator intended.
Every obligation that the spec puts on audience targeting is about `bto`/`bcc`: an intermediary
"MUST remove those values prior to redistributing the object", and systems "MUST NOT disclose that
fact to any other party". Beyond those obligations, the spec "leaves it up to implementations to
determine how the audience targeting information is used" (Vocabulary §5.1).
_Avoid_: a bare AS2 on first use, Activity Streams without its version (1.0 is a different format)
