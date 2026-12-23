# The Broker and two Brokered Apps, one of each shape, are one Docker composition

The Brokered Composition is one set of containers that this repository declares: the Broker, the
proxy in front of it, a mail catcher and two Brokered Apps. Each application is built from its own
`federation` branch. One command starts everything, on any machine that runs Docker. The reason is
the crossing: one Person, several applications, no second sign-in. With one application, nobody can
see it. The composition declares how an application runs here, never how it runs in production. It
is a development build on purpose: on a laptop, its credentials are public constants, and all its
data is invented. We will make this same composition more robust, not replace it. It must meet
production's standards before it serves production.

The two applications are **LostAtNight and Geonity**, and we add no others. A Broker change breaks
an application through the shape of its sign-in, and these two have the two shapes in use.
LostAtNight is rendered on the server and reads the Person from `userinfo`. Geonity has a browser
front end that starts the sign-in, an API that redeems the code, and a mobile app. We expect more
Brokered Apps than the ones integrated today. Each one here would add containers, seeded data and a
build that CI keeps green, and it would show the same crossing again. If its repository is private,
every laptop and every CI run would also need a credential. So every other application is tested in
its own repository (ADR-0019), and it runs beside the composition on staging, the team demo
described below. Three things would change our mind:
- One of the two applications leaves the project.
- A Broker change breaks OpenRed while LostAtNight and Geonity still pass, and a dated note records
  it. OpenRed would then have a third shape.
- The integration of another application stops working, and nobody notices until a person signs in,
  although its CI runs the Conformance Suite.

**Staging** is this composition published on a shared host, as a demo for the team and never as a
production service. It has real Google and GitHub sign-in, generated secrets, invented accounts, and
a mail catcher, so no mail leaves the host. "For the team" means only that we tell nobody else:
anybody can open the addresses, and the applications run with `DEBUG` on, because their seed
commands need it. `deploy/README.md`, "Who can do what", lists the risks that we accept. We revisit
staging when real people's data goes in, when real mail goes out, or when somebody outside the team
is invited.

## Considered Options

- **Every application in the composition, or a profile that starts each one on demand.** Rejected:
  we pay for the containers, the data and the build even when nobody starts the profile.
- **One application.** Rejected: the Conformance Suite crosses to a client of its own (ADR-0029), but
  the crossing that people try by hand needs two real applications.
- **OpenRed in place of Geonity.** Rejected: it has the same shape, and it costs more to build.
- **The servers that run production today, set up in the same way.** Rejected: that puts a
  development build on machines that serve production, and each change becomes a deploy by hand.
- **A managed platform**, such as Fly or Render. Rejected: it needs the same Dockerfiles, and it adds
  an outside provider.
- **Production containers before the demo.** Rejected: every application repository would have to
  change before anybody could try a sign-in. The same deploy can be hardened later.
