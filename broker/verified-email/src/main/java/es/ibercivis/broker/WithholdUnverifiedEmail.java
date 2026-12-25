package es.ibercivis.broker;

import java.util.List;
import org.keycloak.Config;
import org.keycloak.authentication.AuthenticationFlowContext;
import org.keycloak.authentication.AuthenticationFlowError;
import org.keycloak.authentication.Authenticator;
import org.keycloak.authentication.AuthenticatorFactory;
import org.keycloak.authentication.authenticators.broker.AbstractIdpAuthenticator;
import org.keycloak.authentication.authenticators.broker.util.SerializedBrokeredIdentityContext;
import org.keycloak.broker.provider.BrokeredIdentityContext;
import org.keycloak.models.AuthenticationExecutionModel.Requirement;
import org.keycloak.models.KeycloakSession;
import org.keycloak.models.KeycloakSessionFactory;
import org.keycloak.models.RealmModel;
import org.keycloak.models.UserModel;
import org.keycloak.provider.ProviderConfigProperty;

/**
 * Takes the email address off a Person the Broker has just created for an
 * Identity whose source did not affirm it, and has the Broker ask for an
 * address and confirm it by mail instead.
 *
 * <p>Same request as the create, so no committed Person holds an address
 * nobody affirmed (ADR-0004).
 *
 * <p>Why the rule exists: docs/broker/verified-email.md, "no Person keeps an
 * address nobody affirmed". What was measured to arrive at this shape, what it
 * leaves open, and the first thing to read before changing any of it:
 * {@code docs/notes/2026-11-20-withholding-an-unaffirmed-address.md}.
 */
public class WithholdUnverifiedEmail
    extends AbstractIdpAuthenticator implements AuthenticatorFactory {

  public static final String PROVIDER_ID = "citsci-withhold-unverified-email";

  /**
   * The note {@code idp-create-user-if-unique} leaves when it has just made the
   * Person in this flow. No public API promises it, so the image is pinned
   * (broker/Dockerfile) and {@code tests/verified-email-join.test.ts} drives a
   * real sign-in: if it is renamed, this finds nothing and an address is kept.
   */
  private static final String REGISTERED_BY_THIS_FLOW = "BROKER_REGISTERED_NEW_USER";

  /**
   * What the Broker asks a Person with no address for. It writes nothing until
   * the link it mails is followed. {@code VERIFY_EMAIL} cannot do that: it
   * confirms an address the Person already holds. Keycloak also skips the
   * {@code VERIFY_EMAIL} trigger for a Person with no address and for one
   * already asked to update it.
   */
  private static final UserModel.RequiredAction ASK_FOR_AN_ADDRESS =
      UserModel.RequiredAction.UPDATE_EMAIL;

  @Override
  protected void authenticateImpl(
      AuthenticationFlowContext context,
      SerializedBrokeredIdentityContext serializedCtx,
      BrokeredIdentityContext brokerContext) {
    if (!Boolean.parseBoolean(
        context.getAuthenticationSession().getAuthNote(REGISTERED_BY_THIS_FLOW))) {
      // Joined a Person who was already there (after the mail, issue #149):
      // they keep their address.
      context.success();
      return;
    }

    UserModel person = context.getUser();
    if (person == null) {
      // The two facts contradict each other: fail rather than leave the
      // address on someone.
      context.failure(AuthenticationFlowError.INTERNAL_ERROR);
      return;
    }

    takeTheAddressOff(person);

    // And out of the brokered context, because the request after this one
    // writes the Person again from it.
    serializedCtx.setEmail(null);
    serializedCtx.saveToAuthenticationSession(
        context.getAuthenticationSession(), BROKERED_CONTEXT_NOTE);

    context.success();
  }

  /**
   * Leaves a Person holding no address, asked for one the Broker will confirm.
   *
   * <p>The username goes too, because the next arrival is matched on it as
   * well ({@code docs/notes/2026-11-20-withholding-an-unaffirmed-address.md}).
   * The verdict goes because a refresh reads it apart from the address:
   * docs/broker/verified-email.md, "no session outlives an affirmed address"
   * (issue #255).
   */
  static void takeTheAddressOff(UserModel person) {
    person.setUsername(person.getId());
    person.setEmail(null);
    person.setEmailVerified(false);
    person.addRequiredAction(ASK_FOR_AN_ADDRESS);
  }

  /** False: on the first broker login flow Keycloak has nobody to look up. */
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
    // Shows no page; Keycloak's own required action asks for the address
    // after the flow.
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

  /** Shown in the admin console, to readers who do not know our ADRs. */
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
