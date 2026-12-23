# What authorisation crosses the Broker

A role belongs to the **Person**, whichever Identity they sign in with, and it is local to each
Brokered App. Today the Broker emits no role and no entitlement claim. One question decides what it
could emit later: can we state the permission without naming an object inside a Brokered App? "Is one
of the foundation's people" names no such object, so this membership could move to the Broker, and
each application would map it to its own roles. "Coordinates this campaign" names one: it is a Scoped
Grant, and the Broker never emits it. To do that, the Broker would have to copy the domain of the
application. Also, a token is a snapshot, and a Scoped Grant must stop when somebody revokes it.

We would reopen this if a scope covers several applications, if an external application asks us for
authorisation, or if somebody leaves the foundation and keeps a role in an application. A scope that
covers several applications would need a shared domain service, not the Broker. Membership at the
Broker would first require three things. The first is an assurance check on the actions that it opens,
for example "only after an arrival through ORCID", because whoever controls a mailbox can become its
Person (ADR-0004). An application can add that check to any action without changing this decision. The
second is an Organization entity. The third is an intermediate role in each application, because the
staff flag opens all the moderation of at least one of them.

## Considered Options

- **Roles for each Identity.** Rejected: when a Person links a second Identity, either both share all
  the roles and the separation means nothing, or the Person loses permissions.
- **Role claims from the Broker.** Rejected: the staff flag, the one role that the applications share,
  means something different in each (`docs/notes/2026-11-12-where-the-applications-keep-roles.md`).
- **A group for each project in the Broker, emitted as a claim.** Rejected: it looks free, but the
  Broker is the last place that learns that a project started or closed.
