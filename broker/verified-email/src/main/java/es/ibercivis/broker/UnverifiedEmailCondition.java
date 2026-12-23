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

/**
 * True when the Identity arriving from an Identity Source does <em>not</em>
 * carry an address that source affirmed. Anything it cannot establish counts
 * as unaffirmed. Why the join needs this: ADR-0004.
 *
 * <p>No condition Keycloak ships can replace it:
 * {@code docs/notes/conditional-subflow-and-brokered-email-verified.md}.
 */
public class UnverifiedEmailCondition
    implements ConditionalAuthenticator, ConditionalAuthenticatorFactory {

  public static final String PROVIDER_ID = "citsci-condition-unverified-email";

  /**
   * The key under which {@code OIDCIdentityProvider} puts the source's
   * {@code email_verified} in the brokered context. No public API promises it,
   * so the image is pinned (broker/Dockerfile) and
   * {@code tests/verified-email-join.test.ts} drives a real sign-in: if the key
   * moves, every arrival reads as unaffirmed.
   */
  private static final String EMAIL_VERIFIED = "email_verified";

  @Override
  public boolean matchCondition(AuthenticationFlowContext context) {
    return nobodyAffirmedTheAddress(context);
  }

  /** Also read by {@link FreeAnUnaffirmedAddress}: one meaning of "affirmed" for both. */
  static boolean nobodyAffirmedTheAddress(AuthenticationFlowContext context) {
    SerializedBrokeredIdentityContext serialized =
        SerializedBrokeredIdentityContext.readFromAuthenticationSession(
            context.getAuthenticationSession(),
            AbstractIdpAuthenticator.BROKERED_CONTEXT_NOTE);
    if (serialized == null) {
      // No brokered context: nothing affirmed the address.
      return true;
    }
    if (Boolean.parseBoolean(
        context
            .getAuthenticationSession()
            .getAuthNote(ReviewPageNotes.ADDRESS_CHANGED))) {
      // Changed on the review page: its source affirmed another address (issue #182).
      // The address note only: this realm never shows the username (ADR-0005).
      // If Keycloak renames the note, this check fails open: see ReviewPageNotes.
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
    return saysVerified(arrival.getContextData().get(EMAIL_VERIFIED));
  }

  /**
   * Also read by {@link VerifiedGitHubIdentityProvider}: the join and the
   * create read the verdict the same way.
   */
  static boolean saysVerified(Object claim) {
    if (claim instanceof Boolean affirmed) {
      return affirmed;
    }
    // The authentication session carries it as text. Absent is not verified.
    return claim != null && Boolean.parseBoolean(claim.toString());
  }

  /**
   * False: before the join there is no user in the flow, and a condition that
   * needs one throws there, as {@code conditional-user-attribute} does.
   */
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

  /** Shown in the admin console, to readers who do not know our ADRs. */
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
