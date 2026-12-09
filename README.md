# telegram-quick-search

English | [简体中文](README.zh-CN.md)

**telegram-quick-search** sends your selected text (or a typed keyword) to a Telegram search bot in one step. It ships as a **Manifest V3 browser extension** (Chrome, Edge, Brave) and a **Tampermonkey / Violentmonkey userscript**.

Default target: [@cqbot](https://t.me/cqbot) — a Telegram search bot oriented toward channel discovery, multi-category browsing, and optional video duration filters. This repository only implements the **client-side deep-link encoder**; the bot itself is operated separately.

## Why `kw_` deep links?

Telegram `/start` payloads are capped at **64 characters**. This project encodes a normalized keyword as:

```text
/start kw_<base64url(utf8 keyword, max 45 bytes)>
```

Rules (must match the bot backend):

1. Collapse consecutive whitespace, then trim.
2. If the keyword is empty, open `?start=gh_ext` (extension) or `?start=gh_userscript` (userscript).
3. Truncate by **Unicode code point** so UTF-8 never splits inside a character or emoji.
4. Base64url without `=` padding — only `[A-Za-z0-9_-]`.

The full selection (up to 64 code points) can still be copied to the clipboard when the encoded link is shorter.

## Features

| Surface | What you get |
|--------|----------------|
| **Extension** | Context menu search, popup keyword box, floating `🔍 TG` capsule on text selection, `Alt+S` shortcut |
| **Userscript** | Same floating capsule + menu commands on any matched page |
| **Shared core** | Single module `src/shared/deeplink.mjs`, synced by `npm run build` |

You can change the bot username (validated as `^[A-Za-z][A-Za-z0-9_]{2,31}$`, otherwise falls back to `cqbot`) and switch between `https://t.me/...` and `tg://resolve?...`.

## Install

Built artifacts (`extension/icons/`, `extension/lib/`, and the userscript) are committed to the repo — **you do not need Node.js** for normal installation.

### Browser extension

1. **Download** or clone this repository.
2. Open `chrome://extensions` (or Edge / Brave equivalents).
3. Enable **Developer mode**.
4. **Load unpacked** → select the `extension/` folder from the repo.

### Userscript (Tampermonkey / Violentmonkey)

Install from the hosted raw file (one-click in most managers):

[https://raw.githubusercontent.com/tg-search-labs/telegram-quick-search/main/userscript/telegram-quick-search.user.js](https://raw.githubusercontent.com/tg-search-labs/telegram-quick-search/main/userscript/telegram-quick-search.user.js)

Or open `userscript/telegram-quick-search.user.js` from a local clone and import it into your userscript manager.

## Development

Zero runtime npm dependencies — Node.js 20+ only.

```bash
npm run build   # icons + sync deeplink into extension & userscript
npm test        # node:test suite for deeplink encoding
```

## Project layout

```text
src/shared/deeplink.mjs   # canonical encoder
scripts/build.mjs         # PNG icons + artifact sync
extension/                # MV3 extension sources
userscript/               # generated userscript (do not hand-edit deeplink logic)
tests/deeplink.test.mjs
```

## License

MIT — see [LICENSE](LICENSE).