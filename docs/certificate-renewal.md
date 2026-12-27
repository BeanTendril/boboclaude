# Proposal: renewing the server certificate without port 80

Dec 27, 2026. For the home setup of [android-host.md](android-host.md), where port 80 of the public address belongs to another machine.

## Proposal

**Keep what `deploy/windows/Caddyfile` does now: TLS-ALPN-01 over port 443, renewed by Caddy itself.** Nothing on the router, DNS or proxy has to change. What is missing is only a way to notice when a renewal stops working.

- The certificate authority connects to **public TCP 443** of the name and asks for the proof inside the TLS handshake. `disable_http_challenge` keeps port 80 out of it, and `auto_https disable_redirects` keeps Caddy from opening it.
- The one condition: public 443 of this name must reach this Caddy, directly, with nothing in between that ends TLS (no CDN or tunnel that decrypts). If the router gives 443 to another machine too, this stops working.
- Caddy renews by itself after about two thirds of a certificate's lifetime.

## What changes in the next years

Let's Encrypt shortens its certificates: 90 days now, [64 days from February 10, 2027 and 45 days from February 16, 2028](https://letsencrypt.org/ca/upcoming-features/). It also [sends no expiry emails any more](https://letsencrypt.org/2025/12/02/from-90-to-45.html). So:

1. Keep Caddy up to date. Fixed renewal intervals of old clients will not do.
2. The PC must be on, or woken, often enough: with 45 days, renewal starts about 15 days before the end. A PC that was off for longer gets a new certificate when Caddy starts again, if 443 reaches it.
3. **Look at it.** `deploy/windows/check.ps1` already reports `BAD` when fewer than 10 days are left. Proposed next step, not built: run it once a day as a scheduled task and show its `BAD` lines as a Windows notification or in Tasmeer Multi.

## If 443 cannot be used one day

**DNS-01** needs no open port at all: the proof is a TXT record. The price:

- Caddy needs the module of the DNS provider, which the official download does not have: a custom build, to be rebuilt at every update.
- An API key of the DNS account has to lie on this PC. Use one that may only write the challenge record, or delegate `_acme-challenge` with a CNAME to a zone that holds nothing else (`dns_challenge_override_domain`).

Not proposed: taking port 80 back or forwarding `/.well-known` from the other machine. It ties the certificate to a second computer being on and set up right.

## Not tried

No certificate was issued or renewed for this proposal. The HTTPS test (`android/mock-host/gateway.cjs --https`) uses a throwaway authority of its own, so it says nothing about ACME.
