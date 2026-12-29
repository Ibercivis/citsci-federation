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
 * Takes an address nobody affirmed off its holder, and restarts the flow so
 * that the arrival whose source affirmed it becomes a new Person (ADR-0004).
 *
 * <p>Before you change it, read
 * {@code docs/notes/2026-12-02-resetflow-restarts-the-first-broker-login-flow-onto-a-freed-address.md}.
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
      // docs/broker/verified-email.md, "The address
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
      context.success();
      return;
    }

    WithholdUnverifiedEmail.takeTheAddressOff(holder);
    EndSessionsOfAnUnaffirmedAddress.endEverySession(
        context.getSession(), context.getRealm(), holder);

    // resetFlow clears the brokered context, and only its listener can put that
    // back. Without it, the restart fails on "Invalid username or password".
    context.resetFlow(
        () ->
            serializedCtx.saveToAuthenticationSession(
                context.getAuthenticationSession(), BROKERED_CONTEXT_NOTE));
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
    return "Free an address the Person holding it never affirmed";
  }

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
