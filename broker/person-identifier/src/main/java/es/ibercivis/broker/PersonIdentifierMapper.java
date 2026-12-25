package es.ibercivis.broker;

import java.util.ArrayList;
import java.util.List;
import org.keycloak.models.ProtocolMapperModel;
import org.keycloak.models.UserSessionModel;
import org.keycloak.protocol.oidc.mappers.AbstractOIDCProtocolMapper;
import org.keycloak.protocol.oidc.mappers.OIDCAccessTokenMapper;
import org.keycloak.protocol.oidc.mappers.OIDCAttributeMapperHelper;
import org.keycloak.protocol.oidc.mappers.OIDCIDTokenMapper;
import org.keycloak.protocol.oidc.mappers.TokenIntrospectionTokenMapper;
import org.keycloak.protocol.oidc.mappers.UserInfoTokenMapper;
import org.keycloak.provider.ProviderConfigProperty;
import org.keycloak.representations.IDToken;

/**
 * Emits the Person Identifier, {@code <uuid>@<scope>} (ADR-0002):
 * docs/broker/clients.md, "The Person Identifier: the user id, scoped".
 */
public class PersonIdentifierMapper extends AbstractOIDCProtocolMapper
    implements OIDCAccessTokenMapper,
        OIDCIDTokenMapper,
        UserInfoTokenMapper,
        TokenIntrospectionTokenMapper {

  public static final String PROVIDER_ID = "oidc-person-identifier-mapper";

  public static final String SCOPE = "person.identifier.scope";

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
   * Mappers run in ascending priority. 100 is above Keycloak's subject mapper and the default
   * of zero, so the {@code sub} written here replaces the bare user id.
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
    String scope = mappingModel.getConfig().get(SCOPE);
    if (scope == null || scope.isBlank()) {
      throw new IllegalStateException(
          "Mapper '" + mappingModel.getName() + "' declares no " + SCOPE
              + ". A Person Identifier without the organisation's domain is"
              + " the bare UUID ADR-0002 rejects, so no token is issued.");
    }
    String identifier = userSession.getUser().getId() + "@" + scope;
    OIDCAttributeMapperHelper.mapClaim(token, mappingModel, identifier);
  }
}
