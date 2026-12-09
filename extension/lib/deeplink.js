/** @typedef {'gh_ext' | 'gh_userscript'} EmptySource */

export const DEFAULT_BOT = "cqbot";

/** @type {RegExp} */
export const BOT_USERNAME_RE = /^[A-Za-z][A-Za-z0-9_]{2,31}$/;

export const MAX_START_PARAM_LEN = 64;
export const KW_PREFIX = "kw_";
export const MAX_KW_BASE64URL_LEN = MAX_START_PARAM_LEN - KW_PREFIX.length;
export const MAX_KEYWORD_UTF8_BYTES = Math.floor((MAX_KW_BASE64URL_LEN * 6) / 8);
export const MAX_CLIPBOARD_CODE_POINTS = 64;

const textEncoder = new TextEncoder();

/**
 * @param {string} raw
 * @returns {string}
 */
export function normalizeKeyword(raw) {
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
export function truncateUtf8ByCodePoints(text, maxBytes) {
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
export function truncateByCodePoints(text, maxCodePoints) {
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
export function sanitizeBotUsername(input) {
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
export function base64UrlEncode(bytes) {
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
export function encodeKeywordStartParam(normalizedKeyword) {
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
export function prepareKeywordPayload(rawKeyword, emptySource) {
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
export function buildTelegramLink(botUsername, startParam, useDesktopScheme) {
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
export function buildSearchLink(rawKeyword, options) {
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