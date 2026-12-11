import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  const crc = crc32(Buffer.concat([typeBuf, data]));
  crcBuf.writeUInt32BE(crc, 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function drawIcon(size) {
  const rgba = new Uint8Array(size * size * 4);
  const cx = size * 0.42;
  const cy = size * 0.42;
  const outerR = size * 0.28;
  const innerR = size * 0.17;
  const handleW = Math.max(1, size * 0.09);
  const handleLen = size * 0.22;
  const handleAngle = Math.PI / 4;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.hypot(dx, dy);
      const t = Math.min(1, Math.max(0, y / size));
      const top = [79, 156, 255];
      const bottom = [255, 255, 255];
      const bg = [
        Math.round(lerp(top[0], bottom[0], t)),
        Math.round(lerp(top[1], bottom[1], t)),
        Math.round(lerp(top[2], bottom[2], t)),
      ];

      let alpha = 0;
      let color = bg;

      const ring = dist >= innerR && dist <= outerR;
      const lens = dist < innerR * 0.85;
      const hx = x - (cx + Math.cos(handleAngle) * outerR * 0.75);
      const hy = y - (cy + Math.sin(handleAngle) * outerR * 0.75);
      const hDist = Math.hypot(
        hx * Math.cos(handleAngle) + hy * Math.sin(handleAngle),
        -hx * Math.sin(handleAngle) + hy * Math.cos(handleAngle),
      );
      const along = hx * Math.cos(handleAngle) + hy * Math.sin(handleAngle);
      const handle =
        along > 0 &&
        along < handleLen &&
        Math.abs(-hx * Math.sin(handleAngle) + hy * Math.cos(handleAngle)) <
          handleW;

      if (lens) {
        color = [255, 255, 255];
        alpha = 230;
      } else if (ring) {
        color = [36, 99, 235];
        alpha = 255;
      } else if (handle) {
        color = [36, 99, 235];
        alpha = 255;
      } else {
        color = bg;
        alpha = 255;
      }

      rgba[idx] = color[0];
      rgba[idx + 1] = color[1];
      rgba[idx + 2] = color[2];
      rgba[idx + 3] = alpha;
    }
  }

  const rowSize = 1 + size * 4;
  const raw = Buffer.alloc(rowSize * size);
  for (let y = 0; y < size; y++) {
    const rowStart = y * rowSize;
    raw[rowStart] = 0;
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const o = rowStart + 1 + x * 4;
      raw[o] = rgba[i];
      raw[o + 1] = rgba[i + 1];
      raw[o + 2] = rgba[i + 2];
      raw[o + 3] = rgba[i + 3];
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = deflateSync(raw, { level: 9 });
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function writeIcons() {
  const iconDir = join(ROOT, "extension", "icons");
  mkdirSync(iconDir, { recursive: true });
  for (const size of [16, 48, 128]) {
    writeFileSync(join(iconDir, `icon${size}.png`), drawIcon(size));
  }
}

function collectDeeplinkExportNames(deeplinkSource) {
  const names = [];
  const re = /^export (?:const|function) (\w+)/gm;
  let match;
  while ((match = re.exec(deeplinkSource)) !== null) {
    names.push(match[1]);
  }
  return names;
}

function buildDeeplinkGlobalScript(deeplinkSource) {
  const stripped = deeplinkSource.replace(/^export /gm, "");
  const exportNames = collectDeeplinkExportNames(deeplinkSource);
  const exportProps = exportNames.map((name) => `    ${name},`).join("\n");
  return `(function (global) {
  "use strict";
${stripped}
  global.TQSDeepLink = {
${exportProps}
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
`;
}

function syncDeeplinkToExtension() {
  const src = readFileSync(join(ROOT, "src", "shared", "deeplink.mjs"), "utf8");
  const outDir = join(ROOT, "extension", "lib");
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, "deeplink.js"), src);
  writeFileSync(join(outDir, "deeplink-global.js"), buildDeeplinkGlobalScript(src));
}

const USERSCRIPT_HEADER = `// ==UserScript==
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

`;

function buildUserscriptBody(deeplinkSource) {
  const stripped = deeplinkSource.replace(/^export /gm, "");
  return `${USERSCRIPT_HEADER}
(function () {
  "use strict";

${stripped}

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
    host.style.top = \`\${top + window.scrollY}px\`;
    host.style.left = \`\${left + window.scrollX}px\`;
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
    style.textContent = \`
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
    \`;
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
`;
}

function syncUserscript() {
  const deeplinkSource = readFileSync(
    join(ROOT, "src", "shared", "deeplink.mjs"),
    "utf8",
  );
  const body = buildUserscriptBody(deeplinkSource);
  writeFileSync(join(ROOT, "userscript", "telegram-quick-search.user.js"), body);
}

function validateManifest() {
  const manifestPath = join(ROOT, "extension", "manifest.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  if (manifest.manifest_version !== 3) {
    throw new Error("manifest_version must be 3");
  }
  const required = ["name", "version", "background", "action", "permissions"];
  for (const key of required) {
    if (!(key in manifest)) {
      throw new Error(`manifest.json missing ${key}`);
    }
  }
  const perms = new Set(manifest.permissions);
  for (const p of ["contextMenus", "storage"]) {
    if (!perms.has(p)) {
      throw new Error(`manifest.json must include permission: ${p}`);
    }
  }
  const contentScripts = manifest.content_scripts;
  if (!Array.isArray(contentScripts) || contentScripts.length < 1) {
    throw new Error("manifest.json must define content_scripts");
  }
  for (const entry of contentScripts) {
    if ("type" in entry) {
      throw new Error("content_scripts must not use unsupported type field");
    }
  }
  const csJs = contentScripts[0].js;
  if (
    !Array.isArray(csJs) ||
    csJs[0] !== "lib/deeplink-global.js" ||
    csJs[1] !== "content.js"
  ) {
    throw new Error(
      "content_scripts js must load lib/deeplink-global.js before content.js",
    );
  }
  validateDeeplinkGlobalBundle();
  return manifest;
}

function validateDeeplinkGlobalBundle() {
  const globalPath = join(ROOT, "extension", "lib", "deeplink-global.js");
  const code = readFileSync(globalPath, "utf8");
  if (!code.includes("global.TQSDeepLink")) {
    throw new Error("deeplink-global.js must export globalThis.TQSDeepLink");
  }
  const required = [
    "DEFAULT_BOT",
    "buildSearchLink",
    "normalizeKeyword",
    "sanitizeBotUsername",
  ];
  for (const name of required) {
    if (!code.includes(name)) {
      throw new Error(`deeplink-global.js missing export: ${name}`);
    }
  }
}

function main() {
  writeIcons();
  syncDeeplinkToExtension();
  mkdirSync(join(ROOT, "userscript"), { recursive: true });
  syncUserscript();
  const manifest = validateManifest();
  const hash = createHash("sha256")
    .update(readFileSync(join(ROOT, "extension", "lib", "deeplink.js")))
    .digest("hex")
    .slice(0, 12);
  console.log(
    `build ok — ${manifest.name} v${manifest.version}, deeplink sync ${hash}`,
  );
}

main();