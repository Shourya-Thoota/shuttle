# Privacy policy

## Optional services in 2.0

Schedules, site profiles and bypass rules stay on this browser. The session event list stores up to 30 alert categories and times without URLs. Explicit broken-site reports share an account ID, hostname, category and optional description. See the website billing terms for payment records, purchased data and deletion. Payment forms are hosted by Stripe.

Last updated: 25 December 2026

Shuttle is a local-first browser extension. It blocks ads, trackers and harmful pages on your device. It has no account requirement, no analytics and no advertising. It offers an optional VibhavGPT account for settings sync and the VPN. Firefox asks for your consent before the first sign-in, and you can take it back in the add-on settings.

## What Shuttle stores

Shuttle uses `chrome.storage.local` for:

- Protection settings, your filter lists and the filtering level.
- Site rules, blocked sites, allowed sites and the items you chose to always hide.
- Your My Filters text and the addresses of lists you added.
- Downloaded list updates, their revision, the last check time and the last error.
- The total number of blocked requests.
- Your layout, theme and setup choices.
- The local debug log (last 300 events) and change log (last 40 changes).

Shuttle uses `chrome.storage.session` for the current tab's appearance, its optional Device Control profile and the requests that Shuttle blocked in that tab. That record holds up to 150 blocked addresses, so the panel can show what was blocked. The browser clears session storage when the browser closes. Closing a tab removes that tab's values.

Removing Shuttle deletes its local storage.

## Network requests

Shuttle makes network requests only for filter maintenance and optional features:

- **Filter updates.** Daily and manual updates contact `api.github.com` and `raw.githubusercontent.com` for the public lists you turned on, such as EasyList and the uBlock filters. Some language lists come from `easylist.to` or `easylist-downloads.adblockplus.org`. A list you add by address comes from that address. These servers receive normal request data, including your IP address. Shuttle sends no credentials or referrer and keeps only the compiled filters. You can turn off **Update every day** in Filter Lists.
- **First install.** Shuttle reads your browser languages once, on this device, to choose language lists.
- **Release check.** The About page can contact `api.github.com` for published version numbers.
- **Optional sync.** If a build sets `SHUTTLE_SYNC_URL`, the Account & Sync page can contact that server. The server stores the account ID, profile details, settings and totals you choose to sync. The public release points to the Shuttle website. Signing in enables sync, which includes one number: how many requests Shuttle blocked.

Shuttle has no analytics, telemetry, crash reporting or remote executable code. It does not sell data.

## Page access

Shuttle uses host permissions for HTTP and HTTPS pages to:

- Apply network rules through `declarativeNetRequest`.
- Hide ad elements with CSS, and remove ads from page data on some sites.
- Close tabs and windows that match an ad pop-up filter.
- Find unlisted placements, tracking pixels and harmful page signals locally.
- Clean tracking parameters in page links.
- Read and change the page colors, font and text size when you use Appearance.
- Read the current tab hostname in the panel.

Content scripts do not run on the browser's internal pages or other restricted pages.

## Harmful Site Blocker

Harmful site detection runs locally. Shuttle checks the URL and page markup for lookalike domains, punycode, brand impersonation, deceptive links, risky downloads, scareware and unsafe credential forms. It sends no URL or page content to a server. A manual block page shows the reason and offers a one-tab bypass. The bypass ends when the tab closes.

## Identity Protection

Identity Protection is optional. It removes outgoing Cookie and Referer headers and incoming Set-Cookie headers on third-party subresource requests. It also removes selected client hints on those requests and gives pages common or slightly changed browser details, depending on the level you choose. These changes happen in the browser, and the choice stays there. It does not hide your IP address and cannot erase data already disclosed.

## Device Control

Device Control is optional. It stores a per-tab profile in session storage and adds a per-tab request rule. A page script sets the selected browser information in the document. The selected information is visible to websites. The profile is excluded from sync and cleared on reset, tab close or browser exit. Shuttle does not use the browser's debugger and cannot change the viewport.

## VPN bypass and test pages

The VPN bypass list is local to your account on this browser. Listed hosts use your ordinary connection, IP address and DNS behavior. They do not receive gateway filtering. The extension handles AMTSO’s harmless phishing check locally by URL while connected. A short-lived, session-scoped hostname digest can identify confirmed gateway refusals for a warning page. These checks do not record full browsing URLs.

## Appearance and Reader Mode

Appearance stores theme, typeface and text size in session storage for the tab. Reader Mode extracts an article locally with Mozilla Readability. Shuttle does not send article text to a server or keep a reading history. Reader Mode can load images from their original hosts.

## My Filters

My Filters are stored locally and applied on your device. Shuttle does not send them anywhere. If you enable optional sync, they are part of the settings you choose to sync. The addresses of lists you add stay on this browser.

## Local count, debug log and change log

The browser tells Shuttle when a request was blocked. Shuttle counts these requests on this device. **Live requests** in Activity shows what open pages load. It keeps those rows only while that page is open and does not save them. Shuttle also stores a debug log of recent page events (up to 300) and a change log of the last 40 setting changes. The debug log can include hostnames but not request URLs. The change log omits website names. These logs stay in local browser storage and can be cleared from Dashboard → Activity and Dashboard → About.

If you sign in, sync adds the number of blocked requests to a total on your account. That includes requests this browser counted while nobody was signed in. The server keeps the total, and for each installation a random ID, its last number and the time it arrived. It receives no addresses, sites or categories with it. Pause automatic sync to stop the uploads. **Delete all synced history** in Activity sets the total back to 0, and deleting your Shuttle account data removes it.

Activity history is off by default. When enabled, Shuttle keeps up to 30 UTC days of blocked requests grouped into ads, trackers and other blocks. No URLs, content or queries enter this chart. A separate switch shares saved totals, a random chart ID and device name with your signed-in account. Signing out separates that account from guest activity. Disabling collection retains existing totals until expiry. Deleting a device or all synced data requires a successful connection for cloud deletion. Other devices apply deletions on their next successful activity sync. Local cleanup runs when the browser is running.

Automatic account sync runs about every five minutes, at startup and sign-in, on reconnection and after changes. Pause automatic sync in Activity or use Sync now in Account & Sync. Activity sharing can be switched off independently. VPN credentials, login tokens and installation proofs are excluded from synced settings.

## Link Cleaner

Link Cleaner processes link destinations and single URLs in page copy and paste events locally. It keeps local totals without clipboard history. Checking a short URL explicitly sends it to an optional helper on this computer. The helper requests redirect destinations directly outside the browser VPN without cookies. Each host can see the request and ordinary IP. Shuttle does not receive the link.

## Children

Shuttle is a general-purpose browser tool. It does not collect personal information from anyone, including children.

## Changes

This policy changes with the extension. The repository history shows each change. See https://shuttle.vibhavgpt.com/policies.html#privacy for the website policy.

## Contact

Contact support@vibhavgpt.com for help.

The optional VPN routes supported browser traffic through an available gateway in the United States or Canada. Geo Spoof is optional. On supported secure pages already granted location permission, it supplies approximate city coordinates during verified sessions. While Geo Spoof is on, bypassed sites and pages without a verified VPN location get no location. The feature does not change system GPS. Permission prompts require manual approval in site settings. The location selection, bypass rules and option are stored locally. The gateway authenticates the browser, resolves destinations, applies threat rules and records device/account byte totals. It does not decrypt HTTPS or store a browsing-history log. The latest denied destination may be held as a session-specific hash for 20 seconds. Security events expire after 30 days. When signed in, the VPN view uses api.ipify.org to display your disconnected IP. Exit checks use api.ipify.org or checkip.amazonaws.com. Gateways periodically report per-session byte samples to display speeds. Account traffic, browser-local addresses and other applications can use different routes. [Policies and data deletion](https://shuttle.vibhavgpt.com/policies.html).

An incorrect-block report includes only the domain, reason and note the user explicitly submits, account ID and review state. Reports and account security events are purged after 30 days on gateway heartbeat. The separate VM egress meter stores interface counters, month and boot ID. See [the VPN policies](https://shuttle.vibhavgpt.com/policies.html#vpn-review).
