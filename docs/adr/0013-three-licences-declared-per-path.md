# The code is EUPL-1.2, the documentation CC BY 4.0, and the Keycloak plugin Apache-2.0

Each file that we write has exactly one of three licences. A file from another project, such as a
font, keeps its own. So does a changed copy of one: `broker/theme/ibercivis/login/login.ftl` comes
from Keycloak and stays under Apache-2.0. `REUSE.toml` declares the licence of every file. The code
is under the **EUPL-1.2**, the licence that Ibercivis chooses most often for its own work. It is
copyleft, so an improvement to the code that we publish stays published. The documentation is under
**CC BY 4.0**, because we want other organisations to copy the identity model into their own
proposals, and this licence asks them only for credit. No grant sets the licence today: this is our
choice, and a funding agreement that sets one would change it.

The OpenID Federation plugin for Keycloak does not exist yet. It will be under **Apache-2.0**,
because we will move it to a project of its own, and the projects around Keycloak use that licence.
They cannot accept a copyleft plugin. The move keeps the git history of the plugin, so its directory
has its own `LICENSE` and `REUSE.toml` from its first commit. Code can be copied from the plugin
into the rest of this repository, never the other way: EUPL-1.2 code would bind the plugin.

## Considered Options

- **Apache-2.0 for all the code.** Rejected: it gives up copyleft, and nothing requires that.
- **CC BY-SA 4.0 for the documentation.** Rejected: an organisation that adapts the model would have
  to share its adaptation under the same licence, and that is a reason not to adopt the model.
