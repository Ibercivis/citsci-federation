"""LostAtNight's own local settings, behind HTTPS."""
import os

from gdalface.settings_local import *  # noqa: F401,F403

# That module writes its key in the file.
SECRET_KEY = os.environ["SECRET_KEY"]

# Only Caddy reaches this container, so its HTTPS header can be trusted.
# Without it, the Broker refuses the `http://` sign-in addresses Django builds.
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

# Apache and Caddy both append to X-Forwarded-For.
ALLAUTH_TRUSTED_PROXY_COUNT = 2

SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
ACCOUNT_DEFAULT_HTTP_PROTOCOL = "https"
