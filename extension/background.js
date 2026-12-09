import {
  DEFAULT_BOT,
  buildSearchLink,
  sanitizeBotUsername,
} from "./lib/deeplink.js";

const STORAGE_KEYS = {
  bot: "botUsername",
  desktop: "useDesktopScheme",
  floatEnabled: "floatEnabled",
};

const DEFAULTS = {
  [STORAGE_KEYS.bot]: DEFAULT_BOT,
  [STORAGE_KEYS.desktop]: false,
  [STORAGE_KEYS.floatEnabled]: true,
};

async function getSettings() {
  const stored = await chrome.storage.sync.get(DEFAULTS);
  return {
    botUsername: sanitizeBotUsername(stored[STORAGE_KEYS.bot]),
    useDesktopScheme: Boolean(stored[STORAGE_KEYS.desktop]),
    floatEnabled: stored[STORAGE_KEYS.floatEnabled] !== false,
  };
}

function menuTitle(bot) {
  return `Search "%s" on Telegram (@${bot})`;
}

async function recreateContextMenu() {
  const settings = await getSettings();
  await chrome.contextMenus.removeAll();
  chrome.contextMenus.create({
    id: "tqs-search",
    title: menuTitle(settings.botUsername),
    contexts: ["selection"],
  });
}

async function openKeywordSearch(rawKeyword) {
  const settings = await getSettings();
  const link = buildSearchLink(rawKeyword, {
    botUsername: settings.botUsername,
    useDesktopScheme: settings.useDesktopScheme,
    emptySource: "gh_ext",
  });
  if (link.clipboardText) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) {
      chrome.tabs
        .sendMessage(tab.id, { type: "TQS_CLIPBOARD", text: link.clipboardText })
        .catch(() => {});
    }
  }
  await chrome.tabs.create({ url: link.url, active: true });
}

chrome.runtime.onInstalled.addListener(() => {
  recreateContextMenu();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "sync") {
    if (
      STORAGE_KEYS.bot in changes ||
      STORAGE_KEYS.desktop in changes
    ) {
      recreateContextMenu();
    }
  }
});

chrome.contextMenus.onClicked.addListener((info) => {
  if (info.menuItemId === "tqs-search" && info.selectionText) {
    openKeywordSearch(info.selectionText);
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "TQS_GET_SETTINGS") {
    getSettings().then(sendResponse);
    return true;
  }
  if (message?.type === "TQS_OPEN_SEARCH") {
    openKeywordSearch(message.keyword ?? "").then(() => sendResponse({ ok: true }));
    return true;
  }
  if (message?.type === "TQS_REFRESH_MENU") {
    recreateContextMenu().then(() => sendResponse({ ok: true }));
    return true;
  }
  return false;
});

recreateContextMenu();