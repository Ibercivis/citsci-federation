package es.ibercivis.broker;

import jakarta.ws.rs.core.Response;
import java.util.Arrays;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Collectors;
import org.keycloak.forms.login.LoginFormsProvider;
import org.keycloak.utils.EmailValidationUtil;

/** Who the Broker lets in: docs/broker/open-to.md. */
final class OpenTo {

  static final String SETTING = "BROKER_OPEN_TO";

  static final String EVERYONE = "everyone";

  static final String REFUSAL_TEXT_KEY = "brokerNotOpen";

  private final boolean everyone;

  private final Set<String> addresses;

  private OpenTo(boolean everyone, Set<String> addresses) {
    this.everyone = everyone;
    this.addresses = addresses;
  }

  static OpenTo fromEnvironment() {
    String setting = System.getenv(SETTING);
    if (setting == null || setting.isBlank()) {
      return whenNothingIsSet(System.getenv("BROKER_MODE"));
    }
    return parse(setting);
  }

  private static OpenTo whenNothingIsSet(String mode) {
    if ("testing".equals(mode) || "demo".equals(mode)) {
      return new OpenTo(true, Set.of());
    }
    throw notASetting();
  }

  private static OpenTo parse(String setting) {
    if (normalised(setting).equals(EVERYONE)) {
      return new OpenTo(true, Set.of());
    }
    Set<String> entries =
        Arrays.stream(setting.split(","))
            .map(OpenTo::normalised)
            .filter(entry -> !entry.isEmpty())
            .collect(Collectors.toUnmodifiableSet());
    if (entries.isEmpty() || !entries.stream().allMatch(OpenTo::isAnAddress)) {
      throw notASetting();
    }
    return new OpenTo(false, entries);
  }

  private static IllegalStateException notASetting() {
    return new IllegalStateException(
        SETTING
            + " is \""
            + EVERYONE
            + "\", or the email addresses that may sign in, separated by commas."
            + " A Broker in production needs one of the two.");
  }

  boolean allows(String address) {
    return everyone || (address != null && addresses.contains(normalised(address)));
  }

  static Response refusalPage(LoginFormsProvider form) {
    return form.setError(REFUSAL_TEXT_KEY).createErrorPage(Response.Status.FORBIDDEN);
  }

  @Override
  public String toString() {
    return everyone ? EVERYONE : addresses.size() + " addresses";
  }

  private static boolean isAnAddress(String entry) {
    return !entry.contains("*") && EmailValidationUtil.isValidEmail(entry);
  }

  private static String normalised(String text) {
    return text.strip().toLowerCase(Locale.ROOT);
  }
}
