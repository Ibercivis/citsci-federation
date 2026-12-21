# Trying the Brokered Composition by hand

This file lists what a person does in a browser to see that the composition works. It is the check
by hand that somebody does before a pull request, one feature at a time. The [README](../README.md)
and ADR-0009 explain what the composition *is* and how its parts connect. This file gives only the
clicks.

## Before you start

You need Docker, `git` and `curl`. You need no token, no `/etc/hosts` line and no credential:
[`.env`](../.env) declares everything that the composition needs. Step 10 is the exception, and it
is optional. Your browser must trust the certificate authority of the proxy once, after the first
`pnpm apps:up`. The proxy is the Caddy server that receives every request to the Broker and to the
applications. The [README](../README.md) gives the steps. You need Node and pnpm only for the
shortcuts below and for the test suite. The two scripts behind `pnpm clean-slate` and `pnpm apps:up`
are POSIX shell, and they run without Node and pnpm.

If Docker has less than 8 GB of memory, it will thrash: it moves memory to disk all the time, and
everything becomes very slow.

## From nothing

```sh
pnpm clean-slate     # every stack down, and this repository's data with them
pnpm apps:up         # checkout → build → wait → migrate → seed → read every address back
```

`clean-slate` also stops the per-application stacks of
[`local-development.md`](local-development.md), and it keeps their data. A per-application stack is
the local environment of one application, started from the repository of that application. People
mistake these stacks for the composition. They publish ports on `localhost`. In the composition, no
application publishes a port: only the proxy publishes ports, 8080 and 8443, and in `testing` the
Mock Identity Source publishes 8090. So `localhost:8000` can answer while
`lostatnight.localhost:8080` does not, and the cause can take a confusing half-hour to find.

The end-to-end tests do part of this walkthrough in a browser, with no person:

```sh
pnpm test:e2e        # a real Chromium across LostAtNight and Geonity; ADR-0020
```

The tests cover steps 2, 5, 6 and 7 for those two applications, and also anonymous use. They also
run on a composition where somebody signed in before, by hand or in any other way. This file still
gives, as steps by hand, everything that the tests do not cover.

The first `apps:up` on a machine with nothing built yet is slow. Docker builds the images, and the
two front ends install their dependencies. Every `apps:up` after a `clean-slate` installs them
again, because those `node_modules` are in volumes. At the end, `apps:up` requests every URL through
the proxy, and checks that each answer contains the text that it expects for that URL. It exits with
a non-zero status if an answer does not contain that text, or if a migration or a seed failed. So
you do not need to check by eye that the composition started.

To check out the applications from nothing too, run `rm -rf apps/` first. `apps:up` then clones the
three repositories again.

## In front of people

```sh
pnpm clean-slate
BROKER_MODE=demo pnpm apps:up
```

In `demo` mode, the Broker imports the realm that a deployment imports. The realm is the Keycloak
configuration of the Broker: its clients, its Identity Sources, its sign-in flows and the users that
it declares. The mail catcher runs beside the Broker. The mail catcher is a mail server that keeps
every message on this machine. So `demo` has no `demo` Identity and no Mock Identity Source, and
Google and GitHub are the only Identity Sources. If you do not fill in `.env.local` first, as in
step 10, Google and GitHub refuse you on their own pages when you choose either button. A Person
then signs in through Google or GitHub, or registers at the Broker with **Register** (step 2). Where
a step below gives `demo` / `demo-password`, sign in as one of those Persons instead, and skip step
3.

A change of mode takes effect only through a reset, and `.env` gives the reason. To go back to
`testing`, run `pnpm apps:reset` without the variable. `pnpm apps:up` refuses `production`, because
that mode runs no mail catcher, and the applications send their mail to it.

Have four things ready. If one of them is missing, the demo goes wrong, and nothing on the screen
shows it:

- **A GitHub account whose primary email address is the one that you use with Google, verified at
  GitHub.** The third bullet of step 10 is the result most worth showing to an audience. Two
  different email addresses make two Persons, on purpose (ADR-0004), and no merge flow exists to
  join them later. If GitHub has not verified the email address, the two Identities still join, but
  only through a message in the mail catcher.
- **A private window for each run of the demo.** A sign-out ends the Broker session, but it ends the
  session of no other application. So if you used an application earlier in the same window, that
  application lets the next Person in without asking anything. Then the audience has nothing to
  watch.
- **`pnpm persons --watch`, on the projector beside the browser.** Nothing else shows what the demo
  claims. An application receives a Person Identifier and nothing more (ADR-0002). The account
  console (step 4) shows only the Person who is signed in to it. In the output, one row is one
  Person. The `identities` column lists the Identity Sources that this Person can sign in through.
  The `pending` column lists what the Broker still waits for before this Person may sign in to an
  application.
- **Tell the audience once that no mail leaves this machine.** Every message goes to the mail
  catcher at mail.localhost:8080, and so do the messages of the Broker. For this reason, it is
  safe to type a real email address. Somebody will ask.

The questions that an audience asks, and the document that decides each answer:

- **"Must I use Google?"** No. **Register** at the Broker creates a Local Credential: an email
  address and a password that the Broker stores itself (ADR-0005).
- **"My GitHub address is a different one."** Then you are two Persons, and no merge flow exists.
  ADR-0004 made this choice on purpose. A future merge must add an alias and must not reassign a
  Person Identifier, because a Person Identifier is never reassigned (ADR-0002).
- **"So whoever reads my mail becomes me?"** Yes. ADR-0004 records this as an accepted risk, not as
  a risk that nobody noticed. Whoever reads that mailbox can already reset the password.
- **"What if somebody registers at my address first?"** You get the email address, and they do not.
  If you sign in through an Identity Source that verified the address, the Broker removes the
  address from the other Person. The Broker asks that Person for another address, and it creates a
  separate Person for you. It asks you nothing, and it sends no mail (ADR-0004).
- **"What do the applications learn about me?"** The Person Identifier, and anything that you tell
  them yourself. They learn no name and no roles, because the Broker issues neither (ADR-0003).
- **"Where can I try it?"** On the team demo (ADR-0023), or on a laptop. The team shares the URL of
  the team demo internally, and this file does not give it.

## The URLs

| | |
|---|---|
| `https://broker.localtest.me:8443` | the Broker |
| `lostatnight.localhost:8080` | LostAtNight |
| `geonity.localhost:8080` | Geonity's web app |
| `geonity-admin.localhost:8080` | Geonity's admin panel |
| `geonity-api.localhost:8080` | Geonity's API |
| `mail.localhost:8080` | every message that any of them sends, the Broker's messages too |

You open every URL **by hostname**. Every browser resolves `.localhost` to the loopback address with
no configuration, and public DNS resolves `localtest.me` to the loopback address. For a network
where public DNS does not do this, the README gives the `/etc/hosts` line.

## The walkthrough

### 1. A hostname is the only way in

```sh
curl -i http://localhost:8080/
```

The answer is a 404, with `Not a hostname this composition serves.` If a request to
`localhost:8080` succeeded, it would succeed with cookies and a `redirect_uri` of a shape that
production never sees. This composition exists to find that kind of failure early (ADR-0001).

### 2. A sign-in at the Broker, asked for by an application

Open http://lostatnight.localhost:8080/accounts/login/ and choose **Ibercivis**.

You see these pages, in this order:

1. **Sign in to Ibercivis Citizen Science**. This is the page of the Broker, and of nobody else.
   Sign in with `demo` / `demo-password`.
2. **Terms of the Ibercivis sign-in service**, with the information that Art. 13 GDPR requires, and
   the version of the terms. Choose **Accept the terms**. The Broker asks each Person once for each
   version of the terms, whatever the application (ADR-0027). The text is a placeholder until it is
   published.
3. The **consent screen**, which names the application: **Grant Access to LostAtNight**. A client
   is the record of one application in the realm. The name on the screen comes from the client that
   the realm registers for LostAtNight. The Broker asks each Person once for each application.
4. You are back at LostAtNight, and you are signed in. Step 5 explains what the application did with
   the authorization code that the Broker sent back.

The sign-in page of the Broker also offers **Register**. It creates a Local Credential, which the
Broker stores itself (ADR-0005, `issue #26`). The form asks only for an email address. The
confirmation message goes to the same inbox as in step 8. You choose the password at the link in
that message. `demo` is a Local Credential too, but the realm declares it, and nobody registered it.

### 3. A Person arriving from an Identity Source

Choose the same button, in a private window, with no other private window open. Private windows
share one session among themselves. In the window of step 2, the button shows no page of the
Broker at all. That window still has the Broker session that step 2 started, and step 6 ends it.

Do not type a password. Choose **Mock Identity Source A, affirms addresses** instead, and sign in
with `mock-verified` / `mock`. You see the terms and the consent screen again, because this is a new
Person. Then you are back at LostAtNight, as a Person who signed in through that Identity Source.
To affirm an address is to state that the email address is verified. The plain **Mock Identity
Source** affirms no address. So the Broker asks a Person who signs in through it for an email
address. The Broker confirms that address by mail before it signs them in (ADR-0004).

Both are one server that this repository runs ([`mock-identity-source/`](../mock-identity-source/)),
so that the tests can decide what an Identity Source states about an email address. Neither is one
of the Identity Sources at launch. Both start only in `testing`, so in `demo` the sign-in page
offers no **Mock Identity Source**.

### 4. The Person, as the Broker holds them

Open https://broker.localtest.me:8443/realms/citsci/account in either window. This page is the
account console of the Broker. Each window shows the Person that step 2 or step 3 left signed in
there.

It is the only screen in the composition that shows the **Person**, and not the account of one
application. It shows the profile and the sessions. For a Person who signed in through an Identity
Source, it also shows the Identity Source that they are linked to. `mock-verified` from step 3 is
linked to **Mock Identity Source A**. `demo` is linked to nothing, because `demo` signs in with a
Local Credential.

The screen is part of Keycloak, the software that runs the Broker, and this project did not build
it. Nothing that we built links to it, and nothing depends on it. But it is the shortest answer to
the question "so what does the Broker actually know about me".

### 5. Signing in to an application with an Ibercivis account

Step 2 showed this sign-in from the side of the Broker. From the side of LostAtNight, it is the
first half of what the project claims. The application sends you to the Broker, and the Broker
signs you in. Then the application itself exchanges the authorization code at the Broker. The
consent screen appears because the realm declares the client with `consentRequired`.

Then open http://lostatnight.localhost:8080/user-profile/. The personal area names the **Ibercivis
account**, and it shows the Person Identifier that the Broker created. Every application in the
composition receives this same string. It is the only record that LostAtNight keeps of how the
Person signed in (ADR-0002). The email address that the Broker sends becomes the email of the
account.

At LostAtNight, `/accounts/signup/` is closed: it offers the same button, and it creates nothing.
Today the django-allauth adapter of LostAtNight, the class that decides whether registration is
open, closes it at all times. ADR-0007 makes this adapter depend on the switch. At the Cutover, the
switch closes every way in that the application has of its own (issue #468).

Geonity does the same from http://geonity.localhost:8080/login (`issue #31`). There, the web app
sends you to the Broker, and the Broker sends you back to `/auth/ibercivis/callback`. Then the API
exchanges the code. The profile page shows the Person Identifier under **Ibercivis account**.

The composition runs Geonity with its switch, `IBERCIVIS_ACCOUNT_ONLY`, closed (issue #464). So
Geonity shows the state after the Cutover, and LostAtNight does not. The sign-in page offers only
the Ibercivis button, and `/register` redirects to `/login`. The API refuses every other way in,
the registration endpoint included. If you arrive with an email address that a Geonity account
already uses, Geonity offers to link the two accounts (ADR-0018). With the switch open, as on
staging, Geonity shows its own sign-in and registration, and no Ibercivis button.

`pnpm test:e2e` checks **the closed registration** of LostAtNight and Geonity.

OpenRed is outside the composition (ADR-0030). So `agorer` checks its closed registration by hand on
staging, the team demo of ADR-0023. `agorer` does this until OpenRed runs the Conformance Suite in
its own CI (`issue #490`). OpenRed has the same shape as Geonity: the same callback page, and the
same refusal of an email address that an OpenRed account already uses. Sign in at its `/login` with
an Ibercivis account. **My Profile** names the Person Identifier, and `/register` redirects to
`/login`. The navbar, the landing page and the confirmation screens offer no way to register.

### 6. Signing out

Use a private window, with no other private window open, as in step 3. Sign in at LostAtNight as in
step 2, and nowhere else. Then choose **Log out** on the profile page, and then **Sign out**. The
browser goes through the Broker to the home page of LostAtNight, and nothing asks you a question.

Now choose **Ibercivis** on the sign-in page of LostAtNight, and **Sign in with your Ibercivis
account** at http://geonity.localhost:8080/login. Both show the sign-in form of the Broker. The
sign-out ended the Broker session, and not only the session at LostAtNight (ADR-0025). In Geonity,
you sign out in the same way: open the menu under your initials at the top right, and choose
**Logout**.

### 7. An account that existed before the Broker

The seed command fills the empty database of an application with invented accounts. Each seeded
account has an email address under `.invalid`, and such an address can never receive mail. Its
password is the one that the seed command printed: `devpass12345`, unless somebody passed
`--password`.

| Where | Sign in with |
|---|---|
| http://lostatnight.localhost:8080/accounts/login/ | `admin@lostatnight.invalid`, or `researcher@`, or `volunteer1@` |

The form signs you in by **email address**, because LostAtNight sets
`ACCOUNT_AUTHENTICATION_METHOD = 'email'`.

Geonity's switch is closed here (step 5), so its API refuses these passwords. Its seeded accounts
are `ada@geonity.invalid`, `rosa@` and `admin@`. To reach one, sign in through the Broker with the
same email address, and accept the link that Geonity offers.

This is the state before the Cutover. At the Cutover, the form starts to refuse these accounts. Then
the person who has each account signs in to it through the Broker, with the email address of that
account, as the same Person (ADR-0027).

### 8. Mail nobody outside this machine can receive

At http://lostatnight.localhost:8080/accounts/password/reset/, ask for a password reset for
`volunteer1@lostatnight.invalid`, one of the seeded accounts.

The message is at http://mail.localhost:8080. The link in it contains `lostatnight.localhost:8080`,
the hostname that the proxy serves. The reason is that django-allauth builds the link from the
request, and not from the `Site` row. The `Site` row still contains `localhost:8000`.

LostAtNight has closed registration, so this step uses a password reset to show the link. Some
applications still have open registration. They keep email verification mandatory, as production
does. So a registration there stops at `/accounts/confirm-email/` until somebody reads the message.

Nothing in the composition can deliver a message to a real email address.

### 9. The two applications, as the Broker knows them

Open https://broker.localtest.me:8443/admin/ and sign in with `admin` / `admin`. In the realm
`citsci`, open Clients. The list shows **lostatnight** and **geonity**, beside the clients of the
Brokered Apps outside the composition. The redirect URI of LostAtNight is the one page where its
own library serves the callback: `/accounts/oidc/ibercivis/login/callback/`. The redirect URI of
Geonity is the one page of its web app that receives a code: `/auth/ibercivis/callback`.

### 10. Google and GitHub, with real credentials

This is the one step that needs a value that `.env` cannot contain. Copy
[`.env.example`](../.env.example) to `.env.local`. Uncomment the client ids and secrets, and fill in
the client ids and secrets that Google and GitHub issued for the Broker. Then run `pnpm apps:reset`.
The client at Google must list
`https://broker.localtest.me:8443/realms/citsci/broker/google/endpoint` as an authorized redirect
URI. If you uncomment a line and leave it empty, that button breaks, so leave the line commented.
Without these values, both buttons send you to Google or GitHub with `client_id=not-configured`, and
the Identity Source refuses you there.

Each bullet below is a new sign-in at the Broker, so use a new private window for each one, as in
step 3.

- **Google**: choose **Google** on the sign-in page of the Broker, and sign in with a real Google
  account. You come back with a Person Identifier, as in step 2. Step 4 shows the Person with a
  Google Identity and a confirmed email address.
- **GitHub, with an email address that no Person has**: choose **GitHub**, and sign in with a GitHub
  account whose primary email address no Person has. If GitHub verified that address, you come back
  with a Person Identifier. If GitHub did not verify it, the Broker asks for an email address and
  sends a link to the mail catcher (step 8). The Broker signs you in only after you follow that
  link.
- **GitHub, with the email address that Google used**: if GitHub verified that address, you come
  back as the Person that the Google sign-in created. Nothing asks you a question on the way. If
  GitHub did not verify it, the Broker shows the page "verify your email" and waits. It sends a
  message to the email address that this Person already has. When you follow the link, the Broker
  joins the two Identities. The Broker writes nothing until you follow the link (`issue #149`).
- **What the imitation replaces**: `tests/github-source.test.ts` checks these two bullets against an
  imitation of GitHub, which the Mock Identity Source serves. Do them by hand with a real GitHub
  account to find out whether GitHub still answers `/user/emails` in the same way as the imitation.

**TODO — nobody has decided yet where this step goes in `testing`.** `pnpm apps:reset` deletes the
data of the whole composition. So this step deletes the Persons, the Identities and the mail that
steps 2 to 8 created, and then it refers back to all three. In `demo`, this problem does not exist:
the credentials are in `.env.local` before the first `apps:up`, so no reset is necessary.

## What does not work yet, on purpose

- **Signing out of one application leaves the others signed in.** ADR-0025 gives the reason.
- **Maps are blank.** They need a Mapbox token, and nobody has one locally. This is decided:
  [`local-development.md`](local-development.md) tells you not to spend a minute on it.

## While you are in there

```sh
pnpm apps:logs <service>   # without one, all of them
pnpm apps:down             # stops, keeps the data
pnpm apps:reset            # throws the data away and comes back up
```

A 502 at a URL means that the application is not running, and its logs give the reason. If port 8080
is already in use, the Broker-only stack is still running: run `docker compose down`.