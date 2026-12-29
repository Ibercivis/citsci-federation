package es.ibercivis.broker;

import org.keycloak.broker.oidc.OAuth2IdentityProviderConfig;
import org.keycloak.models.IdentityProviderModel;
import org.keycloak.models.KeycloakSession;
import org.keycloak.social.github.GitHubIdentityProvider;
import org.keycloak.social.github.GitHubIdentityProviderFactory;

/**
 * Takes Keycloak's own id for GitHub: docs/broker/identity-sources.md, "The
 * login theme draws GitHub's mark only for that id" (issue #225).
 */
public class VerifiedGitHubIdentityProviderFactory extends GitHubIdentityProviderFactory {

  public static final String PROVIDER_ID = "github";

  @Override
  public String getName() {
    return "GitHub, verified addresses only";
  }

  @Override
  public GitHubIdentityProvider create(KeycloakSession session, IdentityProviderModel model) {
    return new VerifiedGitHubIdentityProvider(session, new OAuth2IdentityProviderConfig(model));
  }

  /**
   * Above the stock factory's 0, which decides who answers to "github":
   * {@code docs/notes/2026-11-25-two-provider-factories-under-one-id.md}.
   */
  @Override
  public int order() {
    return 1;
  }

  @Override
  public String getId() {
    return PROVIDER_ID;
  }
}
