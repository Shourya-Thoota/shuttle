# Shuttle · Free ad blocker and VPN

Shuttle is a free, open-source browser extension by Vibhav Thoota, VibhavGPT. It blocks ads, trackers, pop-ups, harmful sites and intrusive page elements, and it has an optional VPN. Every filter, list and site rule is under your control. All filtering runs on your device.

Version 2.5.1. Chrome 128 or newer, with builds for Edge, Opera and Firefox 153 or newer. Website and downloads: https://shuttle.vibhavgpt.com

- [Install from source](#install-from-source)
- [How the blocking works](#how-the-blocking-works)
- [Develop](#develop)
- [License](#license)

## Install from source

Use Node 24, npm and Python 3.

1. Run `npm ci`, then `npm run package`.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Choose **Load unpacked** and select the `dist` folder. To test the exact release file, extract `shuttle-2.5.1.zip` and select the extracted folder. Do not select the ZIP file itself.
4. Pin Shuttle to open the panel on any website.

`npm run package` builds `dist/`, checks the Chrome Web Store limits, and writes `shuttle-2.5.1.zip` with its SHA-256 checksum. The same source always gives the same ZIP.

## The popup

Click the Shuttle icon on any website. Shuttle has two layouts that block the same things. Switch in **Appearance**, in the panel's settings or in the dashboard's side bar.

- **Simple** shows one large button, the current site, four switches (ads, trackers, cookie boxes and scam pages) and the VPN. New installs start here.
- **Full** shows every control:

- **Browsing protection** — the current site, the number of requests blocked on it, **Site controls**, **Pause on this site**, and 7 switches (**Ad Block**, **Intelligent Analysis**, **Tracker Block**, **Identity Protection**, **Harmful Site Blocker**, **Cookie Notices** and **Link Cleaner**) with Low, Medium and High Ad Block levels. Choose the number to see each blocked host and allow or block it. Intelligent Analysis requires Ad Block.
- **Shuttle VPN** — the power dial, the location, the exit IP and the monthly allowance. It needs a VibhavGPT account. You can hide this part.
- **Header** — **Pause** for browsing protection (5, 15, 30 or 60 minutes, 24 hours, custom minutes or hours, or indefinitely) and **Resume**, without disconnecting Shuttle VPN. The Ad Block card has its own pause timer and **Change duration**.
- **5-item bottom bar** — **Hide Element**, **Device Control**, **Appearance** (webpage theme, font, text size, Reader Mode), **Dashboard**, and **Settings** (layout, theme, accent color, glass and motion).

## Every setting

Open **Dashboard** from the panel. The dashboard has these sections. Account & Sync appears only in a build with a sync server.

| Section | What you control |
| --- | --- |
| Overview | Power, counts and quick switches |
| Protection | Ads, privacy, safety and toolbar settings, plus helpers for seven big websites |
| Site Rules | Every rule for one site: protection, Ad Block level, trackers, pop-ups, scripts, frames, fonts, media and hidden items |
| Filter Lists | Core lists, five kinds of annoyance lists, 16 language lists, daily updates and your own lists |
| My Filters | Your own filter lines |
| Harmful Sites | Blocked and allowed hostnames, recent warnings |
| Activity | Live requests, blocking chart, page cleanup log, JSON and CSV export, change log |
| VPN & Devices | Connection, locations and registered browsers |
| Account & Sync | Optional cross-device sync, only when the build has a server URL |
| Appearance | Theme, accent color, motion, panel and VPN display |
| About | What's new, settings ZIP backup and restore, credits, reset |

### My Filters

Each line is one filter:

```text
! Comment
||ads.example.com^
@@||good.example.com^
||tracker.example.com^$third-party,script
||img.example.com^$image,domain=site.test|~news.site.test
||ads.example.com^$popup
||ads.example.com^$important
*$removeparam=ref,domain=shop.test
example.com##.sponsored-box
example.com#@#.sponsored-box
example.com##div:has-text(Sponsored)
example.com##.label:upward(2)
example.com##.wide:style(max-width: 60em)
```

- **Addresses:** `||` host anchors, `|` start and end anchors, `*` wildcards, `^` separators and `/patterns/` that Chrome accepts.
- **Options:** resource types, `third-party`, `first-party`, `domain`, `from`, `to`, `denyallow`, `method`, `popup`, `document`, `important`, `badfilter`, `removeparam`, `csp`, `permissions` and `redirect` to a packaged stand-in.
- **Page elements:** `##`, `#?#`, `#@#`, comma-separated hostnames, `~` exclusions, `site.*`, and operators such as `:has-text()`, `:upward()`, `:matches-css()`, `:remove()` and `:style()`.

Page-script filters (`+js`) come with the built-in lists only. Invalid lines show their line number and are ignored. Valid lines still apply. The editor holds up to 100 KB, with 3,000 network and 3,000 hiding filters.

## Webpage appearance

Use **Appearance** on a normal web page. Theme, font and text size preview on that tab. Apply saves them for that tab, Cancel or the close button discards the preview, and Reset immediately restores page defaults. Reader Mode needs a readable article. Refresh tabs after updating Shuttle. Settings controls the extension itself.

## Device Control

Open Device Control on an HTTP or HTTPS page. Choose Computer or Mobile, an operating system and a browser, then choose **Apply & reload**. Shuttle uses a per-tab request rule and a page script, so the change applies to that tab only.

This changes the browser identity that the tab reports. It does not change the rendering engine, the page layout or your IP address. This build has no viewport emulation. Some very early scripts, workers and engine checks can still see Chrome.

## Appearance

Auto leaves page colors alone. Light and Dark override common page colors. Change the font and text size, or turn on Reader Mode for a focused article view. Exit Reader or press Escape to return. Reset appearance restores the page colors and type. Some complex sites use their own styles or have no readable article.

## How the blocking works

The filter lists in `filters/` are pinned, and `filters/lists.json` records the source, revision and SHA-256 hash of each one. The build compiles them into Chrome rules and small lookup files, so the extension never parses a full list in your browser.

| Step | Where | What it does |
| --- | --- | --- |
| Compile | `scripts/list-sets.mjs`, `ublock/` | Reads every list with the parser and compiler of uBlock Origin and sorts the result into sets |
| Requests | `public/rules/`, `src/rules.js`, `src/engine.ts` | Chrome blocks, redirects or changes requests with static rules. The build stops at 30,000 rules, the number Chrome guarantees. A filter that Chrome cannot express is dropped, never widened |
| Page elements | `src/hide.ts`, `src/survey.ts`, `src/procedural.js` | Hides ads in every frame. It looks up only the class and ID names a page uses. Chrome applies the result as user styles, which a page cannot remove |
| Page scripts | `ublock/scripts.mjs`, `ublock/js/resources/` | Packs the scripts each site needs, for example to take ads out of video data before the player reads it. They run before the page's own code |
| Stand-ins | `ublock/web_accessible_resources/`, `public/stand-ins/` | Answers pages that wait for a blocked ad or analytics script with a harmless local file |
| Pop-ups | `src/popups.ts` | Closes a new tab when a page opened it and a filter names it. It does not touch a tab you open yourself |
| Daily updates | `src/live.ts`, `src/compile.js` | Compares the newest public lists with the packaged ones and adds only the difference. If a download looks wrong, Shuttle keeps the last good one |

`tier` in `src/rules.js` orders every rule. A site choice such as “ads off” is one small allow rule, so changing it never rebuilds a list.

New installs use Medium. Low blocks ad requests, Medium also hides ads in the page and closes pop-ups, and High also hides annoyances and blocks more third-party ad requests. **Extra tracker hosts** in Filter Lists adds more analytics services.

### Limits

- Page scripts are code, so they change only with a release. A daily update can add rules and hiding filters, never scripts.
- Chrome extensions cannot rewrite a page's HTML before Chrome reads it, and cannot see a tracker that hides behind a site's own DNS name.

### Update the lists

```sh
node scripts/lists.mjs --revision <EasyList commit> --ublock <uAssets gh-pages commit> --date <YYYY-MM-DD>
node scripts/regex.mjs
npm run build
```

Pass one of the two commits to refresh only that side. `scripts/regex.mjs` asks an installed Chrome which expressions it accepts and saves the answer in `filters/regex.json`. Shuttle's own filters are in `filters/shuttle.txt`.

## Privacy and security

See [PRIVACY.md](PRIVACY.md) and [SECURITY.md](SECURITY.md).

- No analytics and no browsing history upload.
- No remote code. Filter updates are text that becomes rules and styles.
- The optional VPN uses Chrome proxy, web request and privacy APIs. The extension does not need debugger access.
- Site lists and filters are local until you sign in for settings sync. Activity is controlled separately in **Dashboard → Activity**.

## Develop

```sh
npm ci
npm run typecheck
npm test
npm run package
sh tests/filtering-all.sh
```

| Folder | Contents |
| --- | --- |
| `src/` | The extension: panel, dashboard, background worker, content scripts and styles |
| `ublock/` | The filter compiler, page scripts and stand-ins of uBlock Origin. [ublock/README.md](ublock/README.md) says which files are Shuttle's |
| `filters/` | Pinned filter lists, their sources and build data |
| `public/` | Manifest, icons, built rule files and Shuttle's own stand-ins |
| `scripts/` | Build, list update and packaging tools |
| `tests/` | Unit tests and browser checks |

`npm test` runs the unit tests. `sh tests/filtering-all.sh` checks the filter engine in an installed Chrome 128+ against local servers. Install a browser with `npx playwright install --with-deps chromium`, or set `CHROMIUM_PATH`. Set `ONLY="words"` to run one check.

Read [CONTRIBUTING.md](CONTRIBUTING.md) before you open a pull request, and [CHANGELOG.md](CHANGELOG.md) for what changed in each version. For help, see [SUPPORT.md](SUPPORT.md).

## Optional sync and VPN

A plain `npm run package` leaves `SHUTTLE_SYNC_URL` empty. It makes no account requests and hides the VPN and the **Account & Sync** page. The published builds include the optional sign-in, settings sync and VPN. Set the public address to build them:

```sh
SHUTTLE_SYNC_URL=https://shuttle.vibhavgpt.com npm run package
node scripts/stores.mjs   # one ZIP for each store: Chrome, Edge, Opera and Firefox
```

Firefox has another proxy API. `src/proxy.ts` picks the right one, and `src/firefoxProxy.ts` holds the Firefox part. Before the first sign-in, Firefox asks the user to allow account data (`src/consent.ts`).

These features need a compatible service. The account server, VPN gateways, website and operator tools are separate systems. The address is public. Never put credentials in a build.

## License

Copyright (c) 2026 Vibhav Thoota, VibhavGPT. **Shuttle as a whole is under the [GNU General Public License, version 3](LICENSE).** You can use, change and share it. If you share a changed version, share its source under the same license and keep the notices. It comes with no warranty.

The license follows from the filter engine: `ublock/` and the lists in `filters/ublock/` come from uBlock Origin by Raymond Hill and contributors, under the GPL, version 3 or later. The files that Shuttle's authors wrote outside `ublock/` are also available under the [MIT License](LICENSE-MIT) if you use them without that code.

The other filter lists have their own attribution and share-alike terms. See [THIRD-PARTY.md](THIRD-PARTY.md).
