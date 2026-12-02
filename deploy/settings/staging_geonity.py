"""Geonity's own settings, behind HTTPS."""
from importlib import import_module

# `citsci-api` has a hyphen, so `from ... import *` cannot name it.
_settings = import_module("citsci-api.settings")
globals().update({k: v for k, v in vars(_settings).items() if k.isupper()})

# HTTPS ends at the host's proxy, which tells Django so in this header. Without
# it Django builds `http://` sign-in addresses, and the Broker refuses them.
# The header can be trusted because only Caddy reaches this container.
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

# Django 4+ checks Origin against this list on every HTTPS POST (such as /admin/).
CSRF_TRUSTED_ORIGINS = [_settings.BASE_URL]

SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
ACCOUNT_DEFAULT_HTTP_PROTOCOL = "https"
