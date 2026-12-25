# Security policy

## Billing boundary

Only server-side Stripe price mappings authorize purchases. Checkout links carry no entitlement. Signature verification uses the original payload with a five-minute tolerance. Confirm payments against Stripe before provisioning. Treat partial refunds, resolved disputes, deleted billing identities and failed schedule changes as manual reconciliation cases. Keep new sales closed until these procedures are reviewed and verified.

## Report an issue

Contact support@vibhavgpt.com privately.

Include the version, the browser version and reproduction steps. Do not put private browsing data, account data or filter lists in a public issue.

## Design

- No remote code. Network filter updates are public text data. Shuttle compiles them into declarative rules; it never executes fetched content.
- The optional VPN uses Chrome proxy, privacy and web request APIs. No debugger permission is required.
- `tier` in `src/rules.js` sets the order of all rules. From strongest to weakest: a trusted site, My Filters, your allowed and blocked sites, site switches, harmful-site rules, tracker rules, ad rules.
- Page scripts and stand-in files are packaged and reviewed with each release. A downloaded list can add rules and hiding filters only.
- Vendor rules target third-party subresources. Narrow ad asset filename rules also match same-site subresources.
- New hostnames, CSS selectors, permissions and rule actions require a reviewed extension build.
- Invalid filter updates keep the previous configuration.
- The worker writes the intended state to a journal before it changes rules. It reads Chrome's enabled static rulesets and installed dynamic rules before it publishes the new settings.
- Messages from web pages are accepted only from Shuttle's own content scripts. Panel-only commands also check the sender URL.
- The build step rejects `eval`, `new Function`, remote script tags, high-risk permissions, inline script CSP and invalid rule files.

## Scope

Shuttle cannot protect you from a compromised browser, a malicious extension, a compromised website server or an attacker who controls your device. Identity Protection does not hide your IP address. Harmful Site Blocker is a local heuristic and is not a substitute for browser security updates.
