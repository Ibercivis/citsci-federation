package es.ibercivis.broker;

import java.util.List;
import java.util.stream.Stream;
import org.keycloak.Config;
import org.keycloak.events.Event;
import org.keycloak.events.EventListenerProvider;
import org.keycloak.events.EventListenerProviderFactory;
import org.keycloak.events.admin.AdminEvent;
import org.keycloak.events.admin.OperationType;
import org.keycloak.events.admin.ResourceType;
import org.keycloak.models.KeycloakSession;
import org.keycloak.models.KeycloakSessionFactory;
import org.keycloak.models.RealmModel;
import org.keycloak.models.UserModel;
import org.keycloak.models.UserSessionModel;
import org.keycloak.models.UserSessionProvider;

/**
 * Ends every session of a Person an administrator's write leaves holding an
 * address nobody affirmed.
 *
 * <p>No required action is evaluated on a refresh, so a session that outlives
 * the affirmed address hands the Person's applications that address, with
 * {@code email_verified: false}, for as long as the session lasts. Userinfo and
 * introspection read the Person as they are now, so a live access token says
 * the same there (issue #255). An authentication flow is held by the required
 * action; this is what holds the paths that never enter one.
 *
 * <p>The administrator is the trigger because nothing else in this realm makes
 * such a Person while they hold a session. The Person's own address change
 * writes nothing until the new address is confirmed, and the two authenticators
 * that take an address off somebody either act on a Person created in the same
 * request ({@link WithholdUnverifiedEmail}) or end the sessions themselves
 * ({@link FreeAnUnaffirmedAddress}).
 *
 * <p>It reads the Person as the write left them rather than comparing with what
 * they were: whatever the write was, a Person holding an unaffirmed address is
 * to hold no session. Keycloak calls this inside the admin request's own
 * transaction, after the write and whether or not admin events are stored, so
 * a write that rolls back takes the removal with it. The other direction is
 * ours to hold: Keycloak logs whatever a listener throws and commits the write
 * regardless, so a removal that fails marks the transaction rollback-only and
 * the write goes with it.
 *
 * <p>Declared in the realm's {@code eventsListeners}, which is what has
 * Keycloak call it at all.
 */
public class EndSessionsOfAnUnaffirmedAddress implements EventListenerProviderFactory {

  public static final String PROVIDER_ID = "citsci-end-sessions-of-an-unaffirmed-address";

  /**
   * Leaves that Person no session, online or offline.
   *
   * <p>The offline half is the one easiest to miss: an offline token refreshes
   * with no browser in it at all, and {@code removeUserSessions} does not touch
   * one. No client here registers the {@code offline_access} scope, so that
   * half is reasoned from the two SPI methods and unexercised.
   *
   * <p>Collected before removing, rather than removed down the stream, because
   * nothing promises the stream survives its own source being written to. And
   * closed explicitly: on the pinned version a terminal operation already
   * releases the database cursor behind it, but that is the provider's choice
   * and not the SPI's promise.
   */
  static void endEverySession(KeycloakSession session, RealmModel realm, UserModel person) {
    UserSessionProvider sessions = session.sessions();
    sessions.removeUserSessions(realm, person);
    List<UserSessionModel> offlineSessions;
    try (Stream<UserSessionModel> stream =
        sessions.getOfflineUserSessionsStream(realm, person)) {
      offlineSessions = stream.toList();
    }
    for (UserSessionModel offline : offlineSessions) {
      sessions.removeOfflineUserSession(realm, offline);
    }
  }

  private static boolean holdsAnAffirmedAddress(UserModel person) {
    String address = person.getEmail();
    return address != null && !address.isBlank() && person.isEmailVerified();
  }

  @Override
  public EventListenerProvider create(KeycloakSession session) {
    return new Listener(session);
  }

  private record Listener(KeycloakSession session) implements EventListenerProvider {

    @Override
    public void onEvent(AdminEvent event, boolean includeRepresentation) {
      if (event.getResourceType() != ResourceType.USER
          || event.getOperationType() == OperationType.DELETE) {
        return;
      }
      // `users/<id>`, or a path below it. Anything else is not about one Person.
      String resource = event.getResourcePath();
      String[] path = resource == null ? new String[0] : resource.split("/");
      if (path.length < 2 || !path[0].equals("users")) {
        return;
      }
      RealmModel realm = session.realms().getRealm(event.getRealmId());
      if (realm == null) {
        return;
      }
      UserModel person = session.users().getUserById(realm, path[1]);
      if (person == null || holdsAnAffirmedAddress(person)) {
        return;
      }
      try {
        endEverySession(session, realm, person);
      } catch (RuntimeException e) {
        // Keycloak only logs what a listener throws and commits the write
        // anyway, which would leave the Person refreshing on the address. Undo
        // the write instead. What the administrator is shown then is
        // unmeasured: the rollback happens when the session closes, silently.
        session.getTransactionManager().setRollbackOnly();
        throw e;
      }
    }

    @Override
    public void onEvent(Event event) {
      // A Person's own events change no address without the mailbox behind it.
    }

    @Override
    public void close() {
      // Nothing held open.
    }
  }

  @Override
  public String getId() {
    return PROVIDER_ID;
  }

  @Override
  public void init(Config.Scope config) {
    // Nothing to read: this listener has no configuration.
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
