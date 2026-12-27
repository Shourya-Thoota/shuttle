# Third-party notices

Shuttle's core filters incorporate EasyList and EasyPrivacy by **The EasyList authors** (https://easylist.to/). The pinned copies in filters/easylist.txt and filters/easyprivacy.txt, the generated network rules and the generated page filters (the rules folder and hide.js) for those lists are dual licensed, like the lists themselves: the **GNU General Public License, version 3 or later**, which applies inside the extension, or **Creative Commons Attribution-ShareAlike 3.0 Unported** or later (https://creativecommons.org/licenses/by-sa/3.0/). Upstream licensing: https://easylist.to/pages/licence.html. Attribution and this license follow redistributed adaptations.

Changes include duplicate removal, merging of hosts and rules, the loss of filters that Chrome cannot express, sorting of page filters by site and by name, and compilation to declarativeNetRequest rules. filters/lists.json records the revision, the source and the SHA-256 hash of every list. scripts/lists.mjs downloads and joins the parts. scripts/list-sets.mjs, the ublock folder and src/compile.js compile them. The packaged data and these scripts permit offline reproduction and inspection. Editorial signatures reference their individual sources in filters/editorial.json. The polyfill.io script rule is based on a documented historical compromise. It does not assess live domain reputation.

### Optional lists

The copies in filters/extra and the rules generated from them (rules/list-*.json and their page filters) keep the license of their list. The changes above apply to them too.

| List | Authors and source | License |
| --- | --- | --- |
| Cookie notices, pop-in boxes, social buttons, chat bubbles, AI add-ons | The EasyList authors and Fanboy, https://github.com/easylist/easylist | GPL v3 or CC BY-SA 3.0 (dual licensed) |
| Arabic (Liste AR) | The EasyList authors, https://github.com/easylist/listear | GPL v3 or CC BY-SA 3.0 (dual licensed) |
| Chinese, Dutch, German, Hebrew, Italian, Polish, Portuguese and Spanish | The EasyList authors and the maintainers of each list, https://easylist.to/pages/other-supplementary-filter-lists-and-easylist-variants.html | GPL v3 or CC BY-SA 3.0 (dual licensed) |
| Czech and Slovak | tomasko126 and contributors, https://github.com/tomasko126/easylistczechandslovak | CC BY-SA 4.0 |
| Finnish | Finnish Easylist Addition, https://github.com/finnish-easylist-addition/finnish-easylist-addition | Unlicense |
| French (Liste FR) | The EasyList authors, https://github.com/easylist/listefr | GPL v3 or CC BY-SA 3.0 (dual licensed) |
| Indian languages (IndianList) | mediumkreation and contributors, https://github.com/mediumkreation/IndianList | GPL v3 or CC BY-SA 3.0 (dual licensed) |
| Indonesian and Malay (ABPindo) | hermawan and contributors, https://github.com/ABPindo/indonesianadblockrules | CC BY-SA 3.0 (dual licensed) |
| Korean (KoreanList) | The KoreanList authors, https://github.com/easylist/KoreanList | GPL v3 or CC BY-SA 3.0 (dual licensed) |
| Thai | EasyList Thailand, https://github.com/easylist-thailand/easylist-thailand | Apache-2.0 |

Peter Lowe's list was considered (https://pgl.yoyo.org/adservers/) and is not redistributed. Chrome API reference: https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest. Remote-code policy: https://developer.chrome.com/docs/extensions/develop/migrate/remote-hosted-code.

## uBlock Origin

Shuttle includes code and filter lists of **uBlock Origin** by **Raymond Hill and contributors**, under the **GNU General Public License, version 3 or later**. The license text is in LICENSE and ublock/LICENSE.txt, and in notices/LICENSE inside the extension.

| Part | Source | Where |
| --- | --- | --- |
| Filter parser and compiler, page scripts, page filter engine and stand-in files | https://github.com/gorhill/uBlock, version 1.78.3.0, unchanged | ublock/ |
| uBlock filters, Privacy, Badware risks, Cookie notices, Annoyances | https://github.com/uBlockOrigin/uAssets, revision in filters/lists.json | filters/ublock/ |
| CSSTree, MIT, Copyright (C) 2016-2026 Roman Dvornov | https://github.com/csstree/csstree | ublock/lib/csstree/ |
| Punycode.js, MIT, by Mathias Bynens | https://github.com/mathiasbynens/punycode.js | ublock/lib/punycode.js |
| RegexAnalyzer by Nikos M. | https://github.com/foo123/RegexAnalyzer | ublock/lib/regexanalyzer/ |

ublock/README.md says which files in that folder are Shuttle's own. Changes to the lists are the ones named above for EasyList. The build packs the page scripts for the sites that use them.

Because the extension contains this code, the extension as a whole is distributed under the GNU GPL, version 3. The source files that Shuttle's authors wrote outside the ublock folder are also available under the MIT License in LICENSE-MIT. The complete source of each release is the source ZIP next to the download on https://shuttle.vibhavgpt.com. uBlock Origin and its authors are not connected to Shuttle and do not endorse it.

Bundled React, React DOM, Scheduler and tldts licenses appear in the extension's notices directory. tldts uses public suffix data from https://publicsuffix.org/list/ under MPL 2.0 (https://mozilla.org/MPL/2.0/).

## Vendor infrastructure

The vendor domain collection is adapted from HaGeZi’s DNS Blocklists, Multi NORMAL, under GPL-3.0. Its license accompanies the ZIP; the generation script is in the repository at scripts/vendor-domains.py. The script selects ad and telemetry services from pinned revision 65d45b0657b6f1a555f69272a385eb1b804cb527 and the compiler groups those domains into third-party subresource rules. Rebuild with `python3 scripts/vendor-domains.py` from the repository root. See https://github.com/hagezi/dns-blocklists/tree/65d45b0657b6f1a555f69272a385eb1b804cb527.

Mozilla Readability 0.6.0 (Apache-2.0) extracts articles for Reader Mode. Source https://github.com/mozilla/readability. The extension includes the license in notices/readability.txt.

Device Control uses Android and Linux paths from Simple Icons (https://simpleicons.org). The marks identify available profiles and belong to their respective owners. Other systems and all browsers use plain outline icons. The Android robot is reproduced or modified from work created and shared by Google and used according to terms described in the Creative Commons 3.0 Attribution License.

### US-1 threat intelligence

The separate Azure deployment archive includes an unmodified snapshot of HaGeZi's Threat Intelligence Feeds (mini, domain names) and its upstream license. The gateway treats the file as runtime data. See https://github.com/hagezi/dns-blocklists and the feed header for version, provenance and license. The optional Linux binary archive includes the Node.js runtime license and bundled third-party notices.

Brand glyphs in siteIcons.json are from Simple Icons 13 (CC0, https://simpleicons.org). Trademarks belong to their owners.

## VPN map

Self-hosted boundaries simplified from Natural Earth (world-atlas) and US Census Bureau (us-atlas). Public domain data. Country codes from ISO 3166.

world-atlas

Copyright 2013-2019 Michael Bostock

Permission to use, copy, modify, and/or distribute this software for any purpose
with or without fee is hereby granted, provided that the above copyright notice
and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
THIS SOFTWARE.

us-atlas

Copyright 2013-2019 Michael Bostock

Permission to use, copy, modify, and/or distribute this software for any purpose
with or without fee is hereby granted, provided that the above copyright notice
and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
THIS SOFTWARE.

i18n-iso-countries

The MIT License (MIT)

Copyright (c) 2016 widdix GmbH

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

