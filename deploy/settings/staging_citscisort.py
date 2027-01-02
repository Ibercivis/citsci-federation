"""CitSciSort's own settings, behind HTTPS, with the React app on the same address."""
from urllib.parse import urlsplit

from config.settings import *  # noqa: F401,F403
from config.settings import FRONTEND_URL
from behind_https import *  # noqa: F401,F403

# The API answers on the React app's address (deploy/Caddyfile.staging).
ALLOWED_HOSTS = [urlsplit(FRONTEND_URL).hostname]

ACCOUNT_DEFAULT_HTTP_PROTOCOL = "https"
