"""LostAtNight's own local settings, behind HTTPS."""
import os

from gdalface.settings_local import *  # noqa: F401,F403

# That module writes its key in the file.
SECRET_KEY = os.environ["SECRET_KEY"]

# HTTPS ends at the host's proxy, which tells Django so in this header. Without
# it Django builds `http://` sign-in addresses, and the Broker refuses them.
# The header can be trusted because only Caddy reaches this container.
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

# Apache and Caddy both append to X-Forwarded-For, so the visitor's address is
# two hops back rather than one.
ALLAUTH_TRUSTED_PROXY_COUNT = 2

SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
ACCOUNT_DEFAULT_HTTP_PROTOCOL = "https"
