// ==UserScript==
// @name         Telegram Quick Search
// @name:zh-CN   Telegram 快捷搜索
// @namespace    https://github.com/tg-search-labs
// @version      1.0.1
// @description  Select text on any page and search Telegram via kw_ deep links (@cqbot by default)
// @description:zh-CN  网页划词一键跳转 Telegram 搜索（默认 @cqbot，支持 kw_ 深链协议）
// @author       tg-search-labs
// @homepageURL  https://tg-search-labs.github.io/
// @supportURL   https://github.com/tg-search-labs/telegram-quick-search/issues
// @license      MIT
// @match        *://*/*
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_registerMenuCommand
// @grant        GM_openInTab
// @run-at       document-idle
// ==/UserScript==


(function () {
  "use strict";

/** @typedef {'gh_ext' | 'gh_userscript'} EmptySource */

const DEFAULT_BOT = "cqbot";

/** @type {RegExp} */
const BOT_USERNAME_RE = /^[A-Za-z][A-Za-z0-9_]{2,31}$/;

const MAX_START_PARAM_LEN = 64;
const KW_PREFIX = "kw_";
const MAX_KW_BASE64URL_LEN = MAX_START_PARAM_LEN - KW_PREFIX.length;
const MAX_KEYWORD_UTF8_BYTES = Math.floor((MAX_KW_BASE64URL_LEN * 6) / 8);
const MAX_CLIPBOARD_CODE_POINTS = 64;

const textEncoder = new TextEncoder();

/**
 * @param {string} raw
 * @returns {string}
 */
function normalizeKeyword(raw) {
  if (raw == null || typeof raw !== "string") {
    return "";
  }
  return raw.replace(/\s+/g, " ").trim();
}

/**
 * Truncate UTF-8 byte length without splitting surrogate pairs or multi-byte sequences.
 * @param {string} text
 * @param {number} maxBytes
 * @returns {string}
 */
function truncateUtf8ByCodePoints(text, maxBytes) {
  if (!text) {
    return "";
  }
  let bytes = 0;
  let out = "";
  for (const ch of text) {
    const chBytes = textEncoder.encode(ch).length;
    if (bytes + chBytes > maxBytes) {
      break;
    }
    bytes += chBytes;
    out += ch;
  }
  return out;
}

/**
 * @param {string} text
 * @param {number} maxCodePoints
 * @returns {string}
 */
function truncateByCodePoints(text, maxCodePoints) {
  if (!text) {
    return "";
  }
  let count = 0;
  let out = "";
  for (const ch of text) {
    if (count >= maxCodePoints) {
      break;
    }
    out += ch;
    count += 1;
  }
  return out;
}

/**
 * @param {string} input
 * @returns {string}
 */
function sanitizeBotUsername(input) {
  const trimmed = (input ?? "").trim();
  if (BOT_USERNAME_RE.test(trimmed)) {
    return trimmed;
  }
  return DEFAULT_BOT;
}

const BASE64_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/**
 * RFC 4648 URL-safe Base64 without padding.
 * @param {Uint8Array} bytes
 * @returns {string}
 */
function base64UrlEncode(bytes) {
  let output = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    output += BASE64_ALPHABET[(triplet >> 18) & 63];
    output += BASE64_ALPHABET[(triplet >> 12) & 63];
    output += i + 1 < bytes.length ? BASE64_ALPHABET[(triplet >> 6) & 63] : "=";
    output += i + 2 < bytes.length ? BASE64_ALPHABET[triplet & 63] : "=";
  }
  return output.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * @param {string} normalizedKeyword non-empty normalized keyword
 * @returns {string} start param without leading ? e.g. kw_xxx
 */
function encodeKeywordStartParam(normalizedKeyword) {
  const truncated = truncateUtf8ByCodePoints(normalizedKeyword, MAX_KEYWORD_UTF8_BYTES);
  const bytes = textEncoder.encode(truncated);
  const b64 = base64UrlEncode(bytes);
  if (b64.length < 1 || b64.length > MAX_KW_BASE64URL_LEN) {
    throw new Error("invalid base64url length");
  }
  return `${KW_PREFIX}${b64}`;
}

/**
 * @param {string} rawKeyword
 * @param {EmptySource} emptySource
 * @returns {{
 *   normalized: string;
 *   clipboardText: string;
 *   startParam: string;
 *   keywordForEncode: string;
 * }}
 */
function prepareKeywordPayload(rawKeyword, emptySource) {
  const normalized = normalizeKeyword(rawKeyword);
  const clipboardText = truncateByCodePoints(normalized, MAX_CLIPBOARD_CODE_POINTS);

  if (!normalized) {
    return {
      normalized: "",
      clipboardText: "",
      startParam: emptySource,
      keywordForEncode: "",
    };
  }

  const keywordForEncode = truncateUtf8ByCodePoints(normalized, MAX_KEYWORD_UTF8_BYTES);
  const startParam = encodeKeywordStartParam(normalized);

  return {
    normalized,
    clipboardText,
    startParam,
    keywordForEncode,
  };
}

/**
 * @param {string} botUsername sanitized bot username
 * @param {string} startParam
 * @param {boolean} useDesktopScheme
 * @returns {string}
 */
function buildTelegramLink(botUsername, startParam, useDesktopScheme) {
  const bot = sanitizeBotUsername(botUsername);
  const start = encodeURIComponent(startParam);

  if (useDesktopScheme) {
    return `tg://resolve?domain=${bot}&start=${start}`;
  }
  return `https://t.me/${bot}?start=${start}`;
}

/**
 * @param {string} rawKeyword
 * @param {{ botUsername?: string; useDesktopScheme?: boolean; emptySource: EmptySource }} options
 * @returns {{ url: string; clipboardText: string; startParam: string; bot: string }}
 */
function buildSearchLink(rawKeyword, options) {
  const bot = sanitizeBotUsername(options.botUsername ?? DEFAULT_BOT);
  const useDesktop = Boolean(options.useDesktopScheme);
  const payload = prepareKeywordPayload(rawKeyword, options.emptySource);
  const url = buildTelegramLink(bot, payload.startParam, useDesktop);
  return {
    url,
    clipboardText: payload.clipboardText,
    startParam: payload.startParam,
    bot,
  };
}

  const STORAGE_KEYS = {
    bot: "tqs_bot",
    desktop: "tqs_desktop",
    floatEnabled: "tqs_float_enabled",
  };

  function gmGet(key, fallback) {
    try {
      const v = GM_getValue(key, fallback);
      return v === undefined ? fallback : v;
    } catch {
      return fallback;
    }
  }

  function gmSet(key, value) {
    try {
      GM_setValue(key, value);
    } catch {
      /* ignore */
    }
  }

  function loadSettings() {
    return {
      botUsername: sanitizeBotUsername(gmGet(STORAGE_KEYS.bot, DEFAULT_BOT)),
      useDesktopScheme: Boolean(gmGet(STORAGE_KEYS.desktop, false)),
      floatEnabled: gmGet(STORAGE_KEYS.floatEnabled, true) !== false,
    };
  }

  let settings = loadSettings();

  function openSearch(rawKeyword) {
    const link = buildSearchLink(rawKeyword, {
      botUsername: settings.botUsername,
      useDesktopScheme: settings.useDesktopScheme,
      emptySource: "gh_userscript",
    });
    const text = link.clipboardText || normalizeKeyword(rawKeyword);
    if (text) {
      try {
        navigator.clipboard.writeText(text).catch(() => {});
      } catch {
        /* ignore */
      }
    }
    GM_openInTab(link.url, { active: true, insert: true, setParent: true });
  }

  function registerMenus() {
    GM_registerMenuCommand("Search keyword… / 搜索关键词…", () => {
      const q = prompt("Keyword / 关键词:");
      if (q != null) {
        openSearch(q);
      }
    });
    GM_registerMenuCommand("Toggle float button / 开关悬浮按钮", () => {
      settings.floatEnabled = !settings.floatEnabled;
      gmSet(STORAGE_KEYS.floatEnabled, settings.floatEnabled);
      if (!settings.floatEnabled) {
        hideCapsule();
      }
    });
    GM_registerMenuCommand("Toggle t.me / tg:// / 切换打开方式", () => {
      settings.useDesktopScheme = !settings.useDesktopScheme;
      gmSet(STORAGE_KEYS.desktop, settings.useDesktopScheme);
    });
    GM_registerMenuCommand("Set bot username / 设置 Bot", () => {
      const next = prompt("Bot username (@ optional):", settings.botUsername);
      if (next != null) {
        settings.botUsername = sanitizeBotUsername(next.replace(/^@/, ""));
        gmSet(STORAGE_KEYS.bot, settings.botUsername);
      }
    });
  }

  const MIN_SEL = 2;
  const MAX_SEL = 120;
  let host = null;
  let shadow = null;
  let capsule = null;
  let lastText = "";

  function hideCapsule() {
    if (host) {
      host.style.display = "none";
    }
    lastText = "";
  }

  const EDITABLE_SELECTOR =
    "input, textarea, [contenteditable=''], [contenteditable='true'], [contenteditable='plaintext-only']";

  function nodeInEditable(node) {
    if (!node) return false;
    const el = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    if (!el || !el.closest) return false;
    return Boolean(el.closest(EDITABLE_SELECTOR));
  }

  function deepActiveElement(root) {
    if (!root) return null;
    let el = root.activeElement;
    while (el && el.shadowRoot && el.shadowRoot.activeElement) {
      el = el.shadowRoot.activeElement;
    }
    return el;
  }

  function activeElementInEditable() {
    const el = deepActiveElement(document);
    if (!el) return false;
    if (el.matches && el.matches(EDITABLE_SELECTOR)) return true;
    return Boolean(el.closest && el.closest(EDITABLE_SELECTOR));
  }

  function selectionInEditable() {
    if (activeElementInEditable()) return true;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return false;
    if (nodeInEditable(sel.anchorNode)) return true;
    if (nodeInEditable(sel.focusNode)) return true;
    return false;
  }

  function isAltSearchShortcut(e) {
    return (
      e.altKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      (e.code === "KeyS" || e.key === "s" || e.key === "S")
    );
  }

  function selectionText() {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return "";
    return sel.toString();
  }

  function positionCapsule() {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    if (!rect.width && !rect.height) return;
    const top = Math.min(window.innerHeight - 40, rect.bottom + 8);
    const left = Math.min(window.innerWidth - 80, Math.max(8, rect.left));
    host.style.top = `${top + window.scrollY}px`;
    host.style.left = `${left + window.scrollX}px`;
    host.style.display = "block";
  }

  function ensureCapsule() {
    if (host) return;
    host = document.createElement("div");
    host.id = "tqs-userscript-host";
    host.style.all = "initial";
    host.style.position = "absolute";
    host.style.zIndex = "2147483647";
    host.style.display = "none";
    shadow = host.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = `
      .capsule {
        all: initial;
        font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
        font-size: 13px;
        font-weight: 600;
        color: #0b3d91;
        background: linear-gradient(135deg, #ffffff 0%, #e8f2ff 100%);
        border: 1px solid #9ec5fe;
        border-radius: 999px;
        padding: 6px 12px;
        cursor: pointer;
        box-shadow: 0 4px 16px rgba(36, 99, 235, 0.25);
        user-select: none;
      }
      .capsule:hover { filter: brightness(0.98); }
      .capsule:active { transform: scale(0.98); }
    `;
    capsule = document.createElement("button");
    capsule.type = "button";
    capsule.className = "capsule";
    capsule.textContent = "🔍 TG";
    capsule.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    capsule.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (lastText) {
        openSearch(lastText);
      }
      hideCapsule();
    });
    shadow.appendChild(style);
    shadow.appendChild(capsule);
    document.documentElement.appendChild(host);
  }

  function onSelectionChange() {
    if (!settings.floatEnabled) return;
    if (selectionInEditable()) {
      hideCapsule();
      return;
    }
    const text = selectionText();
    const normalized = normalizeKeyword(text);
    const len = [...normalized].length;
    if (len < MIN_SEL || len > MAX_SEL) {
      hideCapsule();
      return;
    }
    lastText = text;
    ensureCapsule();
    positionCapsule();
  }

  document.addEventListener("selectionchange", onSelectionChange);
  document.addEventListener("keydown", (e) => {
    if (isAltSearchShortcut(e)) {
      if (selectionInEditable()) return;
      const text = selectionText();
      if (normalizeKeyword(text)) {
        e.preventDefault();
        openSearch(text);
        hideCapsule();
      }
    }
    if (e.key === "Escape") hideCapsule();
  });
  document.addEventListener("scroll", hideCapsule, true);
  document.addEventListener("mousedown", (e) => {
    if (host && e.composedPath && !e.composedPath().includes(host)) {
      hideCapsule();
    }
  });

  registerMenus();
})();
