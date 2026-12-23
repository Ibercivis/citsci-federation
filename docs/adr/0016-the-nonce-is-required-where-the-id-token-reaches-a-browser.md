# The nonce is required where the ID token reaches a browser, and nowhere else

The realm requires a `nonce` of public clients only. A nonce binds an ID token to the sign-in that
asked for it. A browser can see the ID token of a public client, so a script could replace it with a
token from another sign-in. A confidential client gets its tokens itself from the token endpoint, and
no browser sees them. There, `state`, which the libraries send and check, already binds the response
to the sign-in. No release of `django-allauth` sends a nonce for OpenID Connect, and it has no hook
that checks one. So a nonce from every client would refuse every Django Brokered App, unless we write
protocol code by hand in each application. Such code does not satisfy the rule. The library takes the
identity from the token and never compares the nonce, so the configuration would show a protection
that does not exist. It is also security-sensitive code, written once for each application, and people
who did not ask for it have to maintain it. So if the applications can meet a rule of ours only with
code of this kind, that is evidence against the rule. We would reopen this decision if
`django-allauth` sends a nonce and checks it.

## Considered Options

- **A nonce from every client.** Rejected: the libraries of these applications cannot send one, and it
  protects nothing where no browser sees the ID token.
- **No nonce from any client.** Rejected: a single-page application is in scope, its ID token does
  reach a browser, and every OpenID Connect library for browsers already sends a nonce.
- **Keep the rule for every client, and wait until `django-allauth` sends a nonce.** Rejected: nobody
  has a date for that change, and the integrations cannot wait for it. It is still worth proposing.
