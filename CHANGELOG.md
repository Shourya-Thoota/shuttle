# Shuttle releases

## 2.7.6 · January 1, 2027

- Shuttle's website moved to [shuttle.vibhav.app](https://shuttle.vibhav.app), and VibhavGPT is now called Vibhav. You stay signed in, your settings and VPN allowance stay the same, and the former address keeps working.
- The AI answers filter works on its own, even when Ad Block is off or low. Other parts of the search page stay in place next to a hidden ad. It now hides Google's AI sidebar too, and closes the empty space an AI answer leaves behind.
- The sign-in page follows your light or dark theme, dropdowns have a new glass look, and registering a browser for the VPN is simpler.
- The blocked total no longer adds hidden ad boxes or closed anti-ad-blocker pop-ups. It counts blocked requests and harmful site warnings.
- One click on Connect or Disconnect counts once, and the VPN buttons in the dashboard are easier to read.

## 2.7.4 · December 26, 2026

- Helpers for big websites, in Dashboard → Protection, shows one plain outline icon next to each site's name. The helpers work the same.
- The pictures of Shuttle show only Shuttle and demo pages that we made ourselves.

## 2.7.3 · December 26, 2026

- Geo Spoof handles Chrome permission prompts, watches, cache expiry and server changes. When enabled it withholds location until a verified VPN location is available, including on bypassed sites. Turn it off to restore normal location access.
- VPN speed readings use gateway traffic samples and are less sensitive to clock differences and slow requests.
- Identity Protection offers Standard, Advanced and Maximum profiles. Open Protection for site exceptions, session reset and optional Intl time formatting.
- Cookie Notices works independently of Ad Block. The popup has fewer shortcuts and the dashboard puts VPN and site rules up front.
- Device Control shows plain outline icons for systems and browsers. Android and Linux keep their marks.

## 2.7.2 · December 26, 2026

- Give the buttons in Shuttle's messages the glass look: a rounded Reload tab button and a round close button.
- Remove the green countdown line around messages. They still close by themselves, and wait while the pointer is on them.

## 2.7.1 · December 26, 2026

- Store all ad-blocking fixes in plain text. A few held encoded text, which browser stores don't allow. The build now refuses such text.
- Ship the page scripts with their full names and lines, so anyone can read them.
- Fix two cookie-notice settings that were cut in the wrong place.

## 2.7.0 · December 26, 2026

- Keep one blocked total on your VibhavGPT account. Every browser you sign in to adds to it, and it stays when you update, reinstall or load a new ZIP. What this browser counted before you signed in comes along.
- See the total in Account & Sync, in Overview and on the website's account page. It is a number only, without addresses or sites. Without an account, the count stays in this browser as before.
- Delete all synced history also sets the total back to 0.

## 2.6.1 · December 26, 2026

- Include the search files in the source package. The one for 2.6.0 left them out, so nobody could build it. The extension itself works the same.

## 2.6.0 · December 26, 2026

- Search the dashboard. Type what you want to change, or press / first, and Shuttle opens that setting and marks it.
- Use the same switches everywhere in place of the old checkboxes. Agreements keep a checkbox.
- Fix the dashboard menu: every item stays in reach in low windows, Activity no longer comes and goes, and the page no longer moves sideways when you change the layout.
- Tidy the account card, and keep messages clear of the buttons and the search bar.
- VPN servers: open more connections at once, answer new ones without waiting, and keep the full speed of the plan. Pages that stopped with a tunnel error load again. This part arrives with the server update, not with the extension.

## 2.5.1 · December 25, 2026

- YouTube: hide the “Experiencing interruptions?” message that kept coming back, in every YouTube language. Useful messages in the same place, like “Saved to playlist”, still show.
- Firefox: apply the filters that check the text of a box. They had no effect there.

## 2.5.0 · December 25, 2026

- Firefox: add the VPN, the optional account and settings sync. Blocking still needs no account.
- Firefox: ask for consent before the first sign-in. Taking it back in the add-on settings signs out and ends the VPN.
- Firefox: private windows use the VPN only after you allow Shuttle to run there. The panel says so.
- The website accepts sign-ins from the Firefox version.

## 2.4.2 · December 25, 2026

- Opera: store the lookup tables as JSON, because the Opera store accepts no .bin files.
- Give the license files in the package a .txt ending and use a PNG logo.

## 2.4.1 · December 25, 2026

- Name the VPN in the extension's name and description. The VPN itself has not changed. The Firefox build keeps its old name, because it has no VPN.

## 2.4.0 · December 25, 2026

### Design

- Redraw the panel, the dashboard and the warning page as clear glass, for light and dark. Reduce transparency gives solid panels.
- Add two layouts. Simple shows one large button, four switches and the VPN. Full keeps every control. Existing users stay on Full, and new installs start with Simple.
- Add a short setup on the first run: colors, layout, strength, VPN and sign-in. Every step can be skipped, and About runs it again.
- Darken small text so that it stays readable on glass.
- Add builds for Microsoft Edge, Opera and Firefox. The Firefox build only blocks: it has no VPN and no account.
- Shuttle now needs Chrome 128 or newer.

### Blocking

- Improve the ad-blocking algorithm. A new compiler reads more filter types and drops fewer of them.
- Remove sponsored cards, native ads and affiliate tiles from MSN.
- Hide the paid articles on The Independent and the empty sponsor banner on GOAL. Stop the ad-blocker wall on the New York Post.
- Take ads out of YouTube videos, playlists, Shorts, search and the home page before the page reads them.
- Add filter sets for ads, privacy, harmful sites, cookie notices and pop-in boxes: 119,104 ad and tracker hosts, and page filters for more than 15,000 sites.
- Run packaged scripts on the sites that need them. They finish in under a millisecond on ordinary pages.
- Answer more blocked scripts with harmless local files, so fewer pages stop.

### Fixes

- Show the warning page for scam sites on a filter list, and let **Visit Anyway** open them.
- Keep a new tab open when a page on a listed site opens its own page.
- Make Hide Element wait for settings on a new install instead of doing nothing.
- Name replaced requests as “replaced” in the live request list.

### License

- The extension now includes GPL code, so Shuttle as a whole is distributed under the GNU GPL, version 3. The files that Shuttle's authors wrote are also available under the MIT License. See README.md and THIRD-PARTY.md.

## 2.3.0 · December 24, 2026

### Blocking

- Use the full EasyList and EasyPrivacy with their exceptions: 117,340 ad and tracker hosts, and page filters for more than 8,600 sites.
- Hide ads in every frame, not only in the main page. Pages cannot remove the hiding styles.
- Close ad pop-ups and pop-unders.
- Remove the ad schedule from YouTube video responses.
- Close the empty box that a blocked ad leaves.
- Answer pages that wait for a blocked ad script, so fewer pages stop or show a warning.
- Change one site or pause without rebuilding a filter list, so switches act at once.

### Filter lists

- Add lists for 16 languages and regions. A new install turns on the lists for your browser languages.
- Add optional lists for cookie notices, pop-in boxes, social buttons, chat bubbles and AI add-ons.
- Update the lists every day between releases.
- Add your own filter list or hosts file by address.
- Read more filter types in My Filters, such as `$popup`, `$important`, `$removeparam`, `:has-text()`, `:upward()` and `:style()`. Mistakes show their line number.

### Controls

- See each blocked host in the panel. Allow or block it on that site or on every site.
- Open Site controls to block pop-ups, scripts, other sites' frames, web fonts or media on one site.
- Always hide: pick anything on a page and it stays hidden. You can undo it.
- Watch live requests in Activity to find out why something is missing.
- Show the number of blocked requests on the toolbar icon.
- Hide something or pause a site from the right-click menu or with a keyboard shortcut.

### Design

- Rebuild the panel and the dashboard. Site Rules is one page, and Protection is in clear groups.
- Fix the dashboard on narrow screens and make blue text readable in dark mode.

### Removed

- Efficiency Mode and the separate Data Saver switches. The faster engine is always on.
- Trusted Sites and Custom Rules as separate pages. Your entries moved to Site Rules and My Filters.

## 2.1.1 · Pending approval

- Pause Ad Block for minutes, hours or until you resume. The timer is separate from Shuttle VPN.
- Open Website Rules from the popup to search domains, manage exceptions and set per-site filtering.
- Choose fonts with buttons. See new Yahoo and YouTube comparisons on the website.
- Use support@vibhavgpt.com for support and privacy requests. VibhavGPT provides Shuttle.

## 2.1.0 · Pending approval

- Manage all gateways with the same lifecycle, capacity and provider controls. Plan retirements and adjust metered budgets remotely after upgrading.
- Pick live locations on dedicated country and server screens, see scheduled changes and dismiss top notices.
- Require external reachability and commissioning, account for shared spending and manage sales per product.

## 2.0.0 — Beyond Protection

- Add a live public server map, a browser-to-server VPN illustration and a dedicated operator workspace with shared hosting budgets, per-server location editing and checkout controls.
- Add country-based server selection, a compact usage meter, measured recent throughput, a second exit verification service and atomic browser replacement.
- Stage extension downloads for explicit approval. Add sign-in handoff, agreement review and optional data packs during new subscription checkout.

- Add Virginia, Smart Connect, optional failover and browser-level Kill Switch controls. Free monthly data applies in Virginia. Free accounts use packs on premium routes unless an administrator grants access.
- Separate provider accounting and monthly allowances from purchased balances. Add per-account server exceptions, timed plan grants, operator incidents and compatibility review.
- Add Website Rules, ten-minute ad exceptions, seven site presets, Data Saver and a third-party device hint control. Expand the walkthrough and route comparison.
- Add separate server health, registration, staged access, safe shutdown checkpoints and Stripe setup controls.
- Share navigation across pages and link directly to the Chrome Web Store.
- Recheck proxy errors through the selected exit, coalesce retries and restore the VPN badge only on verification.
- Add local connection schedules, site profiles, session security events and bypass controls.
- Add standalone pricing, optional hosted billing, persistent pack balances, service status and support.
- Introduce operator sales limits, audited plan grants and announcements. Billing starts closed.

## 1.7.0 — Refined

- Added a browser-local VPN bypass list and a separate URL check for the AMTSO desktop phishing simulation.
- Hardened threat-feed validation, live reload, gateway warnings and operator telemetry.

- Simplified Ad Block and Intelligent Analysis, updated the Chicago VPN dial and made page appearance changes reversible.
- Fixed incomplete page loads after Visit Anyway. Permanent site exceptions remain separate.
- Added optional 30-day activity charts and separate sharing consent, five-minute settings sync and stale-upload protection.
- Updated installation, comparisons, branding and missing-page handling. Added a standalone extension export.

## 1.6.1 — A New Orbit

- Check Device Control responses and compatible profiles. Separate webpage previews from saved choices and restore them reliably on reload.
- Show unverified connections and held proxies accurately. Require explicit first-payment evidence for paid allowances.
- Show operators the deployed agreement, routing, heartbeat and capacity checks. Verify service changes after saving.
- Refresh the homepage, reading demo, account usage view, download checksum and manual update instructions. US-1 remains in testing.

## 1.6.0 — A New Orbit

Complete product-wide redesign and unified design system across the Chrome extension popup, extension dashboard, website, website account dashboard, download page, onboarding walkthrough, harmful-site and VPN misuse warning pages, and Operator Panel. Introduces the two-panel extension popup (Browsing Protection on the left with all 7 core features immediately visible and inline expandable controls; Shuttle VPN on the right in Midnight Navy with an animated delta-wing Shuttle orbit and collapsible single-panel mode when signed out), a 5-item bottom navigation bar separating Shuttle Settings from webpage Appearance, custom SVG icons throughout, an interactive popup showcase and before/after slider on the website, and a single canonical design-token stylesheet. Preserves 100% compatibility with the installed 1.5.0 Azure US-1 gateway, Railway backend, PostgreSQL schema, VPN API contracts, legal approval digest (`site/policies.html`), membership entitlements, and operator authentication — no Azure changes, environment variable changes, or database migrations required.

## 1.5.0 — Website operations and VPN recovery

Moved administration out of the extension, added policy approval before routing, operator-audited account erasure, independent retention cleanup and stronger browser protection-hold recovery. The website adds an account dashboard and a download page that serves the current extension ZIP.

## 1.4.0 — Shuttle VPN

Eligible VibhavGPT accounts can enroll directly when US-1 opens. Added reservation reconciliation, clearer usage, persistent connection warnings, held-routing controls, short membership refreshes, account safeguards, verified website downloads and fail-safe VM metering.

## 1.3.0 — US-1 controlled rollout

Credential rotation preserves active transfers. Chrome recovers underlying routing after a restart. The gateway now monitors VM egress independently.

## 1.2.0 — US-1 private VPN beta

Temporary Chrome proxy sessions, a metered US-1 gateway, enforced private access, remote revocation and staged Azure deployment.

## 1.1.0 — VPN plan preview

- Compare VibhavGPT plans and model monthly VPN usage on the Shuttle website.
- The popup adds timed Pause and Resume controls and a VPN view. Signed-in users can see their server-reported allowance and reset date.
- Dashboard adds device management and versioned agreement review for invited testers.
- Corrected outdated allowances and tightened sign-in handling. US-1 routing is closed in this preview.


# 1.0.1

- Choose Low, Medium or Maximum under Ad Block to adjust intelligent placement detection.
- The setup tour illustrates the controls and the website shows the current popup in both themes.

# 1.0.0 · Stable release

- **My filters**: a full editor for Adblock-style network and cosmetic filters, with live counts, line-numbered errors and a syntax guide. Rules follow the power switch and use clear priorities.
- **Complete settings panel**: the dashboard exposes every protection, collection, site rule, appearance option and local data control. About adds privacy links and a full reset.
- **Chrome Web Store ready**: Manifest V3, version 1.0.0, Chrome 120+, no `debugger` permission, lean permissions, a fixed content security policy, store checks in the package step, privacy and security policies, and a reproducible ZIP.
- **Lighter Device Control**: changes the browser and operating system a tab reports through per-tab request rules and a page script. Mobile viewport emulation and the debugger notice are removed.
- Appearance keeps theme, font, text size and Reader Mode without viewport resizing.
- Custom filters and harmful-site lists are included in settings backup, sync and reset.
- The store build hides Account & Sync unless `SHUTTLE_SYNC_URL` is set.
- The store build keeps the local debug log, change history and block count. It does not request `declarativeNetRequestFeedback`, because Chrome limits that permission to unpacked extensions.

# Alpha 15.5 · 0.15.5

- **Optional VibhavGPT Account & Cross-Device Sync**: Added completely optional VibhavGPT sign-in in Dashboard → Account & Sync to sync Shuttle settings, lifetime block counts, and Efficiency Mode stats across devices via Shuttle's Railway PostgreSQL database. Receives account ID, profile info, and live paid status, refreshing automatically every 10 minutes and on changes.
- **Shorter, Simpler Popup Descriptions**: Rewrote all popup toggle descriptions in crisp plain English so every line fits cleanly without truncation while keeping the popup compact.
- **Bug Fixes**: Fixed `tabs.onUpdated` lifetime counter to exclude non-blocking compatibility rules, updated `/health` server version, and aligned release ordering (`Alpha 14.5` → `Alpha 15` → `Alpha 15.5`).

# Alpha 15 · 0.15.0

- **New Continuous Flying Animation**: When protection is off, the Shuttle craft rests still and grayscale; when turned on, it glides in full-color continuous flight with streaming starlight speed lines and a pulsing plasma engine jet.
- **Aggressive Ad-Gap Collapsing**: Walks up to 10 ancestor levels to collapse empty ad wrappers, nested spacers, and reserved `min-height` containers so blank spaces disappear cleanly while still reopening if real editorial content arrives.
- **Universal Cookie Auto-Reject**: Identity Protection now automatically declines optional cookies on ALL websites using both known CMP selectors and a universal consent-dialog heuristic.
- **Undetectable Anti-Adblock Defense**: Automatically dismisses "disable your ad blocker" modal walls and restores locked page scrolling and blur filters.
- **CNAME Cloaking Protection**: Identity Protection now strips cookies, referrers, and `Set-Cookie` headers on first-party subresources routed through known CNAME-cloaked tracker subdomains (`smetrics.*`, `metrics.*`, `omtrdc.*`, `eulerian.*`, `kameleoon.*`, `pardot.*`, etc.).
- **Viewable & Downloadable Debug Logs**: Inspect every blocked ad, collapsed gap, declined cookie banner, anti-adblock dismissal, and harmful-site block in Dashboard → Activity, with category filters and one-click JSON/CSV export.
- **Concrete Efficiency Mode Savings**: Dashboard now displays real measured Efficiency Mode stats (estimated CPU ms saved, background tabs slept, inert subtrees skipped, scroll frames protected, and mutations batched).
- Removed the `AI` badge next to Intelligent Analysis and transitioned release naming to the Alpha channel.

# Alpha 14.5 · 0.14.5

- **Real Popup Website Preview & Tail-Locked Flying Animation**: Updated the website hero preview to match the real Shuttle popup UI (with Efficiency, Harmful Blocker, 4 protection rows, and Lifetime ads blocked) and wrapped the shuttle craft and its plasma tail in `.craftBody` so the white thruster tail moves in lockstep with the shuttle during flight.
- **Stronger Ad-Gap Collapsing**: Expanded `collapseAround` to ignore small AdChoices/close `<svg>`/`<a>`/`<button>` badges, `<br>`/`<hr>` spacers, and empty `<iframe>`/`<ins>` placeholders up to 14 ancestor levels so remaining blank ad spaces collapse cleanly.
- **Pie Adblock & Login Policy Comparison**: Added Pie Adblock to the website comparison chart along with a new **Requires login / account** row highlighting that Shuttle never requires a login for anything other than the optional VPN (coming soon).
- **Lifetime Ads Blocked Counter**: Added a persistent `lifetimeBlocks` counter displayed at the bottom of the popup, in Dashboard → Overview, and in Dashboard → Activity.

# Alpha 13 · 0.13.0

Added the Railway-deployable Shuttle showcase website (`site/` + `railway.json`) right inside the repository with smooth scroll animations, Shuttle branding, and an interactive orbital power-dial demo. Strengthened Intelligent Analysis to detect and remove containers explicitly labeled Advertisement, Advertising, Sponsored, Promoted, Paid Partnership, or Ads by across nested elements while protecting editorial articles. Added ChatGPT (`chatgpt.com` and `chat.openai.com`) cosmetic and network ad-blocking rules to the built-in blocklist, and updated repository links to `https://github.com/Shourya-Thoota/shuttle`.

# Alpha 12 · 0.12.0

Added the new Harmful Site Blocker toggle with multi-layer local threat detection: catches known unsafe hosts, deceptive '@' credential-trap URLs, punycode/IDN homographs, brand impersonation and typosquatting across 30+ major services, suspicious TLD/IP/download lures, and live on-page scareware, wallet-drainer, and cross-origin credential-harvesting forms. Navigating to a flagged site opens a full-screen Shuttle Block Page showing the risk score, triggered reasons, Go Back Safely, Visit Anyway (session bypass), and Unblock Permanently. Added a dedicated Harmful Sites page in the Dashboard to add, edit, unblock, or remove sites.

# Alpha 11 · 0.11.0

Smoother 10-stop GPU-composited orbital launch and retro-landing animations with dual shockwave rings, a rotating dial energy rim, gradient flight trail, and planetary horizon glow. Clearer plain-English popup controls, a 3-card Overview summary strip, grouped Protection cards, and a daily average stat in Activity. Upgraded the element picker with live tag/dimension hover badges and Cmd/Ctrl+Z undo, expanded cosmetic ad and YouTube promo selectors, added YouTube overlay ad close support, and added score memoization plus additional tracking-parameter and cookie-banner coverage in Intelligent Analysis.

# Alpha 10 · 0.10.0

Upgraded Intelligent Analysis with broader ad-placement scoring, hidden 1x1 tracking pixel detection, outbound tracking-parameter stripping, expanded beacon rules, and more consent-banner auto-declines. Efficiency Mode now uses idle-scheduled DOM scanning, subtree deduplication, inert-tag skipping, and scroll-aware yielding. Overhauled popup and dashboard UI/UX with accent presets, status badges, and a multi-stage orbital launch/landing animation.

# Alpha 9 · 0.9.0

The power button is centered. Efficiency Mode suspends page observers in background tabs and bounds scan queues. Shuttle reclaims empty ad wrappers and preserves surrounding content. The element picker previews removals immediately, supports Keep, Cancel and Undo, and restores the original display style.

# Alpha 8 · 0.8.0

A simpler popup puts global protections together and groups page actions under the current website. Protection rows are clickable and keyboard accessible. The dashboard offers a compact recording opt-in before any statistics are shown, plus direct links to trusted sites and filter lists.

# Alpha 7 · 0.7.0

Expanded coverage for advertising exchanges, affiliate attribution, device telemetry and cross-site services. New installations start in Strict. Switch to Standard directly in the popup, pause or resume a site, and reload it after a change. Filter Lists shows the distinct bundled hostname count.

# Alpha 6 · 0.6.0

Optional Intelligent Analysis combines placement scoring, link auditing and cross-site beacon signatures. Identity Protection can decline supported consent banners and strip detailed device hints. Appearance includes a custom accent. The popup flight stays inside its own instrument and Activity includes tracker trends, services and publisher rankings.

# Alpha 5 · 0.5.0

Ad Block, Trackers Block and optional Identity Protection now sit below the animated flight control. Select multiple page elements, confirm to dissolve and collapse them, and undo a group from the picker. Expanded the bundled third-party ad and tracking collections.

# Alpha 4 · 0.4.0

- Cobalt and cyan popup with launch and landing animations and reduced-motion support.
- Optional local seven-day charts, category totals and site ad rankings.
- Expanded ad and tracking host coverage based on reported misses.

# Alpha 3 · 0.3.0

Filter reusable WordPress interstitials, banner embeds and empty AdSense slots. Expand YouTube ad-request and sponsored placement coverage and automatically use the visible Skip control during a marked ad.

# Alpha 2 · 0.2.0

New Shuttle spaceplane icon, broader third-party ad and telemetry coverage, and filtering for clearly named first-party ad assets. Updated rules are reversible through global and trusted-site controls.

# Alpha 1 · 0.1.0

Initial Chrome extension. One-click global protection, trusted sites, seven filter collections, custom hostname rules, local activity controls, themes, reversible cosmetic filtering and checked filter updates.

Beta 1 now ships as a GitHub prerelease with a reproducible extension ZIP and SHA-256 checksum. The browser suite runs from the extracted release candidate. Trusted Sites and Custom Rules accept pasted website URLs, preserve existing entries on conflicting renames, and sort saved hostnames. Dashboard navigation supports Back and Forward.
