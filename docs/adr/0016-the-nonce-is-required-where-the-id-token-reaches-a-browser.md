# The nonce is required where the ID token reaches a browser, and nowhere else

The realm requires a `nonce` of public clients only. A nonce binds an ID token to the sign-in that
asked for it. A browser sees the ID token of a public client, so a script could replace it. A
confidential client gets its tokens from the token endpoint, where no browser sees them, and `state`
already binds the response to the sign-in.

No release of `django-allauth` sends a nonce for OpenID Connect, or checks one. So a nonce from
every client would need protocol code, written by hand in each Django application. Such code does
not satisfy the rule: the library never compares the nonce, so the configuration would show a
protection that does not exist. When the applications can meet a rule of ours only in that way, that
is evidence against the rule. We would reopen this if `django-allauth` sends a nonce and checks it.

## Considered Options

- **No nonce from any client.** A single-page application is in scope, its ID token does reach a
  browser, and its libraries already send a nonce.
- **Keep the rule for every client, and wait until `django-allauth` sends a nonce.** Nobody has a
  date for that change, and the integrations cannot wait for it.
