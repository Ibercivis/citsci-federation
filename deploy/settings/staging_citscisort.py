"""CitSciSort's own settings, behind HTTPS, with the React app on the same address."""
from urllib.parse import urlsplit

from config.settings import *  # noqa: F401,F403
from config.settings import FRONTEND_URL

# DEBUG stays on for seed_local (deploy/README.md). Its settings turn the secure
# cookies on only when DEBUG is off, so they are turned on here.

# The API answers on the React app's address (deploy/Caddyfile.staging).
ALLOWED_HOSTS = [urlsplit(FRONTEND_URL).hostname]

# Only Caddy reaches this container, so its HTTPS header can be trusted.
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
ACCOUNT_DEFAULT_HTTP_PROTOCOL = "https"
