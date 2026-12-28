# The door of the own server (Phase 12.1a): Caddy with the DuckDNS part, so it can prove a free name by DNS and never needs
# port 80 or 443 (they belong to another product there). It gets and renews the HTTPS certificate by itself.
FROM caddy:2-builder-alpine AS build
RUN xcaddy build --with github.com/caddy-dns/duckdns@v0.5.0

FROM caddy:2-alpine
COPY --from=build /usr/bin/caddy /usr/bin/caddy
