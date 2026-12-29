package es.ibercivis.broker;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.keycloak.Config;
import org.keycloak.authentication.AuthenticationFlowContext;
import org.keycloak.authentication.Authenticator;
import org.keycloak.authentication.AuthenticatorFactory;
import org.keycloak.authentication.FlowStatus;
import org.keycloak.authentication.authenticators.broker.IdpEmailVerificationAuthenticator;
import org.keycloak.authentication.authenticators.broker.util.SerializedBrokeredIdentityContext;
import org.keycloak.broker.provider.BrokeredIdentityContext;
import org.keycloak.models.AuthenticationExecutionModel.Requirement;
import org.keycloak.models.KeycloakSession;
import org.keycloak.models.KeycloakSessionFactory;
import org.keycloak.models.RealmModel;
import org.keycloak.models.UserModel;
import org.keycloak.provider.ProviderConfigProperty;
import org.keycloak.representations.IDToken;
import org.keycloak.sessions.AuthenticationSessionModel;

/**
 * Keycloak's {@code idp-email-verification}, which also mails an address typed
 * on the review page: docs/broker/verified-email.md, "declines to mail an
 * address changed" (issue #182).
 */
public class ConfirmAddressByMail
    extends IdpEmailVerificationAuthenticator implements AuthenticatorFactory {

  public static final String PROVIDER_ID = "citsci-confirm-address-by-mail";

  /**
   * The superclass mails nothing while a review-page note is set, so both come
   * off. They go back while the mail is unanswered: without them, the next
   * execution counts the typed address as the one that the source affirmed.
   * After the answer they stay off, because {@code idp-auto-link} refuses to
   * join while one is set.
   */
  @Override
  protected void authenticateImpl(
      AuthenticationFlowContext context,
      SerializedBrokeredIdentityContext serializedCtx,
      BrokeredIdentityContext brokerContext) {
    AuthenticationSessionModel authSession = context.getAuthenticationSession();
    boolean answered = theMailHasBeenAnswered(authSession, brokerContext);
    Map<String, String> held = new LinkedHashMap<>();
    for (String note : ReviewPageNotes.BOTH) {
      String value = authSession.getAuthNote(note);
      if (value != null) {
        held.put(note, value);
      }
      authSession.removeAuthNote(note);
    }
    boolean joins = false;
    try {
      super.authenticateImpl(context, serializedCtx, brokerContext);
      joins = answered && context.getStatus() == FlowStatus.SUCCESS;
    } finally {
      if (!joins) {
        held.forEach(authSession::setAuthNote);
      }
    }
    if (joins) {
      affirmTheAddressAndClearWhatWasPending(context.getUser());
      recordThatTheAddressIsAffirmed(authSession, brokerContext);
    }
  }

  /** {@code idp-auto-link} reads this when the source has no {@code trustEmail}. */
  private static void recordThatTheAddressIsAffirmed(
      AuthenticationSessionModel authSession,
      BrokeredIdentityContext brokerContext) {
    brokerContext.getContextData().put(IDToken.EMAIL_VERIFIED, true);
    SerializedBrokeredIdentityContext.serialize(brokerContext)
        .saveToAuthenticationSession(authSession, BROKERED_CONTEXT_NOTE);
  }

  /**
   * The superclass's own condition for the join. It compares the username
   * because an authentication session can outlive one arrival.
   */
  private static boolean theMailHasBeenAnswered(
      AuthenticationSessionModel authSession,
      BrokeredIdentityContext brokerContext) {
    return Objects.equals(
        authSession.getAuthNote(VERIFY_ACCOUNT_IDP_USERNAME),
        brokerContext.getUsername());
  }

  /**
   * Why every pending action goes: docs/broker/verified-email.md, "What would
   * change this rule" (issue #316).
   *
   * <p>Sets the verdict, because Keycloak adds {@code VERIFY_EMAIL} again at
   * each sign-in while the address is unaffirmed.
   */
  private static void affirmTheAddressAndClearWhatWasPending(UserModel holder) {
    if (holder.isEmailVerified()) {
      return;
    }

    holder.setEmailVerified(true);
    // toList() first: nothing promises the stream survives writes to its source.
    holder
        .getRequiredActionsStream()
        .toList()
        .forEach(holder::removeRequiredAction);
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
    return "Confirm this address by mail, whoever named it";
  }

  @Override
  public String getHelpText() {
    return "Mails the address this Identity is arriving at and joins it to the"
        + " Person holding that address when the link is followed. Keycloak's"
        + " own version of this skips the mail when the address was changed on"
        + " the review page, which leaves an arrival with nowhere to go.";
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
  public boolean configuredFor(
      KeycloakSession session, RealmModel realm, UserModel user) {
    return true;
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
