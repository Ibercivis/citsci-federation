package es.ibercivis.broker;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.keycloak.Config;
import org.keycloak.authentication.AuthenticationFlowContext;
import org.keycloak.authentication.Authenticator;
import org.keycloak.authentication.AuthenticatorFactory;
import org.keycloak.authentication.authenticators.broker.IdpEmailVerificationAuthenticator;
import org.keycloak.authentication.authenticators.broker.util.SerializedBrokeredIdentityContext;
import org.keycloak.broker.provider.BrokeredIdentityContext;
import org.keycloak.models.AuthenticationExecutionModel.Requirement;
import org.keycloak.models.KeycloakSession;
import org.keycloak.models.KeycloakSessionFactory;
import org.keycloak.models.RealmModel;
import org.keycloak.models.UserModel;
import org.keycloak.provider.ProviderConfigProperty;
import org.keycloak.sessions.AuthenticationSessionModel;

/**
 * Keycloak's {@code idp-email-verification}, mailing an address the arrival
 * typed on the review page as well as one its source sent.
 *
 * <p>Unlike the stock authenticator, it also mails when the address was
 * changed on the review page (issue #182): docs/broker/verified-email.md,
 * "declines to mail an address changed".
 */
public class ConfirmAddressByMail
    extends IdpEmailVerificationAuthenticator implements AuthenticatorFactory {

  public static final String PROVIDER_ID = "citsci-confirm-address-by-mail";

  /**
   * Keycloak's mail declines to send while either review-page note is set, so
   * both come off for its decision. They go back after, because
   * {@code AbstractIdentityProvider.updateEmail} reads one to decide whether
   * the address counts as verified. Why a lost note is silent:
   * {@code ReviewPageNotes}.
   */
  @Override
  protected void authenticateImpl(
      AuthenticationFlowContext context,
      SerializedBrokeredIdentityContext serializedCtx,
      BrokeredIdentityContext brokerContext) {
    AuthenticationSessionModel authSession = context.getAuthenticationSession();
    if (theMailHasBeenAnswered(authSession, brokerContext)) {
      affirmTheAddressAndClearWhatWasPending(
          getExistingUser(context.getSession(), context.getRealm(), authSession));
    }
    Map<String, String> held = new LinkedHashMap<>();
    for (String note : ReviewPageNotes.BOTH) {
      String value = authSession.getAuthNote(note);
      if (value != null) {
        held.put(note, value);
      }
      authSession.removeAuthNote(note);
    }
    try {
      super.authenticateImpl(context, serializedCtx, brokerContext);
    } finally {
      held.forEach(authSession::setAuthNote);
    }
  }

  /**
   * The action token handler leaves this note and resumes the flow, so this
   * authenticator runs a second time and takes the branch that joins. The
   * comparison is the superclass's own, so it is that branch's condition and
   * not a second idea of it: Keycloak writes the note for whichever Identity
   * the token names, and an authentication session can outlive one arrival.
   */
  private static boolean theMailHasBeenAnswered(
      AuthenticationSessionModel authSession,
      BrokeredIdentityContext brokerContext) {
    return Objects.equals(
        authSession.getAuthNote(VERIFY_ACCOUNT_IDP_USERNAME),
        brokerContext.getUsername());
  }

  /**
   * When this rule is wrong: docs/broker/verified-email.md, "Why every pending
   * action goes" (issue #316).
   *
   * <p>Only when nobody had affirmed the address: a Person who did owns what
   * is pending on them.
   *
   * <p>The verdict is set, not {@code VERIFY_EMAIL} removed: Keycloak adds that
   * action again at each sign-in while the address is unaffirmed, and a refresh
   * reads the flag: docs/broker/verified-email.md, "no session outlives an
   * affirmed address" (issue #255).
   *
   * <p>A Person that {@link FreeAnUnaffirmedAddress} freed never reaches here:
   * Keycloak refuses an action token whose address is no longer theirs. If one
   * did, this would remove the {@code UPDATE_EMAIL} that asks them for an
   * address. A case holds that, not this file.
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

  /** Shown in the admin console, to readers who do not know our ADRs. */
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
