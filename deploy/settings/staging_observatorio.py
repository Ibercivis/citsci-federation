"""The Observatorio's own local settings, behind HTTPS."""
from urllib.parse import urlsplit

from core_code.settings.local import *  # noqa: F401,F403
from core_code.settings.local import HOST, REST_FRAMEWORK

# DEBUG stays on: seed_local refuses to run without it (deploy/README.md).

# Its own compose file allows localhost only, and HOST is the public address.
ALLOWED_HOSTS = [urlsplit(HOST).hostname]

# Only Caddy reaches this container, so its HTTPS header can be trusted.
# Without it, the Broker refuses the `http://` sign-in addresses Django builds.
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

# The theme trusts production's origin and localhost's, and HOST is this one.
CSRF_TRUSTED_ORIGINS = [HOST]

SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True


# Apache and Caddy both append to X-Forwarded-For. By REMOTE_ADDR alone, every
# visitor is Caddy, and they all share the sign-in form's rate limit.
def visitor_address(request):
    hops = request.META.get("HTTP_X_FORWARDED_FOR", "").split(",")
    if len(hops) < 2:
        return request.META["REMOTE_ADDR"]
    return hops[-2].strip()


RATELIMIT_IP_META_KEY = "staging_observatorio.visitor_address"
REST_FRAMEWORK = {**REST_FRAMEWORK, "NUM_PROXIES": 2}
