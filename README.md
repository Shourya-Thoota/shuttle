<div align="center">

<img src="public/icon128.png" width="96" alt="Shuttle logo">

# Shuttle 🚀

### Less clutter. More of the web.

**A free, open-source ad blocker with a VPN built in.**

[![Latest release](https://img.shields.io/github/v/release/Shourya-Thoota/shuttle?color=2457c5&label=release)](https://github.com/Shourya-Thoota/shuttle/releases/latest)
[![Checks](https://github.com/Shourya-Thoota/shuttle/actions/workflows/extension.yml/badge.svg)](https://github.com/Shourya-Thoota/shuttle/actions/workflows/extension.yml)
[![License: GPL v3](https://img.shields.io/badge/license-GPL%20v3-0c9376)](LICENSE)
[![Stars](https://img.shields.io/github/stars/Shourya-Thoota/shuttle?style=flat&color=f5b700)](https://github.com/Shourya-Thoota/shuttle/stargazers)

[**🌐 Website**](https://shuttle.vibhavgpt.com) · [**⬇️ Download**](https://shuttle.vibhavgpt.com/download) · [**📖 Guide**](docs/GUIDE.md) · [**🐛 Report a bug**](https://github.com/Shourya-Thoota/shuttle/issues/new/choose)

<img src=".github/images/hero.jpg" width="100%" alt="The Shuttle panel, with browsing protection on the left and the VPN on the right">

</div>

## 👋 Hi, this is Shuttle

You open a page to read one thing. You get three banners, a cookie box, a newsletter box, and a video that follows you down the page.

Shuttle takes all that away. Install it and you're done.

<img src=".github/images/before-after.jpg" width="100%" alt="The same page without Shuttle, full of ads, and with Shuttle, without them">

## ✨ What it does

| Shuttle… | What that means |
| --- | --- |
| 🚫 **Blocks ads** | Banners, video ads, pop-ups, and sponsored cards that pretend to be articles |
| 🕵️ **Stops trackers** | Analytics, hidden pixels and tracking codes in links |
| 🎣 **Warns about scams** | A clear warning before a known scam or malware page opens |
| 🍪 **Hides the nagging** | Cookie boxes, newsletter boxes, chat bubbles and social buttons, if you want |
| 🌍 **Has a VPN** | 500 MB free each month with a free account. Ad blocking never needs one |
| 🎯 **Hides anything else** | Point at something annoying, click, and it's gone for good |
| 📖 **Makes reading easier** | Reader Mode, dark pages, and your own font and text size |
| 🔎 **Is easy to search** | Press <kbd>/</kbd> in the dashboard and type what you want to change |

It knows more than **119,000 ad and tracker hosts**, has lists for **16 languages and regions**, and updates its filters **every day**. 📅

## 🎛️ Simple or full? You choose

One big button and four switches, or every control there is. Both block the same things, and you can switch at any time.

<img src=".github/images/layouts.jpg" width="100%" alt="The Simple layout next to the Full layout">

<table>
<tr>
<td width="50%"><img src=".github/images/vpn.jpg" alt="The VPN, connected to Chicago"></td>
<td width="50%"><img src=".github/images/hide.jpg" alt="My Filters, for hiding anything on a page"></td>
</tr>
</table>

## 📦 Get it

| Browser | How |
| --- | --- |
| 🟢 **Chrome** 128 or newer | [Download it from the website](https://shuttle.vibhavgpt.com/download), or get it in the [Chrome Web Store](https://chromewebstore.google.com/detail/efhiokigdlfmicjfmjiljdjjkodbjnmf). The website always has the newest version first |
| 🔵 **Edge** | On its way to the store 🛫 |
| 🔴 **Opera** | On its way to the store 🛫 |
| 🦊 **Firefox** 153 or newer | On its way to the store 🛫 |

## 🔒 Private by design

- 🏠 All filtering runs **on your device**.
- 🙈 No analytics, no ads of our own, and no upload of your browsing history.
- 📜 No remote code. A filter update is only text.
- 👤 No account needed. Signing in is only for the VPN and settings sync.

Read the details in the [privacy policy](PRIVACY.md) and the [security policy](SECURITY.md).

## 🛠️ Build it yourself

You need Node 24, npm and Python 3.

```sh
git clone https://github.com/Shourya-Thoota/shuttle.git
cd shuttle
npm ci
npm run package
```

Then load it in Chrome:

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Choose **Load unpacked** and select the `dist` folder.
3. Pin Shuttle to the toolbar. 📌

The same source always gives the same ZIP, so you can check that a release really comes from this code. A plain build leaves out the VPN and the account. [The guide](docs/GUIDE.md#optional-sync-and-vpn) shows how to include them.

## 🤓 How it works

```mermaid
flowchart LR
  A[📋 Filter lists] --> B[⚙️ Compiler]
  B --> C[🚫 Browser rules<br>block the request]
  B --> D[🙈 Page filters<br>hide what is left]
  B --> E[🧩 Page scripts<br>clean video data]
  C & D & E --> F[😌 A calm page]
```

The build turns the lists into fast browser rules, so Shuttle never reads a full list while you browse. [The guide](docs/GUIDE.md#how-the-blocking-works) explains every step, every setting, and how to write your own filters.

## 💙 Help out

- ⭐ **Star the repo.** It helps other people find Shuttle.
- 🐛 **Found an ad or a broken page?** [Open an issue](https://github.com/Shourya-Thoota/shuttle/issues/new/choose).
- 🧑‍💻 **Want to write code?** Start with [CONTRIBUTING.md](CONTRIBUTING.md).
- 🆘 **Need help?** See [SUPPORT.md](SUPPORT.md).
- 📰 **Curious what's new?** Read the [changelog](CHANGELOG.md).

## ⚖️ License

Copyright (c) 2026 Vibhav Thoota, VibhavGPT. **Shuttle as a whole is under the [GNU General Public License, version 3](LICENSE).** You can use, change and share it. If you share a changed version, share its source under the same license and keep the notices. It comes with no warranty.

The license follows from the filter engine: `ublock/` and the lists in `filters/ublock/` come from uBlock Origin by Raymond Hill and contributors, under the GPL, version 3 or later. They are not connected to Shuttle and do not endorse it. The files that Shuttle's authors wrote outside `ublock/` are also available under the [MIT License](LICENSE-MIT) if you use them without that code.

The other filter lists have their own attribution and share-alike terms. See [THIRD-PARTY.md](THIRD-PARTY.md). A big thank you to everyone who keeps those lists going. 🙏

<div align="center">

**Made with 💙 by [Vibhav Thoota](https://github.com/Shourya-Thoota) · [VibhavGPT](https://vibhavgpt.com)**

</div>
