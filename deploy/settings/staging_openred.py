"""OpenRed's own settings, behind HTTPS."""
from openred.settings import *  # noqa: F401,F403
from openred.settings import FRONTEND_URL
from behind_https import *  # noqa: F401,F403

ACCOUNT_DEFAULT_HTTP_PROTOCOL = "https"

# With DEBUG on, openred.settings opens credentialed CORS to every origin.
CORS_ALLOW_ALL_ORIGINS = False
CORS_ALLOWED_ORIGINS = [FRONTEND_URL]
