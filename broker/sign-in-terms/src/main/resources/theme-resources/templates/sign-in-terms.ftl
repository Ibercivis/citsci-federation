<#--
  The sign-in service's terms and the Art. 13 GDPR information, as SignInTerms
  shows them. The wording is the realm's: `localizationTexts` in
  broker/realm/base.json. Plain buttons rather than the theme's `buttons.ftl`,
  so the page does not depend on which login theme the realm uses.

  The accepting button is named `accept-terms`, not `accept`: `accept` is the
  grant screen's, and a reader telling the two apart goes by the name.
-->
<#import "template.ftl" as layout>
<@layout.registrationLayout displayMessage=false; section>
    <#if section = "header">
        ${msg("signInTermsTitle")}
    <#elseif section = "form">
    <#-- The login theme resets lists and paragraph spacing, which ran the
         Art. 13 items together into one block. -->
    <style>
        #citsci-sign-in-terms p { margin-bottom: 0.75em; }
        #citsci-sign-in-terms ul { list-style: disc; padding-left: 1.25em; margin-bottom: 0.75em; }
        #citsci-sign-in-terms li { margin-bottom: 0.25em; }
    </style>
    <div id="citsci-sign-in-terms" class="${properties.kcContentWrapperClass!}">
        ${kcSanitize(msg("signInTermsText"))?no_esc}
        ${kcSanitize(msg("signInTermsNotice"))?no_esc}
        <p id="citsci-sign-in-terms-version">${msg("signInTermsVersionLabel", termsVersion)}</p>
    </div>
    <form class="${properties.kcFormClass!}" action="${url.loginAction}" method="POST">
        <div class="${properties.kcFormGroupClass!}">
            <div class="${properties.kcFormActionGroupClass!}">
                <button class="${properties.kcButtonPrimaryClass!} ${properties.kcButtonBlockClass!}" name="accept-terms" id="citsci-accept-terms" type="submit">${msg("signInTermsAccept")}</button>
                <button class="${properties.kcButtonSecondaryClass!} ${properties.kcButtonBlockClass!}" name="decline-terms" id="citsci-decline-terms" type="submit">${msg("signInTermsDecline")}</button>
            </div>
        </div>
    </form>
    </#if>
</@layout.registrationLayout>
