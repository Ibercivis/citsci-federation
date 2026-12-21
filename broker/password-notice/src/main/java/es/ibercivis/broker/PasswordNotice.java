package es.ibercivis.broker;

import org.jboss.logging.Logger;
import org.keycloak.Config;
import org.keycloak.email.EmailException;
import org.keycloak.email.EmailTemplateProvider;
import org.keycloak.events.Details;
import org.keycloak.events.Event;
import org.keycloak.events.EventListenerProvider;
import org.keycloak.events.EventListenerProviderFactory;
import org.keycloak.events.EventListenerTransaction;
import org.keycloak.events.EventType;
import org.keycloak.events.admin.AdminEvent;
import org.keycloak.http.HttpRequest;
import org.keycloak.models.ClientModel;
import org.keycloak.models.KeycloakSession;
import org.keycloak.models.KeycloakSessionFactory;
import org.keycloak.models.RealmModel;
import org.keycloak.models.UserModel;
import org.keycloak.models.credential.PasswordCredentialModel;
import org.keycloak.models.utils.KeycloakModelUtils;

/**
 * Mails a Person each time they set a password, except the first password of
 * a registration (issue #551). Why ours and not Keycloak's {@code email}
 * listener: {@code docs/notes/2026-12-21-a-notice-when-a-password-changes.md}.
 *
 * <p>Declared in the realm's {@code eventsListeners}, which is what has
 * Keycloak call it at all.
 */
public class PasswordNotice implements EventListenerProviderFactory {

  public static final String PROVIDER_ID = "citsci-password-notice";

  private static final Logger LOG = Logger.getLogger(PasswordNotice.class);

  @Override
  public EventListenerProvider create(KeycloakSession session) {
    return new Listener(session);
  }

  private static final class Listener implements EventListenerProvider {

    private final KeycloakSession session;
    private final EventListenerTransaction afterCommit =
        new EventListenerTransaction(null, this::send);

    Listener(KeycloakSession session) {
      this.session = session;
      // A change that rolls back sends nothing.
      session.getTransactionManager().enlistAfterCompletion(afterCommit);
    }

    @Override
    public void onEvent(Event event) {
      if (event.getType() != EventType.UPDATE_CREDENTIAL
          || event.getDetails() == null
          || !PasswordCredentialModel.PASSWORD.equals(
              event.getDetails().get(Details.CREDENTIAL_TYPE))) {
        return;
      }
      RealmModel realm = session.realms().getRealm(event.getRealmId());
      UserModel person =
          realm == null ? null : session.users().getUserById(realm, event.getUserId());
      if (person == null || mustSetAPasswordToSignIn(person)) {
        return;
      }
      afterCommit.addEvent(event);
    }

    /**
     * The registration, an administrator's temporary password, and an
     * administrator who adds this action by hand put it on the Person.
     * Recovery and the Account Console put it only on the sign-in. Keycloak
     * removes it after it emits this event.
     */
    private static boolean mustSetAPasswordToSignIn(UserModel person) {
      return person
          .getRequiredActionsStream()
          .anyMatch(UserModel.RequiredAction.UPDATE_PASSWORD.name()::equals);
    }

    /** Sends the mail as Keycloak's {@code EmailEventListenerProvider} does,
     *  so that the mail gets the realm's email theme and texts. */
    private void send(Event event) {
      HttpRequest request = session.getContext().getHttpRequest();
      KeycloakSessionFactory factory = session.getKeycloakSessionFactory();
      KeycloakModelUtils.runJobInTransaction(
          factory,
          inner -> {
            RealmModel realm = inner.realms().getRealm(event.getRealmId());
            inner.getContext().setRealm(realm);
            if (event.getClientId() != null) {
              ClientModel client = realm.getClientByClientId(event.getClientId());
              inner.getContext().setClient(client);
            }
            inner.getContext().setHttpRequest(request);
            UserModel person = inner.users().getUserById(realm, event.getUserId());
            if (person == null || person.getEmail() == null || !person.isEmailVerified()) {
              return;
            }
            try {
              inner
                  .getProvider(EmailTemplateProvider.class)
                  .setRealm(realm)
                  .setUser(person)
                  .sendEvent(event);
            } catch (EmailException e) {
              LOG.errorf(e, "Could not mail the password notice to Person %s.", person.getId());
            }
          });
    }

    @Override
    public void onEvent(AdminEvent event, boolean includeRepresentation) {}

    @Override
    public void close() {}
  }

  @Override
  public void init(Config.Scope config) {}

  @Override
  public void postInit(KeycloakSessionFactory factory) {}

  @Override
  public void close() {}

  @Override
  public String getId() {
    return PROVIDER_ID;
  }
}
