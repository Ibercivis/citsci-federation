# What authorisation crosses the Broker

A role belongs to the **Person**, whichever Identity they sign in with, and is local to each
Brokered App. The Broker emits no role or entitlement claim. It could emit a permission later only
if the permission names no object inside an application. "Is one of the foundation's people" passes,
and so does an external body's accreditation. "Coordinates this campaign" is a Scoped Grant, and the
Broker never emits it: it would need a copy of the application's domain, and a token stays valid
after somebody revokes the grant.

We would reopen this if a scope covers several applications, if an external application asks us for
authorisation, or if somebody leaves the foundation and keeps a role. A scope that covers several
applications would need a shared domain service, not the Broker. Before the Broker emits membership,
we need three things. The first is an assurance check on what it opens, because whoever controls a
mailbox can become its Person (ADR-0004). The second is an Organization entity. The third is an
intermediate role in each application, because the staff flag opens all the moderation of at least
one.

## Considered Options

- **Roles for each Identity.** When a Person links a second Identity, either both share all the
  roles and the separation means nothing, or the Person loses some.
- **Role claims from the Broker.** The staff flag means something different in each application
  (`docs/notes/2026-11-12-where-the-applications-keep-roles.md`).
- **A group for each project, emitted as a claim.** The Broker is the last place that learns that a
  project started or closed.
