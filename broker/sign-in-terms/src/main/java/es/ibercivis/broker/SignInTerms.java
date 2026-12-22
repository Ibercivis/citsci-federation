package es.ibercivis.broker;

import java.time.Instant;
import java.util.Map;
import org.keycloak.Config;
import org.keycloak.authentication.RequiredActionContext;
import org.keycloak.authentication.RequiredActionFactory;
import org.keycloak.authentication.RequiredActionProvider;
import org.keycloak.models.KeycloakSession;
import org.keycloak.models.KeycloakSessionFactory;
import org.keycloak.models.RealmModel;
import org.keycloak.models.RequiredActionProviderModel;
import org.keycloak.models.UserModel;

/**
 * The sign-in service's terms, accepted once per version (ADR-0027):
 * broker/README.md, "The sign-in service's terms, once per version".
 */
public class SignInTerms implements RequiredActionProvider, RequiredActionFactory {

  public static final String PROVIDER_ID = "citsci-sign-in-terms";

  static final String ACCEPTED_VERSION = "signInTermsVersion";

  static final String ACCEPTED_AT = "signInTermsAcceptedAt";

  /** The button that accepts, as `sign-in-terms.ftl` names it. */
  static final String ACCEPT = "accept-terms";

  @Override
  public void evaluateTriggers(RequiredActionContext context) {
    String current = currentVersion(context.getRealm());
    if (!current.equals(context.getUser().getFirstAttribute(ACCEPTED_VERSION))) {
      context.getUser().addRequiredAction(PROVIDER_ID);
    }
  }

  @Override
  public void requiredActionChallenge(RequiredActionContext context) {
    context.challenge(
        context
            .form()
            .setAttribute("termsVersion", currentVersion(context.getRealm()))
            .createForm("sign-in-terms.ftl"));
  }

  @Override
  public void processAction(RequiredActionContext context) {
    if (!context.getHttpRequest().getDecodedFormParameters().containsKey(ACCEPT)) {
      context.failure("signInTermsDeclined");
      return;
    }
    UserModel person = context.getUser();
    person.setSingleAttribute(ACCEPTED_VERSION, currentVersion(context.getRealm()));
    person.setSingleAttribute(ACCEPTED_AT, Instant.now().toString());
    context.success();
  }

  /** An acceptance of no version is worth nothing as a record, so a realm must declare one. */
  private static String currentVersion(RealmModel realm) {
    RequiredActionProviderModel action = realm.getRequiredActionProviderByAlias(PROVIDER_ID);
    Map<String, String> config = action == null ? null : action.getConfig();
    String version = config == null ? null : config.get("version");
    if (version == null || version.isBlank()) {
      throw new IllegalStateException(
          "The realm declares no version of the sign-in terms: "
              + PROVIDER_ID
              + " needs a \"version\" in its config.");
    }
    return version;
  }

  @Override
  public String getDisplayText() {
    return "Sign-in service terms";
  }

  @Override
  public RequiredActionProvider create(KeycloakSession session) {
    return this;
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
