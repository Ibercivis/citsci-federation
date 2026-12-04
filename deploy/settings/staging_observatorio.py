"""The Observatorio's own local settings, behind HTTPS."""
from urllib.parse import urlsplit

from core_code.settings.local import *  # noqa: F401,F403
from core_code.settings.local import HOST, REST_FRAMEWORK

# DEBUG stays on, as in every application here: seed_local refuses to run
# without it (ADR-0023).

# Its own compose file allows localhost only, and HOST is the public address.
ALLOWED_HOSTS = [urlsplit(HOST).hostname]

# HTTPS ends at the host's proxy, which tells Django so in this header. Without
# it Django builds `http://` sign-in addresses, and the Broker refuses them.
# The header can be trusted because only Caddy reaches this container.
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

# The theme trusts production's origin and localhost's, and HOST is this one.
CSRF_TRUSTED_ORIGINS = [HOST]

SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True


# Apache and Caddy both append to X-Forwarded-For, so the visitor's address is
# two hops back rather than one. Read by REMOTE_ADDR alone, every visitor is
# Caddy, and they all share the sign-in form's rate limit.
def visitor_address(request):
    hops = request.META.get("HTTP_X_FORWARDED_FOR", "").split(",")
    if len(hops) < 2:
        return request.META["REMOTE_ADDR"]
    return hops[-2].strip()


RATELIMIT_IP_META_KEY = "staging_observatorio.visitor_address"
REST_FRAMEWORK = {**REST_FRAMEWORK, "NUM_PROXIES": 2}
