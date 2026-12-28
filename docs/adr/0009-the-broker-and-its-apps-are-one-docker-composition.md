# The Broker and two Brokered Apps, one of each shape, are one Docker composition

The Brokered Composition is the Broker, its proxy, a mail catcher and two Brokered Apps,
**LostAtNight and Geonity**, each built from its own `federation` branch. One command starts it
wherever Docker runs. With it, a person can try the crossing by hand: one Person, several
applications, no second sign-in. It is a development build. Before it serves production, we bring it
to production's standards, and do not replace it.

We add no other application. A Broker change breaks an application through the shape of its sign-in,
and these two have the two shapes in use: one rendered on the server, and one with a browser front
end and an API that redeems the code. Another application would add containers, data and a build,
and show the same crossing again. So the others are tested in their own repositories (ADR-0029). We
would reopen this if:

- One of the two leaves the project.
- A Broker change breaks OpenRed but not these two, and a dated note records it. OpenRed would then
  have a third shape.
- Another application's integration breaks, and nobody notices until a person signs in, although its
  CI runs the Conformance Suite.

**Staging** is this composition on a shared host, as a demo for the team, never a production
service. Its data is invented, and no mail leaves the host. `deploy/README.md`, "Who can do what",
lists the risks that we accept. We revisit staging when real people's data goes in, real mail goes
out, or somebody outside the team is invited.

## Considered Options

- **A profile that starts other applications on demand.** Their data and build cost the same when
  unused.
- **The servers that run production today.** They would run a development build.
- **A managed platform.** It needs the same Dockerfiles, and adds an outside provider.
