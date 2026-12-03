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
 * <p>Everything the mail is — the action token, the template, the page saying
 * it was sent, the join on the click — is the authenticator this extends. One
 * thing is taken out: it declines to mail at all when the address was changed
 * on the review page, and then reports {@code attempted()}. Stock Keycloak
 * puts it beside a re-authentication alternative that absorbs that; this realm
 * has no sibling behind the condition, so the subflow failed and the sign-in
 * died on a page reading "Invalid username or password" — an arrival blamed
 * for its credentials over somebody else's address (issue #182).
 *
 * <p>Mailing instead is ADR-0004 unchanged rather than an exception to it. The
 * mail goes to the Person who already holds the address, which is where every
 * other held-back arrival's goes, and it joins on the click. Whoever reads
 * that mailbox can become that Person: the decision took that risk knowingly,
 * and nothing here adds to it. What it costs is the Person's, not the
 * arrival's — a mail they did not ask for, per attempt.
 *
 * <p>The notes are put back before the flow goes on, because
 * {@code AbstractIdentityProvider.updateEmail} reads one of them to decide
 * whether a Person's address counts as verified. This class is changing what
 * one authenticator does with them, not what the server knows.
 *
 * <p>The other thing it owns is the moment the mail is answered. The Person
 * holding the address can be an abandoned registration, and the arrival
 * inherits everything that registration left pending unless this takes it off
 * them (issue #316).
 */
public class ConfirmAddressByMail
    extends IdpEmailVerificationAuthenticator implements AuthenticatorFactory {

  public static final String PROVIDER_ID = "citsci-confirm-address-by-mail";

  /**
   * Keycloak's mail declines to send when either review-page note is set, so
   * both come off the session for the length of its decision and go back
   * afterwards. Removing nothing would leave the flow on the error page with
   * every case still green, which is why a case drives the page itself
   * ({@code ReviewPageNotes}).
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
   * Whether this run is the click on the link rather than the arrival that
   * asked for it.
   *
   * <p>The action token handler resumes the first broker login flow after
   * leaving this note on the authentication session, so the authenticator runs
   * a second time and takes the branch that joins. Read here with the
   * superclass's own comparison, because this is that branch's condition and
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
   * Marks the address affirmed, the Broker having just confirmed it, and
   * leaves the Person with nothing pending.
   *
   * <p>The join itself is untouched by this and is ADR-0004's. That record
   * also holds why the clearing takes every pending action rather than the two
   * a registration leaves by name, and which write would make the rule wrong
   * (issue #316).
   *
   * <p><em>Only when nobody had affirmed the address.</em> A Person who proved
   * the mailbox themselves owns what is pending on them, and an arrival at
   * their address is no reason to clear it. That is the question
   * {@link FreeAnUnaffirmedAddress} asks one execution later, off this same
   * verdict.
   *
   * <p>The verdict is set rather than {@code VERIFY_EMAIL} removed, because
   * Keycloak re-adds that action on the next sign-in for any Person whose
   * address is unaffirmed, and leaving the flag alone would hand a refresh
   * grant an {@code email_verified} of false under an address the Broker did
   * confirm (issue #255).
   *
   * <p><em>A Person whose address moved away under the mail never reaches
   * here, and the reason is not in this file.</em> The action token carries
   * the address the Person held when it was minted, and Keycloak's own
   * verifier refuses a token whose address is no longer theirs — so the click
   * that lands after {@link FreeAnUnaffirmedAddress} freed that address dies
   * on "Invalid email address." and this writes nothing. Without that, the
   * guard above would pass on a Person holding no address at all and take off
   * the {@code UPDATE_EMAIL} the Broker added to ask them for one. A case
   * drives it, because what refuses it is the pinned server rather than
   * anything here.
   */
  private static void affirmTheAddressAndClearWhatWasPending(UserModel holder) {
    if (holder.isEmailVerified()) {
      return;
    }

    holder.setEmailVerified(true);
    // Collected before removing, because nothing promises the stream survives
    // its own source being written to.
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

  /** Read in the admin console, by somebody who has never heard of our
   *  decision records. */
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

  /** True: there is nothing about a Person that this needs set up first. The
   *  address it mails is the one in the flow. */
  @Override
  public boolean configuredFor(
      KeycloakSession session, RealmModel realm, UserModel user) {
    return true;
  }

  @Override
  public void init(Config.Scope config) {
    // Nothing to read: this authenticator has no configuration.
  }

  @Override
  public void postInit(KeycloakSessionFactory factory) {
    // Nothing to wire up.
  }

  @Override
  public void close() {
    // Nothing held open.
  }
}
