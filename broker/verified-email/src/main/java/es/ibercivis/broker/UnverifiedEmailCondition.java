package es.ibercivis.broker;

import java.util.List;
import org.keycloak.Config;
import org.keycloak.authentication.AuthenticationFlowContext;
import org.keycloak.authentication.authenticators.broker.AbstractIdpAuthenticator;
import org.keycloak.authentication.authenticators.broker.util.SerializedBrokeredIdentityContext;
import org.keycloak.authentication.authenticators.conditional.ConditionalAuthenticator;
import org.keycloak.authentication.authenticators.conditional.ConditionalAuthenticatorFactory;
import org.keycloak.broker.provider.BrokeredIdentityContext;
import org.keycloak.models.AuthenticationExecutionModel.Requirement;
import org.keycloak.models.KeycloakSession;
import org.keycloak.models.KeycloakSessionFactory;
import org.keycloak.models.RealmModel;
import org.keycloak.models.UserModel;
import org.keycloak.provider.ProviderConfigProperty;
import org.keycloak.representations.IDToken;

/**
 * True when no source affirmed the address of the arriving Identity (ADR-0004).
 * Anything it cannot establish counts as unaffirmed.
 *
 * <p>No condition of Keycloak can replace it:
 * {@code docs/notes/conditional-subflow-and-brokered-email-verified.md}.
 */
public class UnverifiedEmailCondition
    implements ConditionalAuthenticator, ConditionalAuthenticatorFactory {

  public static final String PROVIDER_ID = "citsci-condition-unverified-email";

  @Override
  public boolean matchCondition(AuthenticationFlowContext context) {
    return nobodyAffirmedTheAddress(context);
  }

  static boolean nobodyAffirmedTheAddress(AuthenticationFlowContext context) {
    SerializedBrokeredIdentityContext serialized =
        SerializedBrokeredIdentityContext.readFromAuthenticationSession(
            context.getAuthenticationSession(),
            AbstractIdpAuthenticator.BROKERED_CONTEXT_NOTE);
    if (serialized == null) {
      return true;
    }
    if (Boolean.parseBoolean(
        context
            .getAuthenticationSession()
            .getAuthNote(ReviewPageNotes.ADDRESS_CHANGED))) {
      // The source affirmed the address before this change (issue #182).
      return true;
    }
    BrokeredIdentityContext arrival =
        serialized.deserialize(context.getSession(), context.getAuthenticationSession());
    return !affirmedByItsSource(arrival);
  }

  private static boolean affirmedByItsSource(BrokeredIdentityContext arrival) {
    if (!arrival.getIdpConfig().isTrustEmail()) {
      return false;
    }
    return saysVerified(arrival.getContextData().get(IDToken.EMAIL_VERIFIED));
  }

  static boolean saysVerified(Object claim) {
    if (claim instanceof Boolean affirmed) {
      return affirmed;
    }
    // The authentication session can return it as text.
    return claim != null && Boolean.parseBoolean(claim.toString());
  }

  /** The flow has no user yet, and a condition that needs one throws. */
  @Override
  public boolean requiresUser() {
    return false;
  }

  @Override
  public void action(AuthenticationFlowContext context) {
  }

  @Override
  public void setRequiredActions(
      KeycloakSession session, RealmModel realm, UserModel user) {
  }

  @Override
  public ConditionalAuthenticator getSingleton() {
    return this;
  }

  @Override
  public String getId() {
    return PROVIDER_ID;
  }

  @Override
  public String getDisplayType() {
    return "Condition - the Identity arrives without a Verified Email";
  }

  @Override
  public String getHelpText() {
    return "True when the email address this Identity arrives with was not"
        + " verified by the Identity Source it came from, when that source is"
        + " not trusted to verify addresses, or when the address was changed on"
        + " the review page rather than sent by the source. Such an address"
        + " must not reach a Person who already holds it.";
  }

  /** A setting here would be a way to switch the rule off from the admin console. */
  @Override
  public boolean isConfigurable() {
    return false;
  }

  @Override
  public List<ProviderConfigProperty> getConfigProperties() {
    return List.of();
  }

  @Override
  public Requirement[] getRequirementChoices() {
    return new Requirement[] {Requirement.REQUIRED, Requirement.DISABLED};
  }

  @Override
  public boolean isUserSetupAllowed() {
    return false;
  }

  @Override
  public void init(Config.Scope config) {
  }

  @Override
  public void postInit(KeycloakSessionFactory factory) {
  }

  @Override
  public void close() {
  }
}
