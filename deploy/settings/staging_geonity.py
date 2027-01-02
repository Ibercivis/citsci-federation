"""Geonity's own settings, behind HTTPS."""
from importlib import import_module

# `citsci-api` has a hyphen, so `from ... import *` cannot name it.
_settings = import_module("citsci-api.settings")
globals().update({k: v for k, v in vars(_settings).items() if k.isupper()})

from behind_https import *  # noqa: E402,F401,F403

# Django 4+ checks Origin against this list on every HTTPS POST (such as /admin/).
CSRF_TRUSTED_ORIGINS = [_settings.BASE_URL]

ACCOUNT_DEFAULT_HTTP_PROTOCOL = "https"
