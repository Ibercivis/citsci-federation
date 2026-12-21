package es.ibercivis.broker;

import java.util.List;
import org.keycloak.broker.provider.AbstractIdentityProvider;

/**
 * The notes {@code idp-review-profile} leaves on the authentication session
 * when what is in the flow is not what the Identity Source sent.
 *
 * <p>No public API promises either name, so the image is pinned
 * (broker/Dockerfile) and {@code tests/verified-email-join.test.ts} drives the
 * review page itself: after a rename every reader here finds nothing, and
 * finding nothing looks like nothing happened (issue #182).
 */
final class ReviewPageNotes {

  /** Set when the address in the flow is not the one the source sent. */
  static final String ADDRESS_CHANGED =
      AbstractIdentityProvider.UPDATE_PROFILE_EMAIL_CHANGED;

  /**
   * The same for the username. This realm never shows that field (ADR-0005),
   * but Keycloak's mail reads both notes.
   */
  static final String USERNAME_CHANGED =
      AbstractIdentityProvider.UPDATE_PROFILE_USERNAME_CHANGED;

  static final List<String> BOTH = List.of(ADDRESS_CHANGED, USERNAME_CHANGED);

  private ReviewPageNotes() {
  }
}
