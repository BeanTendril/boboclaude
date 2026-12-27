# Proposal: renewing the server certificate without port 80

Dec 27, 2026. For the home setup of [android-host.md](android-host.md), where port 80 of the public address belongs to another machine.

## Read this first

**Added by the lead, Dec 27, 2026:** on this home network public port 443, not only 80, belongs to the other machine (the phone uses another public port). So the proposal below does **not** work here: do not remove `disable_tlsalpn_challenge`. What is left is DNS-01 (see "If 443 cannot be used one day"), or forwarding port 80 to this PC for the few minutes of a renewal. The rest holds only for a setup where 443 reaches this Caddy.

## Proposal

**Use what `deploy/windows/Caddyfile` does: TLS-ALPN-01 over port 443, renewed by Caddy itself.** The router and DNS stay as they are.

**First look at the proxy that really runs.** Its Caddyfile may differ from the one here. In it:

- `disable_tlsalpn_challenge` must **not** be there. With that line Caddy can only prove the name over port 80 (HTTP-01), and renewal stops the day port 80 no longer reaches it.
- `disable_http_challenge` should be there.

`Select-String -Path <its Caddyfile> -Pattern 'disable_|:80|http://'` shows it (the path is in the service: `(Get-CimInstance Win32_Service -Filter "Name='caddy'").PathName`).

If it is set to HTTP-01, switching is the first step, and it is yours to do: find out why TLS-ALPN was switched off, try the new file against Let's Encrypt's staging directory (`acme_ca https://acme-staging-v02.api.letsencrypt.org/directory`, with a separate `storage` folder), then take the line out and `Restart-Service caddy`. An `http://` block that passes another machine's challenges on is that machine's affair and can stay.

- The certificate authority connects to **public TCP 443** of the name and asks for the proof inside the TLS handshake. `disable_http_challenge` keeps port 80 out of it, and `auto_https disable_redirects` keeps Caddy from opening it.
- The one condition: public 443 of this name must reach this Caddy, directly, with nothing in between that ends TLS (no CDN or tunnel that decrypts). If the router gives 443 to another machine too, this stops working.
- Caddy renews by itself after about two thirds of a certificate's lifetime.

## What changes in the next years

Let's Encrypt shortens its certificates: 90 days now, [64 days from February 10, 2027 and 45 days from February 16, 2028](https://letsencrypt.org/upcoming-features/). It also [sends no expiry emails any more](https://letsencrypt.org/upcoming-features/). So:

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
