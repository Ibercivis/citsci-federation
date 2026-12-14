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
 * The terms of the sign-in service, and the information Art. 13 GDPR requires,
 * shown to a Person once per version and accepted before they reach any
 * application (ADR-0027).
 *
 * <p>Keycloak's own {@code TERMS_AND_CONDITIONS} stores only when the terms
 * were accepted, never which terms, and never asks again. This one records the
 * version, and asks whoever holds no acceptance of the version the realm
 * declares. A Person created by any route holds none, so it is asked on their
 * first sign-in, whichever way they arrived.
 *
 * <p>Terms, never consent: an acceptance a Person cannot refuse and still use
 * the service is not free consent (Art. 7(4) GDPR). So nothing here is named
 * consent, and the record is not one of Keycloak's consents, which are the
 * grant each application asks for (ADR-0028).
 *
 * <p>The version is the {@code version} entry of this action's {@code config}
 * in the realm declaration, beside the wording in {@code localizationTexts}.
 */
public class SignInTerms implements RequiredActionProvider, RequiredActionFactory {

  public static final String PROVIDER_ID = "citsci-sign-in-terms";

  /** The version of the terms the Person accepted. */
  static final String ACCEPTED_VERSION = "signInTermsVersion";

  /** When they accepted it, as an ISO-8601 instant. */
  static final String ACCEPTED_AT = "signInTermsAcceptedAt";

  /** The button that accepts. The template names it, and so do the tests. */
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
      // Declined, or sent without pressing either. Nothing is written, and
      // the application is told the Person was refused: Keycloak answers a
      // failed required action with `access_denied`.
      context.failure("signInTermsDeclined");
      return;
    }
    UserModel person = context.getUser();
    person.setSingleAttribute(ACCEPTED_VERSION, currentVersion(context.getRealm()));
    person.setSingleAttribute(ACCEPTED_AT, Instant.now().toString());
    context.success();
  }

  /**
   * The version the realm declares. A realm that declares none is refused
   * loudly: accepting terms of no version records nothing a reader could hold
   * a Person to.
   */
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
