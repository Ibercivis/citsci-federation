package es.ibercivis.broker;

import java.util.ArrayList;
import java.util.List;
import org.keycloak.models.ClientSessionContext;
import org.keycloak.models.KeycloakSession;
import org.keycloak.models.ProtocolMapperModel;
import org.keycloak.models.UserSessionModel;
import org.keycloak.protocol.oidc.mappers.AbstractOIDCProtocolMapper;
import org.keycloak.protocol.oidc.mappers.LogoutTokenMapper;
import org.keycloak.protocol.oidc.mappers.OIDCAccessTokenMapper;
import org.keycloak.protocol.oidc.mappers.OIDCAttributeMapperHelper;
import org.keycloak.protocol.oidc.mappers.OIDCIDTokenMapper;
import org.keycloak.protocol.oidc.mappers.TokenIntrospectionTokenMapper;
import org.keycloak.protocol.oidc.mappers.UserInfoTokenMapper;
import org.keycloak.provider.ProviderConfigProperty;
import org.keycloak.representations.IDToken;
import org.keycloak.representations.LogoutToken;

/**
 * Emits the Person Identifier: the Person's Keycloak user id, scoped with the
 * organisation's domain, as {@code <uuid>@<scope>} (ADR-0002).
 *
 * <p>The user id is already what the identifier has to be. Keycloak mints it
 * as a random UUID when the Person is created, by whichever path they arrive
 * through, keeps it in its own database, and never gives it to anyone else.
 * So this mapper mints nothing and stores nothing: it only adds the scope. A
 * Person created by any route, now or later, gets an identifier without that
 * route having to remember to make one.
 *
 * <p>The scope is configuration, declared in the realm file beside the mapper,
 * not a constant here. A mapper declared without one refuses to issue the
 * token rather than emit a bare UUID, because a bare UUID is the one shape
 * ADR-0002 rejects and nothing downstream could tell it was wrong.
 *
 * <p>It emits into the logout token too, where Keycloak's own subject is the
 * bare user id and no mapper of the other kinds runs. An application that
 * receives a back-channel logout has stored the scoped form and nothing else,
 * so a bare id there is an identifier it cannot look up — and reasoning about
 * the shape of one is exactly what ADR-0002 forbids it to do.
 */
public class PersonIdentifierMapper extends AbstractOIDCProtocolMapper
    implements OIDCAccessTokenMapper,
        OIDCIDTokenMapper,
        UserInfoTokenMapper,
        TokenIntrospectionTokenMapper,
        LogoutTokenMapper {

  public static final String PROVIDER_ID = "oidc-person-identifier-mapper";

  /** The organisation's domain, the part after the {@code @}. */
  public static final String SCOPE = "person.identifier.scope";

  /** The claim whose name decides which mapper writes the logout token's
   *  subject. Keycloak publishes no constant for it. */
  private static final String SUBJECT_CLAIM = "sub";

  private static final List<ProviderConfigProperty> CONFIG = new ArrayList<>();

  static {
    ProviderConfigProperty scope = new ProviderConfigProperty();
    scope.setName(SCOPE);
    scope.setLabel("Scope");
    scope.setType(ProviderConfigProperty.STRING_TYPE);
    scope.setHelpText("The organisation's domain, emitted after the @.");
    CONFIG.add(scope);
    OIDCAttributeMapperHelper.addTokenClaimNameConfig(CONFIG);
    OIDCAttributeMapperHelper.addIncludeInTokensConfig(
        CONFIG, PersonIdentifierMapper.class);
  }

  @Override
  public String getId() {
    return PROVIDER_ID;
  }

  @Override
  public String getDisplayType() {
    return "Person Identifier";
  }

  @Override
  public String getDisplayCategory() {
    return TOKEN_MAPPER_CATEGORY;
  }

  @Override
  public String getHelpText() {
    return "The Person's user id scoped with the organisation's domain.";
  }

  @Override
  public List<ProviderConfigProperty> getConfigProperties() {
    return CONFIG;
  }

  /**
   * Run after Keycloak's own subject mapper, so that a claim named {@code sub}
   * replaces the bare user id rather than being replaced by it. Mappers run in
   * ascending priority; in 26.8.1 the subject mapper's is -10 and most others
   * keep the default of zero, so anything above both is late enough.
   */
  @Override
  public int getPriority() {
    return 100;
  }

  @Override
  protected void setClaim(
      IDToken token,
      ProtocolMapperModel mappingModel,
      UserSessionModel userSession) {
    OIDCAttributeMapperHelper.mapClaim(
        token, mappingModel, identifier(mappingModel, userSession));
  }

  /**
   * Puts the Person Identifier in the logout token's {@code sub}.
   *
   * <p>Only the mapper that emits {@code sub} elsewhere does it, so a client
   * carrying this mapper twice — once for {@code sub}, once for
   * {@code voperson_id} — writes the subject once. The claim name is read and
   * not honoured beyond that: a logout token carries no claim an application
   * may be told to read but {@code sub} and {@code sid} (Back-Channel Logout
   * 1.0 §2.4), so there is nowhere else to put it.
   *
   * <p>Keycloak's own pairwise subject mapper is the precedent for correcting
   * a subject here: {@code AbstractPairwiseSubMapper} implements this same
   * interface for the same reason.
   */
  @Override
  public LogoutToken transformLogoutToken(
      LogoutToken token,
      ProtocolMapperModel mappingModel,
      KeycloakSession session,
      UserSessionModel userSession,
      ClientSessionContext clientSessionCtx) {
    String claimName = mappingModel.getConfig().get(OIDCAttributeMapperHelper.TOKEN_CLAIM_NAME);
    if (SUBJECT_CLAIM.equals(claimName)) {
      token.setSubject(identifier(mappingModel, userSession));
    }
    return token;
  }

  /**
   * The Person's user id, scoped. Refuses rather than return a bare UUID, for
   * the reason this class's own documentation gives.
   */
  private static String identifier(
      ProtocolMapperModel mappingModel, UserSessionModel userSession) {
    String scope = mappingModel.getConfig().get(SCOPE);
    if (scope == null || scope.isBlank()) {
      throw new IllegalStateException(
          "Mapper '" + mappingModel.getName() + "' declares no " + SCOPE
              + ". A Person Identifier without the organisation's domain is"
              + " the bare UUID ADR-0002 rejects, so no token is issued.");
    }
    return userSession.getUser().getId() + "@" + scope;
  }
}
