(function () {
  "use strict";

  const { buildSearchLink, normalizeKeyword } = globalThis.TQSDeepLink;

  const MIN_SEL = 2;
  const MAX_SEL = 120;
  const EDITABLE_SELECTOR =
    "input, textarea, [contenteditable=''], [contenteditable='true'], [contenteditable='plaintext-only']";

  let settings = {
    floatEnabled: true,
    botUsername: "cqbot",
    useDesktopScheme: false,
  };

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

  function codePointLength(text) {
    let n = 0;
    for (const _ of text) n += 1;
    return n;
  }

  function nodeInEditable(node) {
    if (!node) return false;
    const el =
      node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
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

  function selectionText() {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return "";
    return sel.toString();
  }

  function isAltSearchShortcut(e) {
    return (
      e.altKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      (e.code === "KeyS" || e.key === "s" || e.key === "S")
    );
  }

  async function writeClipboardForKeyword(raw) {
    const link = buildSearchLink(raw, {
      botUsername: settings.botUsername,
      useDesktopScheme: settings.useDesktopScheme,
      emptySource: "gh_ext",
    });
    const text = link.clipboardText;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      /* silent */
    }
  }

  function ensureCapsule() {
    if (host) return;
    host = document.createElement("div");
    host.id = "tqs-extension-host";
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
    capsule.addEventListener("click", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!lastText) return;
      await writeClipboardForKeyword(lastText);
      chrome.runtime.sendMessage({
        type: "TQS_OPEN_SEARCH",
        keyword: lastText,
      });
      hideCapsule();
    });
    shadow.appendChild(style);
    shadow.appendChild(capsule);
    document.documentElement.appendChild(host);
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

  function onSelectionChange() {
    if (!settings.floatEnabled) {
      hideCapsule();
      return;
    }
    if (selectionInEditable()) {
      hideCapsule();
      return;
    }
    const text = selectionText();
    const normalized = normalizeKeyword(text);
    const len = codePointLength(normalized);
    if (len < MIN_SEL || len > MAX_SEL) {
      hideCapsule();
      return;
    }
    lastText = text;
    ensureCapsule();
    positionCapsule();
  }

  function refreshSettings() {
    chrome.runtime.sendMessage({ type: "TQS_GET_SETTINGS" }, (resp) => {
      if (chrome.runtime.lastError || !resp) return;
      settings = resp;
      if (!settings.floatEnabled) hideCapsule();
    });
  }

  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === "TQS_CLIPBOARD" && message.text) {
      navigator.clipboard.writeText(message.text).catch(() => {});
    }
    if (message?.type === "TQS_SETTINGS_CHANGED") {
      refreshSettings();
    }
  });

  document.addEventListener("selectionchange", onSelectionChange);
  document.addEventListener("keydown", async (e) => {
    if (isAltSearchShortcut(e)) {
      if (selectionInEditable()) return;
      const text = selectionText();
      if (normalizeKeyword(text)) {
        e.preventDefault();
        await writeClipboardForKeyword(text);
        chrome.runtime.sendMessage({
          type: "TQS_OPEN_SEARCH",
          keyword: text,
        });
        hideCapsule();
      }
    }
    if (e.key === "Escape") hideCapsule();
  });
  document.addEventListener("scroll", hideCapsule, true);
  document.addEventListener(
    "mousedown",
    (e) => {
      if (!host) return;
      const path = e.composedPath ? e.composedPath() : [];
      if (!path.includes(host)) {
        hideCapsule();
      }
    },
    true,
  );

  refreshSettings();
})();