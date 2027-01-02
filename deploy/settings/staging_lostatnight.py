"""LostAtNight's own local settings, behind HTTPS."""
import os

from gdalface.settings_local import *  # noqa: F401,F403
from behind_https import *  # noqa: F401,F403
from behind_https import PROXIES

# That module writes its key in the file.
SECRET_KEY = os.environ["SECRET_KEY"]

ALLAUTH_TRUSTED_PROXY_COUNT = PROXIES
ACCOUNT_DEFAULT_HTTP_PROTOCOL = "https"
