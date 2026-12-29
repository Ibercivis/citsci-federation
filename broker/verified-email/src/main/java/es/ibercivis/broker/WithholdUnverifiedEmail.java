package es.ibercivis.broker;

import java.util.List;
import org.keycloak.Config;
import org.keycloak.authentication.AuthenticationFlowContext;
import org.keycloak.authentication.AuthenticationFlowError;
import org.keycloak.authentication.Authenticator;
import org.keycloak.authentication.AuthenticatorFactory;
import org.keycloak.authentication.authenticators.broker.AbstractIdpAuthenticator;
import org.keycloak.authentication.authenticators.broker.util.SerializedBrokeredIdentityContext;
import org.keycloak.broker.provider.AbstractIdentityProvider;
import org.keycloak.broker.provider.BrokeredIdentityContext;
import org.keycloak.models.AuthenticationExecutionModel.Requirement;
import org.keycloak.models.KeycloakSession;
import org.keycloak.models.KeycloakSessionFactory;
import org.keycloak.models.RealmModel;
import org.keycloak.models.UserModel;
import org.keycloak.provider.ProviderConfigProperty;

/**
 * Takes the address off a Person just created for an Identity whose source did
 * not affirm it: docs/broker/verified-email.md, "no Person keeps an address
 * nobody affirmed".
 *
 * <p>Runs in the request that creates the Person, so nothing committed has that
 * address. Before you change it, read
 * {@code docs/notes/2026-11-20-withholding-an-unaffirmed-address.md}.
 */
public class WithholdUnverifiedEmail
    extends AbstractIdpAuthenticator implements AuthenticatorFactory {

  public static final String PROVIDER_ID = "citsci-withhold-unverified-email";

  /**
   * Not {@code VERIFY_EMAIL}: it confirms an address the Person already has,
   * and Keycloak skips it for a Person with none. {@code UPDATE_EMAIL} writes
   * nothing until the Person follows the link in the mail.
   */
  private static final UserModel.RequiredAction ASK_FOR_AN_ADDRESS =
      UserModel.RequiredAction.UPDATE_EMAIL;

  @Override
  protected void authenticateImpl(
      AuthenticationFlowContext context,
      SerializedBrokeredIdentityContext serializedCtx,
      BrokeredIdentityContext brokerContext) {
    if (!Boolean.parseBoolean(
        context
            .getAuthenticationSession()
            .getAuthNote(AbstractIdentityProvider.BROKER_REGISTERED_NEW_USER))) {
      // Joined to a Person who already existed: they keep their address.
      context.success();
      return;
    }

    UserModel person = context.getUser();
    if (person == null) {
      // The note says somebody was created: fail rather than keep the address.
      context.failure(AuthenticationFlowError.INTERNAL_ERROR);
      return;
    }

    takeTheAddressOff(person);

    // The next request writes the Person again from the brokered context.
    serializedCtx.setEmail(null);
    serializedCtx.saveToAuthenticationSession(
        context.getAuthenticationSession(), BROKERED_CONTEXT_NOTE);

    context.success();
  }

  /**
   * The username goes too, because the next arrival also matches on it. The
   * verdict goes because a token refresh reads it even with no address
   * (issue #255).
   */
  static void takeTheAddressOff(UserModel person) {
    person.setUsername(person.getId());
    person.setEmail(null);
    person.setEmailVerified(false);
    person.addRequiredAction(ASK_FOR_AN_ADDRESS);
  }

  @Override
  public boolean requiresUser() {
    return false;
  }

  @Override
  public boolean configuredFor(
      KeycloakSession session, RealmModel realm, UserModel user) {
    return true;
  }

  @Override
  protected void actionImpl(
      AuthenticationFlowContext context,
      SerializedBrokeredIdentityContext serializedCtx,
      BrokeredIdentityContext brokerContext) {
  }

  @Override
  public Authenticator create(KeycloakSession session) {
    return this;
  }

  @Override
  public String getId() {
    return PROVIDER_ID;
  }

  @Override
  public String getDisplayType() {
    return "Withhold an address the Identity's source did not verify";
  }

  @Override
  public String getHelpText() {
    return "Takes the email address off the Person just created for this"
        + " Identity, and asks them for one the Broker confirms by mail. A"
        + " Person holding an address nobody verified would be joined to by"
        + " the next Identity arriving at it.";
  }

  @Override
  public String getReferenceCategory() {
    return null;
  }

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
