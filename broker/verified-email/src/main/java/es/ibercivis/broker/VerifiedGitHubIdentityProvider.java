package es.ibercivis.broker;

import com.fasterxml.jackson.databind.JsonNode;
import org.jboss.logging.Logger;
import org.keycloak.broker.oidc.OAuth2IdentityProviderConfig;
import org.keycloak.broker.provider.BrokeredIdentityContext;
import org.keycloak.http.simple.SimpleHttp;
import org.keycloak.http.simple.SimpleHttpResponse;
import org.keycloak.models.KeycloakSession;
import org.keycloak.models.UserModel;
import org.keycloak.representations.IDToken;
import org.keycloak.social.github.GitHubIdentityProvider;

/**
 * Keycloak's GitHub provider, which also reads whether GitHub verified the
 * address: docs/broker/identity-sources.md, "GitHub through a provider of
 * ours".
 */
public class VerifiedGitHubIdentityProvider extends GitHubIdentityProvider {

  /** Never logs the address: it is personal data. */
  private static final Logger LOG = Logger.getLogger(VerifiedGitHubIdentityProvider.class);

  public VerifiedGitHubIdentityProvider(
      KeycloakSession session, OAuth2IdentityProviderConfig config) {
    super(session, config);
  }

  @Override
  protected BrokeredIdentityContext doGetFederatedIdentity(String accessToken) {
    BrokeredIdentityContext arrival = super.doGetFederatedIdentity(accessToken);
    arrival
        .getContextData()
        .put(IDToken.EMAIL_VERIFIED, verifiedAtGitHub(accessToken, arrival.getEmail()));
    return arrival;
  }

  private boolean verifiedAtGitHub(String accessToken, String address) {
    if (address == null) {
      return false;
    }
    String emailUrl = getConfig().getConfig().get(EMAIL_URL_KEY);
    try (SimpleHttpResponse response =
        SimpleHttp.create(session)
            .doGet(emailUrl)
            .header("Authorization", "Bearer " + accessToken)
            .header("Accept", "application/json")
            .asResponse()) {
      if (response.getStatus() != 200) {
        LOG.warnf(
            "GitHub's email list at %s answered %d, so the address counts as unverified.",
            emailUrl, response.getStatus());
        return false;
      }
      for (JsonNode entry : response.asJson()) {
        if (address.equalsIgnoreCase(entry.path("email").asText())) {
          return entry.path("verified").asBoolean(false);
        }
      }
      return false;
    } catch (Exception unreadable) {
      LOG.warnf(
          unreadable,
          "GitHub's email list at %s could not be read, so the address counts as unverified.",
          emailUrl);
      return false;
    }
  }

  /**
   * Keycloak's default stores the address of a trusted source as verified when
   * it cannot read the verdict, and the authentication session can return the
   * verdict as text.
   */
  @Override
  protected void setEmailVerified(UserModel user, BrokeredIdentityContext context) {
    if (!getConfig().isTrustEmail()) {
      super.setEmailVerified(user, context);
      return;
    }
    user.setEmailVerified(
        UnverifiedEmailCondition.saysVerified(
            context.getContextData().get(IDToken.EMAIL_VERIFIED)));
  }
}
