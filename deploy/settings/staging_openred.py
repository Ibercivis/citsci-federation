"""OpenRed's own settings, behind HTTPS."""
from openred.settings import *  # noqa: F401,F403
from openred.settings import FRONTEND_URL

# HTTPS ends at the host's proxy, which tells Django so in this header. Without
# it Django builds `http://` sign-in addresses, and the Broker refuses them.
# The header can be trusted because only Caddy reaches this container.
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

# DEBUG stays on for seed_local, which in openred.settings turns off cookie
# security and opens credentialed CORS to every origin.
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
ACCOUNT_DEFAULT_HTTP_PROTOCOL = "https"
CORS_ALLOW_ALL_ORIGINS = False
CORS_ALLOWED_ORIGINS = [FRONTEND_URL]
