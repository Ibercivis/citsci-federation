"""Geonity's own settings, behind HTTPS."""
from importlib import import_module

# `citsci-api` has a hyphen, so `from ... import *` cannot name it.
_settings = import_module("citsci-api.settings")
globals().update({k: v for k, v in vars(_settings).items() if k.isupper()})

# Only Caddy reaches this container, so its HTTPS header can be trusted.
# Without it, the Broker refuses the `http://` sign-in addresses Django builds.
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

# Django 4+ checks Origin against this list on every HTTPS POST (such as /admin/).
CSRF_TRUSTED_ORIGINS = [_settings.BASE_URL]

SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
ACCOUNT_DEFAULT_HTTP_PROTOCOL = "https"
