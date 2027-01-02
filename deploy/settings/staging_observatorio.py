"""The Observatorio's own local settings, behind HTTPS."""
from urllib.parse import urlsplit

from core_code.settings.local import *  # noqa: F401,F403
from core_code.settings.local import HOST, REST_FRAMEWORK
from behind_https import *  # noqa: F401,F403
from behind_https import PROXIES

# DEBUG stays on: seed_local refuses to run without it (deploy/README.md).

# Its own compose file allows localhost only, and HOST is the public address.
ALLOWED_HOSTS = [urlsplit(HOST).hostname]

# The theme trusts production's origin and localhost's, and HOST is this one.
CSRF_TRUSTED_ORIGINS = [HOST]


# By REMOTE_ADDR alone, every visitor is Caddy and shares one rate limit.
def visitor_address(request):
    hops = request.META.get("HTTP_X_FORWARDED_FOR", "").split(",")
    if len(hops) < PROXIES:
        return request.META["REMOTE_ADDR"]
    return hops[-PROXIES].strip()


RATELIMIT_IP_META_KEY = "staging_observatorio.visitor_address"
REST_FRAMEWORK = {**REST_FRAMEWORK, "NUM_PROXIES": PROXIES}
