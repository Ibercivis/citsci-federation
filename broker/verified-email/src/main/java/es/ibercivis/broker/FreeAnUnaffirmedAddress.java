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
import org.keycloak.models.UserSessionModel;
import org.keycloak.models.UserSessionProvider;
import org.keycloak.provider.ProviderConfigProperty;

/**
 * Takes the address off the Person holding it when nobody affirmed it, and
 * restarts the first broker login flow so that the arrival whose own source
 * did affirm it becomes a Person of its own at that address.
 *
 * <p>It stands on the join path, ahead of {@code idp-auto-link}, which compares
 * the address and reads nothing else: without this, the Broker's own
 * registration seeds an address nobody confirmed and the genuine holder's
 * verified arrival is joined to it — stopped on "verify your email", and left
 * carrying the abandoned registration's own pending actions (issue #148). The
 * Person holding that address never proved they hold the mailbox; the arrival's
 * source did. So the address goes to the arrival, and the Person who held it is
 * asked for another one — what {@link WithholdUnverifiedEmail} already does to
 * a Person it has just created, done instead to one that was there before.
 *
 * <p><em>It acts on an arrival its own source affirmed, and on no other.</em>
 * The conditional subflow ahead of this one mails every other arrival and joins
 * it on the click, so such an arrival reaches here with the click behind it
 * (issue #149). Freeing the address for one of those would send it back round
 * to be asked for an address all over again: the restarted run takes the create
 * path, where an unaffirmed address is withheld a second time.
 *
 * <p><em>What the Person loses is nothing, in this realm.</em> The address is
 * also the username (ADR-0005), so freeing it takes away the only name they
 * could sign in under. A registration that never answered its mail holds no
 * password to sign in with either — that is set when the address is confirmed —
 * so there is nothing to lock out of. A Person holding a password at an address
 * nobody affirmed would be locked out by this, and no flow here makes one:
 * registration confirms before it sets a password, and recovery and the account
 * console both go through the same mailbox. An administrator's write is the one
 * way to make one, and it is the condition that would change this rule.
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
      // This arrival is the mail subflow's, answered or not. What it affirmed
      // does not outrank what the Person holding the address affirmed, so the
      // join stands as it is.
      context.success();
      return;
    }

    UserModel holder =
        getExistingUser(
            context.getSession(),
            context.getRealm(),
            context.getAuthenticationSession());
    if (holder.isEmailVerified()) {
      // Somebody affirmed this address — that Person's own Identity Source, or
      // the Broker's mail. The join is then ADR-0004's, and asks nothing.
      context.success();
      return;
    }

    WithholdUnverifiedEmail.takeTheAddressOff(holder);
    takeAwayEverySessionLeftToRefreshOn(context, holder);

    // The same flow again, in this request and this authentication session, and
    // the address is already gone as far as the restarted
    // `idp-create-user-if-unique` can see, so it creates a Person rather than
    // finding this one.
    //
    // The listener is not optional. `resetFlow` clears every auth note, the
    // serialized brokered context among them, and the restarted run refuses a
    // first broker login flow that carries none — on a page reading "Invalid
    // username or password", with the real cause on no surface. It runs after
    // the clearing and before the restart, which is the one moment that works:
    // re-saving the context in the lines after this call writes it before the
    // clearing instead.
    context.resetFlow(
        () ->
            serializedCtx.saveToAuthenticationSession(
                context.getAuthenticationSession(), BROKERED_CONTEXT_NOTE));
  }

  /**
   * Leaves that Person no session, online or offline.
   *
   * <p>No required action is evaluated on a refresh, so a session outliving the
   * address is an application being handed that address for as long as the
   * session lasts (issue #255). The offline half is the one that matters most
   * and is easiest to miss: an offline token refreshes with no browser in it at
   * all, and {@code removeUserSessions} does not touch one.
   *
   * <p>Collected before removing, rather than removed down the stream, because
   * nothing promises the stream survives its own source being written to.
   *
   * <p>Nothing in this realm leaves a registration a session to take away — it
   * grants none until the address is confirmed — so no case here reaches these
   * lines. What holds the online half up is the note's own staging; the offline
   * half is reasoned from the two SPI methods and unexercised. A restart that
   * fails here fails closed, with the address still on the Person who held it.
   */
  private static void takeAwayEverySessionLeftToRefreshOn(
      AuthenticationFlowContext context, UserModel holder) {
    UserSessionProvider sessions = context.getSession().sessions();
    sessions.removeUserSessions(context.getRealm(), holder);
    for (UserSessionModel offline :
        sessions
            .getOfflineUserSessionsStream(context.getRealm(), holder)
            .toList()) {
      sessions.removeOfflineUserSession(context.getRealm(), offline);
    }
  }

  /**
   * False, as it is for every authenticator on this path. The Person holding
   * the address is in hand — the execution before this one found them — but
   * Keycloak reads this to decide whether to go looking for one itself, and on
   * the first broker login flow there is nobody to look up.
   */
  @Override
  public boolean requiresUser() {
    return false;
  }

  /** True: there is nothing about a Person that this rule needs set up first.
   *  It asks about the Identity that arrived and the Person it would join. */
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
    // This puts no page in front of anyone, so nothing is ever submitted back
    // to it. The restart happens inside the request that reached it.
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

  /** Read in the admin console, by somebody who has never heard of our
   *  decision records. */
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
