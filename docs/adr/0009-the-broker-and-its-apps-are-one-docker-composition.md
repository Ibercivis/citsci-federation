# The Broker and two Brokered Apps, one of each shape, are one Docker composition

The Brokered Composition is the Broker, its proxy, a mail catcher and two Brokered Apps, each built
from its own `federation` branch. One command starts it wherever Docker runs. The reason is the
crossing: one Person, several applications, no second sign-in. To try it by hand, a person needs two
real applications. It is a development build on purpose, and declares nothing about production.
Before it serves production, we will bring it to production's standards, not replace it.

The two applications are **LostAtNight and Geonity**, and we add no others. A Broker change breaks
an application through the shape of its sign-in, and these two have the two shapes in use.
LostAtNight is rendered on the server and reads `userinfo`. Geonity has a browser front end, an API
that redeems the code, and a mobile app. Another application would add containers, data and a build,
and show the same crossing again. So we test the others in their own repositories (ADR-0029), and
staging runs them beside the composition. We would change our mind if:

- One of the two leaves the project.
- A Broker change breaks OpenRed but not LostAtNight or Geonity, and a dated note records it.
  OpenRed would then have a third shape.
- Another application's integration breaks, and nobody notices until a person signs in, although its
  CI runs the Conformance Suite.

**Staging** is this composition on a shared host: a demo for the team, never a production service.
Its data is invented, and no mail leaves the host. `deploy/README.md`, "Who can do what", lists the
risks that we accept. We revisit staging when real people's data goes in, real mail goes out, or
somebody outside the team is invited.

## Considered Options

- **A profile that starts other applications on demand.** Rejected: their data and build cost the
  same when unused.
- **The servers that run production today.** Rejected: they would run a development build.
- **A managed platform.** Rejected: it needs the same Dockerfiles, and adds an outside provider.
