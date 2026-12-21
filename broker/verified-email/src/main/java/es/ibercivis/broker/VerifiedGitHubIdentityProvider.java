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
 * Keycloak's GitHub provider, made to say whether GitHub verified the address
 * it hands over.
 *
 * <p>GitHub sends no {@code email_verified}: its verdict is the
 * {@code verified} field of {@code /user/emails}, which the superclass never
 * reads. On a trusted source every address would then count as confirmed
 * (ADR-0004).
 */
public class VerifiedGitHubIdentityProvider extends GitHubIdentityProvider {

  /**
   * Says why a list could not be read. Its only other symptom is every GitHub
   * arrival being mailed, which a wrong {@code apiUrl} or a token without
   * {@code user:email} also causes. The address is never logged: it is
   * personal data.
   */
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
   * A verdict that cannot be read back does not fall to Keycloak's default,
   * which on a trusted source stores the address verified. The create path
   * reads a context carried through the authentication session, where the
   * verdict can come back as text.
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
