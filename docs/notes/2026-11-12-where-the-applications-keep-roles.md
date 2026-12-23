<!-- Research note, not a decision. The five applications were read in November 2026, and ADR-0011
     recorded the result on 12 November. That reading did not record its commits. The use of groups
     and model permissions was searched again on 23 December 2026, on the `federation` branch of
     each repository: `gdalface` 807353d, `citsci-api` e1ed3fd, `OpenRed` 917b251, `citscisort`
     903d053 and `refactored_platform` 6dd1808. -->

# Where the five applications keep their roles

**Verdict.** Every scope in every application is an object inside that application, and no scope
covers two applications. The staff flag is the only role that the five share, and it means something
different in each one. No application builds its roles on Django groups or model permissions. This is
the evidence for ADR-0003.

**Read on only if** you want to add a role or membership claim to the Broker, or somebody says that a
scope now covers several applications.

`2026-12-09-statistics-and-administration-panels.md` gives the roles of each application in detail,
with the file and line of each check. This note gives only what the five have in common.

- **Scopes.** Geonity has creators and administrators of a project. The Observatorio has a creator and
  editors for each entry. LostAtNight has team owners. In CitSciSort, whoever opened a debate can
  close it. OpenRed has no scoped role. The nearest thing to a wider scope is the country manager of
  the Observatorio: the scope is a country, but it opens only the projects of that application.
- **The staff flag.** In OpenRed, `is_staff` opens nothing in the API. In the Observatorio, the same
  flag opens the moderation of everything. The other three are between these two.
- **Between an ordinary account and the staff flag**, no application has a role that covers the whole
  application. So a membership at the Broker could be mapped only to the staff flag.
- **Groups and model permissions.** The December search found one check of a model permission in the
  code of the applications: the admin of Geonity asks for `auth.change_user` in `users/admin.py`. The
  Django admin itself also uses model permissions.
- **`Project`.** Geonity, OpenRed and the Observatorio each have an entity with this name, and the
  three are unrelated.
