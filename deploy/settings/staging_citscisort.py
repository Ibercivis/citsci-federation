"""CitSciSort's own settings, behind HTTPS, with the React app on the same address."""
from urllib.parse import urlsplit

from config.settings import *  # noqa: F401,F403
from config.settings import FRONTEND_URL

# DEBUG stays on, as in every application here: seed_local refuses to run
# without it (ADR-0023). Its settings turn the secure cookies on only when
# DEBUG is off, so they are turned on here.

# The proxy serves the API under the React app's own address, at /api, /admin
# and /static, so that one hostname is the only one Django answers.
ALLOWED_HOSTS = [urlsplit(FRONTEND_URL).hostname]

# HTTPS ends at the host's proxy, which tells Django so in this header. The
# header can be trusted because only Caddy reaches this container.
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
ACCOUNT_DEFAULT_HTTP_PROTOCOL = "https"
