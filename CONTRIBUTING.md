# Contributing to Shuttle

Thank you for helping improve Shuttle. Shuttle is a free browser extension that blocks ads, trackers, pop-ups, harmful sites and intrusive page elements. Filtering runs on your device.

This repository is the public extension snapshot. The account service, VPN gateway, website and operator tools are separate private systems and are not part of it. The optional VPN and sync client code in `src/` talks to a compatible service; the extension works without one.

## Before you start

- Follow the [Code of Conduct](CODE_OF_CONDUCT.md).
- Open an issue before a large change. Keep each pull request focused on one fix or feature.
- Report security issues privately as described in [SECURITY.md](SECURITY.md). Do not open a public issue for a security problem.
- Do not post private browsing data, account details, tokens or filter lists in issues or pull requests.

## Set up

Use Node 24, npm and Python 3 (packaging uses Python). Chromium 128 or newer is needed for browser tests.

```sh
npm ci
npm run typecheck
npm test
npm run package
```

`npm run package` builds `dist/`, runs the store checks and writes the extension ZIP with its SHA-256 checksum. Load `dist/` from `chrome://extensions` with Developer mode on and **Load unpacked**.

The build has no account server unless you name one. To test the optional sync client and the VPN, set the public URL:

```sh
SHUTTLE_SYNC_URL=https://shuttle.vibhavgpt.com npm run package
```

## Tests

`npm test` runs the unit tests. Some filter and browser checks need Chromium:

```sh
npx playwright install chromium
sh tests/filtering-all.sh
```

Set `CHROMIUM_PATH` to use another Chrome or Chromium binary. If a test script is not in this snapshot, it depends on the private service and is not part of the public release.

## Guidelines

- Never add remote code, `eval`, `new Function`, remote script tags or analytics. Filter updates are data only, compiled to browser rules and styles.
- Do not add permissions or host access without a clear need. Explain the reason in the pull request.
- Account features must stay optional. Ad blocking must work without an account.
- Follow the existing style: small focused functions, clear names, matching patterns in `src/style.css` and `src/glass.css` and the current UI language.
- Add a unit test for logic changes. For UI changes, check light and dark themes, narrow widths and reduced motion.
- Filter lists in `filters/` come from their upstream projects. Do not edit pinned list files by hand; update them with `scripts/lists.mjs` and keep attribution in `THIRD-PARTY.md`. Put a filter of your own in `filters/shuttle.txt`, and only when no upstream list covers the ad.
- Do not edit the unchanged files in `ublock/`. [ublock/README.md](ublock/README.md) names them.
- Do not change version numbers, `candidate/` or release files unless a maintainer asks.

## Pull requests

Describe what changed, why, and how you tested it. Include screenshots for visible UI changes without private data. By contributing, you agree that your contributions are licensed under the MIT License in [LICENSE-MIT](LICENSE-MIT), and that changes in `ublock/` are licensed under the GNU GPL, version 3 or later. Shuttle as a whole is distributed under the GPL, version 3, in [LICENSE](LICENSE). Filter data keeps its own attribution and share-alike terms in [THIRD-PARTY.md](THIRD-PARTY.md).
