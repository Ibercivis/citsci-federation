package es.ibercivis.broker;

import java.util.List;
import org.keycloak.broker.provider.AbstractIdentityProvider;

/**
 * The notes {@code idp-review-profile} leaves when a Person changes what the
 * Identity Source sent.
 *
 * <p>If a Keycloak upgrade stops setting them, a changed address counts as
 * affirmed, and only {@code tests/verified-email-join.test.ts} fails.
 */
final class ReviewPageNotes {

  static final String ADDRESS_CHANGED =
      AbstractIdentityProvider.UPDATE_PROFILE_EMAIL_CHANGED;

  /** This realm hides the username (ADR-0005), but Keycloak reads the note. */
  static final String USERNAME_CHANGED =
      AbstractIdentityProvider.UPDATE_PROFILE_USERNAME_CHANGED;

  static final List<String> BOTH = List.of(ADDRESS_CHANGED, USERNAME_CHANGED);

  private ReviewPageNotes() {
  }
}
