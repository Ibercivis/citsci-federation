"""What every application here needs behind the host's HTTPS proxy."""

# Only Caddy reaches these containers, so its HTTPS header can be trusted.
# Without it, the Broker refuses the `http://` sign-in addresses Django builds.
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True

# Apache and Caddy both append to X-Forwarded-For.
PROXIES = 2
