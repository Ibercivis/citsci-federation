<#--
  The layout of every HTML mail the Broker sends, with the look of the
  Cuenta ibercivis design (issue #551). It replaces the layout of the `base`
  email theme. The template of each mail and its words stay Keycloak's and the
  realm's. "The email theme" in `broker/README.md` says what this file may
  change.
-->
<#macro emailLayout>
<#-- The preheader: the line a mail program shows after the subject. Its key is
     `preheader.` and the name of the mail's template, for example
     `preheader.email-verification`. A mail without such a message has none. -->
<#assign mailName = .main_template_name?keep_after_last("/")?keep_before_last(".")>
<#assign preheaderKey = "preheader." + mailName>
<#assign preheader = msg(preheaderKey)>
<!DOCTYPE html>
<html lang="${locale.language}" dir="${(ltr)?then('ltr','rtl')}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<style>
  body { margin: 0; padding: 0; background: #f3f6f8; }
  .ib-body { color: #17354d; font-family: "Instrument Sans", helvetica, arial, sans-serif; font-size: 16px; line-height: 22px; }
  .ib-body h1 { margin: 0 0 16px; color: #003a6c; font-family: "Raleway", "Instrument Sans", helvetica, arial, sans-serif; font-size: 26px; font-weight: 700; line-height: 33px; }
  .ib-body p { margin: 0 0 24px; }
  .ib-body a { color: #003a6c; font-weight: 600; word-break: break-all; }
  .ib-body a.ib-button { display: inline-block; padding: 16px 24px; border-radius: 10px; background: #003a6c; color: #ffffff; font-size: 15px; font-weight: 700; line-height: 20px; text-decoration: none; word-break: normal; }
  .ib-body .ib-help { color: #5b7082; font-size: 13px; line-height: 18px; }
  .ib-body .ib-help a { font-weight: 400; }
  .ib-footer { color: #5b7082; font-family: "Instrument Sans", helvetica, arial, sans-serif; font-size: 12px; line-height: 16px; }
</style>
</head>
<body>
<#if preheader != preheaderKey>
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${preheader}</div>
</#if>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f3f6f8;border-top:6px solid #003a6c;">
<tr><td align="center" style="padding:32px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:#ffffff;border:1px solid #d3dee5;border-radius:20px;">
<tr><td style="padding:32px 32px 0;">
<img src="${url.resourcesUrl}/img/ibercivis-logo.png" width="160" height="33" alt="ibercivis" style="display:block;border:0;">
</td></tr>
<tr><td class="ib-body" style="padding:24px 32px 8px;color:#17354d;font-family:'Instrument Sans',helvetica,arial,sans-serif;font-size:16px;line-height:22px;">
<#nested>
</td></tr>
</table>
<p class="ib-footer" style="margin:16px 0 0;color:#5b7082;font-family:'Instrument Sans',helvetica,arial,sans-serif;font-size:12px;line-height:16px;">${msg("mailFooter")}</p>
</td></tr>
</table>
</body>
</html>
</#macro>
