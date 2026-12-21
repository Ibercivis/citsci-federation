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
 * <p>No session outlives an affirmed address: ADR-0004, issue #255.
 *
 * <p>Keycloak calls it only in a realm that lists it in {@code eventsListeners}
 * ({@code broker/README.md}).
 */
public class EndSessionsOfAnUnaffirmedAddress implements EventListenerProviderFactory {

  public static final String PROVIDER_ID = "citsci-end-sessions-of-an-unaffirmed-address";

  /**
   * Leaves that Person no session, online or offline.
   *
   * <p>An offline token refreshes with no browser in it at all, and
   * {@code removeUserSessions} does not touch one.
   *
   * <p>Collected before removing, because nothing promises the stream survives
   * writes to its source, and closed, because the SPI does not promise that a
   * terminal operation releases its cursor.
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
        // Same transaction as the write, which Keycloak commits whatever this throws.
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
    }
  }

  @Override
  public String getId() {
    return PROVIDER_ID;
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
