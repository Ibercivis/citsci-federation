package es.ibercivis.broker;

import java.util.List;
import org.keycloak.Config;
import org.keycloak.authentication.FormAction;
import org.keycloak.authentication.FormActionFactory;
import org.keycloak.authentication.FormContext;
import org.keycloak.authentication.ValidationContext;
import org.keycloak.events.Errors;
import org.keycloak.forms.login.LoginFormsProvider;
import org.keycloak.models.AuthenticationExecutionModel.Requirement;
import org.keycloak.models.KeycloakSession;
import org.keycloak.models.KeycloakSessionFactory;
import org.keycloak.models.RealmModel;
import org.keycloak.models.UserModel;
import org.keycloak.models.utils.FormMessage;
import org.keycloak.provider.ProviderConfigProperty;

/** Refuses a registration before Keycloak creates the Person: docs/broker/open-to.md. */
public class RefuseRegistration implements FormAction, FormActionFactory {

  public static final String PROVIDER_ID = "citsci-open-to-registration";

  private OpenTo openTo;

  @Override
  public void validate(ValidationContext context) {
    var typed = context.getHttpRequest().getDecodedFormParameters();
    if (openTo.allows(typed.getFirst(UserModel.EMAIL))) {
      context.success();
      return;
    }
    context.error(Errors.ACCESS_DENIED);
    context.excludeOtherErrors();
    context.validationError(
        typed, List.of(new FormMessage(UserModel.EMAIL, OpenTo.REFUSAL_TEXT_KEY)));
  }

  @Override
  public void buildPage(FormContext context, LoginFormsProvider form) {}

  @Override
  public void success(FormContext context) {}

  @Override
  public boolean requiresUser() {
    return false;
  }

  @Override
  public boolean configuredFor(KeycloakSession session, RealmModel realm, UserModel user) {
    return true;
  }

  @Override
  public void setRequiredActions(KeycloakSession session, RealmModel realm, UserModel user) {}

  @Override
  public FormAction create(KeycloakSession session) {
    return this;
  }

  @Override
  public String getId() {
    return PROVIDER_ID;
  }

  @Override
  public String getDisplayType() {
    return "Refuse an address the Broker is not open to";
  }

  @Override
  public String getHelpText() {
    return "Refuses a registration at an address that " + OpenTo.SETTING + " does not list.";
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
    openTo = OpenTo.fromEnvironment();
  }

  @Override
  public void postInit(KeycloakSessionFactory factory) {}

  @Override
  public void close() {}
}
