package es.ibercivis.broker;

import org.jboss.logging.Logger;
import org.keycloak.Config;
import org.keycloak.authentication.InitiatedActionSupport;
import org.keycloak.authentication.RequiredActionContext;
import org.keycloak.authentication.RequiredActionFactory;
import org.keycloak.authentication.RequiredActionProvider;
import org.keycloak.events.Errors;
import org.keycloak.models.KeycloakSession;
import org.keycloak.models.KeycloakSessionFactory;
import org.keycloak.models.UserModel;

/** Refuses a Person who already exists, however they signed in: docs/broker/open-to.md. */
public class RefuseSignIn implements RequiredActionProvider, RequiredActionFactory {

  public static final String PROVIDER_ID = "citsci-open-to-sign-in";

  private static final Logger LOG = Logger.getLogger(RefuseSignIn.class);

  private OpenTo openTo;

  /** Adds the action to the sign-in, not the Person: opening the Broker leaves nothing to undo. */
  @Override
  public void evaluateTriggers(RequiredActionContext context) {
    if (!allows(context.getUser())) {
      context.getAuthenticationSession().addRequiredAction(PROVIDER_ID);
    }
  }

  @Override
  public void requiredActionChallenge(RequiredActionContext context) {
    if (allows(context.getUser())) {
      context.success();
      return;
    }
    context.getEvent().clone().error(Errors.ACCESS_DENIED);
    context.challenge(OpenTo.refusalPage(context.form()));
  }

  @Override
  public void processAction(RequiredActionContext context) {
    requiredActionChallenge(context);
  }

  /**
   * This must be SUPPORTED. If it is not, Keycloak skips the refusal when a request has {@code
   * kc_action=citsci-open-to-sign-in}.
   */
  @Override
  public InitiatedActionSupport initiatedActionSupport() {
    return InitiatedActionSupport.SUPPORTED;
  }

  /** A Person with no address confirms one first, and then this runs again. */
  private boolean allows(UserModel person) {
    boolean confirmsAnAddressFirst =
        person.getEmail() == null
            && person
                .getRequiredActionsStream()
                .anyMatch(UserModel.RequiredAction.UPDATE_EMAIL.name()::equals);
    return confirmsAnAddressFirst || openTo.allows(person.getEmail());
  }

  @Override
  public String getDisplayText() {
    return "Refuse a Person the Broker is not open to";
  }

  @Override
  public RequiredActionProvider create(KeycloakSession session) {
    return this;
  }

  @Override
  public String getId() {
    return PROVIDER_ID;
  }

  @Override
  public void init(Config.Scope config) {
    openTo = OpenTo.fromEnvironment();
  }

  @Override
  public void postInit(KeycloakSessionFactory factory) {
    LOG.infof("The Broker is open to %s", openTo);
  }

  @Override
  public void close() {}
}
