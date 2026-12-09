import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_BOT,
  MAX_KEYWORD_UTF8_BYTES,
  MAX_START_PARAM_LEN,
  KW_PREFIX,
  normalizeKeyword,
  truncateUtf8ByCodePoints,
  truncateByCodePoints,
  sanitizeBotUsername,
  encodeKeywordStartParam,
  prepareKeywordPayload,
  buildTelegramLink,
  buildSearchLink,
  base64UrlEncode,
} from "../src/shared/deeplink.mjs";

function decodeKwStartParam(startParam) {
  assert.ok(startParam.startsWith(KW_PREFIX));
  const b64 = startParam.slice(KW_PREFIX.length);
  return Buffer.from(b64, "base64url").toString("utf8");
}

function assertRoundTrip(keyword) {
  const normalized = normalizeKeyword(keyword);
  if (!normalized) return;
  const startParam = encodeKeywordStartParam(normalized);
  const decoded = decodeKwStartParam(startParam);
  const truncated = truncateUtf8ByCodePoints(normalized, MAX_KEYWORD_UTF8_BYTES);
  assert.equal(decoded, truncated);
  assert.doesNotMatch(decoded, /\uFFFD/);
}

describe("normalizeKeyword", () => {
  it("collapses whitespace and trims", () => {
    assert.equal(normalizeKeyword("  hello   world  "), "hello world");
    assert.equal(normalizeKeyword("\n\tfoo"), "foo");
  });
});

describe("truncateUtf8ByCodePoints", () => {
  it("does not split multi-byte characters", () => {
    const cn = "中文测试关键词";
    const out = truncateUtf8ByCodePoints(cn, 9);
    assert.doesNotMatch(out, /\uFFFD/);
    assert.ok(Buffer.byteLength(out, "utf8") <= 9);
    assert.ok(cn.startsWith(out));
  });

  it("does not split emoji surrogate pairs", () => {
    const emoji = "🎬🔥🚀";
    const out = truncateUtf8ByCodePoints(emoji, 5);
    assert.doesNotMatch(out, /\uFFFD/);
    assert.ok(Buffer.byteLength(out, "utf8") <= 5);
  });
});

describe("encode round-trips", () => {
  const samples = [
    "hello world",
    "中文简体测试",
    "繁體中文測試",
    "Русский язык",
    "العربية",
    "日本語テスト",
    "Bahasa Indonesia",
    "🎬🔥 cinema",
  ];

  for (const sample of samples) {
    it(`round-trips: ${sample}`, () => {
      assertRoundTrip(sample);
    });
  }
});

describe("length limits", () => {
  it("kw_ start param length <= 64 for long Chinese text", () => {
    const long = "测".repeat(80);
    const payload = prepareKeywordPayload(long, "gh_ext");
    assert.ok(payload.startParam.length <= MAX_START_PARAM_LEN);
    const decoded = decodeKwStartParam(payload.startParam);
    assert.doesNotMatch(decoded, /\uFFFD/);
    assert.ok(Buffer.byteLength(decoded, "utf8") <= MAX_KEYWORD_UTF8_BYTES);
  });

  it("kw_ start param length <= 64 for long emoji text", () => {
    const long = "🎬🔥".repeat(40);
    const payload = prepareKeywordPayload(long, "gh_userscript");
    assert.ok(payload.startParam.length <= MAX_START_PARAM_LEN);
    const decoded = decodeKwStartParam(payload.startParam);
    assert.doesNotMatch(decoded, /\uFFFD/);
  });

  it("clipboard text truncates to 64 code points", () => {
    const long = "a🎬".repeat(50);
    const payload = prepareKeywordPayload(long, "gh_ext");
    let count = 0;
    for (const _ of payload.clipboardText) count += 1;
    assert.ok(count <= 64);
  });
});

describe("empty keyword fallback", () => {
  it("uses gh_ext for extension", () => {
    const link = buildSearchLink("   ", {
      emptySource: "gh_ext",
      botUsername: DEFAULT_BOT,
      useDesktopScheme: false,
    });
    assert.match(link.url, /start=gh_ext/);
    assert.equal(link.startParam, "gh_ext");
  });

  it("uses gh_userscript for userscript", () => {
    const link = buildSearchLink("", {
      emptySource: "gh_userscript",
      botUsername: DEFAULT_BOT,
      useDesktopScheme: false,
    });
    assert.match(link.url, /start=gh_userscript/);
  });
});

describe("tg:// scheme", () => {
  it("builds desktop deep link", () => {
    const url = buildTelegramLink("cqbot", "kw_YQ", true);
    assert.equal(url, "tg://resolve?domain=cqbot&start=kw_YQ");
  });

  it("builds https link by default", () => {
    const url = buildTelegramLink("cqbot", "kw_YQ", false);
    assert.equal(url, "https://t.me/cqbot?start=kw_YQ");
  });
});

describe("sanitizeBotUsername", () => {
  it("accepts valid names", () => {
    assert.equal(sanitizeBotUsername("cqbot"), "cqbot");
    assert.equal(sanitizeBotUsername("My_Bot_123"), "My_Bot_123");
  });

  it("rejects invalid names", () => {
    assert.equal(sanitizeBotUsername("ab"), DEFAULT_BOT);
    assert.equal(sanitizeBotUsername("1bad"), DEFAULT_BOT);
    assert.equal(sanitizeBotUsername("bad-bot"), DEFAULT_BOT);
    assert.equal(sanitizeBotUsername(""), DEFAULT_BOT);
  });
});

describe("base64url", () => {
  it("uses only url-safe alphabet without padding", () => {
    const bytes = new TextEncoder().encode("test 测试");
    const encoded = base64UrlEncode(bytes);
    assert.match(encoded, /^[A-Za-z0-9_-]+$/);
    assert.ok(encoded.length >= 1 && encoded.length <= 60);
  });
});

describe("truncateByCodePoints", () => {
  it("limits by code points not UTF-16 units", () => {
    const s = "a🎬".repeat(40);
    const out = truncateByCodePoints(s, 64);
    let n = 0;
    for (const _ of out) n += 1;
    assert.equal(n, 64);
  });
});