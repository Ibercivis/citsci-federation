package es.ibercivis.broker;

import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Collectors;

/** Who the Broker lets in: docs/broker/open-to.md. */
final class OpenTo {

  static final String SETTING = "BROKER_OPEN_TO";

  static final String EVERYONE = "everyone";

  /** The key of the text that a refused Person reads. */
  static final String REFUSAL = "brokerNotOpen";

  private final boolean everyone;

  private final Set<String> addresses;

  private OpenTo(boolean everyone, Set<String> addresses) {
    this.everyone = everyone;
    this.addresses = addresses;
  }

  static OpenTo fromEnvironment() {
    return parse(System.getenv(SETTING));
  }

  static OpenTo parse(String setting) {
    if (setting != null && normalised(setting).equals(EVERYONE)) {
      return new OpenTo(true, Set.of());
    }
    List<String> entries =
        setting == null
            ? List.of()
            : Arrays.stream(setting.split(","))
                .map(OpenTo::normalised)
                .filter(entry -> !entry.isEmpty())
                .toList();
    if (entries.isEmpty() || !entries.stream().allMatch(OpenTo::isAnAddress)) {
      throw new IllegalStateException(
          SETTING
              + " is \""
              + EVERYONE
              + "\", or the email addresses that may sign in, separated by commas.");
    }
    return new OpenTo(false, entries.stream().collect(Collectors.toUnmodifiableSet()));
  }

  boolean allows(String address) {
    return everyone || (address != null && addresses.contains(normalised(address)));
  }

  @Override
  public String toString() {
    return everyone ? EVERYONE : addresses.size() + " addresses";
  }

  private static boolean isAnAddress(String entry) {
    return entry.matches("[^@\\s*]+@[^@\\s*]+");
  }

  private static String normalised(String text) {
    return text.strip().toLowerCase(Locale.ROOT);
  }
}
