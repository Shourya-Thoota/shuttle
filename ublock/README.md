# uBlock Origin code in Shuttle

This folder holds the parts of [uBlock Origin](https://github.com/gorhill/uBlock) 1.78.3.0 that Shuttle builds with. Copyright (C) 2014-present Raymond Hill and contributors. License: GNU GPL, version 3 or later, in [LICENSE.txt](LICENSE.txt).

| Path | Origin | Used for |
| --- | --- | --- |
| `js/*.js`, `js/offscreen/`, `lib/` | uBlock Origin, unchanged | Reads filters and compiles them to Chrome rules, at build time |
| `js/resources/` | uBlock Origin, unchanged | The page scripts that filters name |
| `js/scripting/` | uBlock Origin, unchanged | Filters such as `:has-text()` in the page |
| `web_accessible_resources/` | uBlock Origin, unchanged | Harmless local files that answer for blocked ones |
| `lib/csstree/` | [CSSTree](https://github.com/csstree/csstree), MIT | Checks selectors |
| `lib/publicsuffixlist/`, `lib/punycode.js`, `lib/regexanalyzer/` | Libraries in uBlock Origin, with their own notices | Host names and expressions |
| `compile.mjs`, `scripts.mjs`, `page-script.template.js` | Shuttle | Connects the compiler to Shuttle's build and packs the page scripts |

The three Shuttle files build on uBlock Origin and uBO Lite, so they carry the same license. The filter lists that go with this code are in `filters/ublock/`.

To move to a newer uBlock Origin, copy the same paths from a release, then run `npm test`, `npm run package` and `sh tests/filtering-all.sh`. Do not edit the unchanged files here. Send fixes to uBlock Origin instead.
