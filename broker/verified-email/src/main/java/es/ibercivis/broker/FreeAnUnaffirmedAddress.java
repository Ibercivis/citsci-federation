package es.ibercivis.broker;

import java.util.List;
import org.keycloak.Config;
import org.keycloak.authentication.AuthenticationFlowContext;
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
 * Takes the address off the Person holding it when nobody affirmed it, and
 * restarts the first broker login flow so that the arrival whose own source
 * did affirm it becomes a Person of its own at that address.
 *
 * <p>Why the restart rather than a Person created here, what the listener is
 * for, and what a failed restart leaves behind:
 * {@code docs/notes/2026-12-02-resetflow-restarts-the-first-broker-login-flow-onto-a-freed-address.md}.
 * Why the address is what moves rather than the join being refused: ADR-0004.
 */
public class FreeAnUnaffirmedAddress
    extends AbstractIdpAuthenticator implements AuthenticatorFactory {

  public static final String PROVIDER_ID = "citsci-free-an-unaffirmed-address";

  @Override
  protected void authenticateImpl(
      AuthenticationFlowContext context,
      SerializedBrokeredIdentityContext serializedCtx,
      BrokeredIdentityContext brokerContext) {
    if (UnverifiedEmailCondition.nobodyAffirmedTheAddress(context)) {
      // The mail subflow's arrival: docs/broker/verified-email.md, "The address
      // does not move to these arrivals".
      context.success();
      return;
    }

    UserModel holder =
        getExistingUser(
            context.getSession(),
            context.getRealm(),
            context.getAuthenticationSession());
    if (holder.isEmailVerified()) {
      // Affirmed by the holder's own source or by the Broker's mail: an
      // ordinary join.
      context.success();
      return;
    }

    WithholdUnverifiedEmail.takeTheAddressOff(holder);
    // docs/broker/verified-email.md, "no session outlives an affirmed address"
    // (issue #255).
    EndSessionsOfAnUnaffirmedAddress.endEverySession(
        context.getSession(), context.getRealm(), holder);

    // The listener puts back the brokered context that resetFlow clears.
    // Without it the restart fails on "Invalid username or password"; saving
    // it after this call is too early. Both are measured in the resetFlow note
    // named above.
    context.resetFlow(
        () ->
            serializedCtx.saveToAuthenticationSession(
                context.getAuthenticationSession(), BROKERED_CONTEXT_NOTE));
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
    // Shows no page, so nothing is ever submitted to it.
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
    return "Free an address the Person holding it never affirmed";
  }

  /** Shown in the admin console, to readers who do not know our ADRs. */
  @Override
  public String getHelpText() {
    return "Takes the email address off the Person who holds it when nobody"
        + " verified it, and starts this flow again so that the arriving"
        + " Identity, whose own source did verify the address, becomes a Person"
        + " of its own there. Without this, a registration nobody confirmed"
        + " absorbs the genuine holder of the address.";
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
