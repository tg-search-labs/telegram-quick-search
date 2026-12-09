import { DEFAULT_BOT, sanitizeBotUsername } from "./lib/deeplink.js";

const STORAGE_KEYS = {
  bot: "botUsername",
  desktop: "useDesktopScheme",
  floatEnabled: "floatEnabled",
};

const keywordInput = document.getElementById("keyword");
const goBtn = document.getElementById("go");
const floatEnabled = document.getElementById("floatEnabled");
const botInput = document.getElementById("bot");
const resetBot = document.getElementById("resetBot");
const botHint = document.getElementById("botHint");
const schemeRadios = [...document.querySelectorAll('input[name="scheme"]')];

async function load() {
  const stored = await chrome.storage.sync.get({
    [STORAGE_KEYS.bot]: DEFAULT_BOT,
    [STORAGE_KEYS.desktop]: false,
    [STORAGE_KEYS.floatEnabled]: true,
  });
  botInput.value = stored[STORAGE_KEYS.bot] || DEFAULT_BOT;
  floatEnabled.checked = stored[STORAGE_KEYS.floatEnabled] !== false;
  const desktop = Boolean(stored[STORAGE_KEYS.desktop]);
  schemeRadios.forEach((r) => {
    r.checked = (r.value === "desktop") === desktop;
  });
  updateBotHint();
}

function updateBotHint() {
  const raw = botInput.value.replace(/^@/, "").trim();
  if (!raw) {
    botHint.textContent = `Using default @${DEFAULT_BOT}`;
    botHint.classList.remove("warn");
    return;
  }
  const safe = sanitizeBotUsername(raw);
  if (safe !== raw) {
    botHint.textContent = "Invalid username; will fall back to cqbot on save.";
    botHint.classList.add("warn");
  } else {
    botHint.textContent = `Searches will open @${safe}`;
    botHint.classList.remove("warn");
  }
}

async function persist(partial) {
  await chrome.storage.sync.set(partial);
  await chrome.runtime.sendMessage({ type: "TQS_REFRESH_MENU" });
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (tab.id != null) {
      chrome.tabs.sendMessage(tab.id, { type: "TQS_SETTINGS_CHANGED" }).catch(() => {});
    }
  }
}

function openSearch() {
  const keyword = keywordInput.value;
  chrome.runtime.sendMessage({ type: "TQS_OPEN_SEARCH", keyword }, () => {
    window.close();
  });
}

goBtn.addEventListener("click", openSearch);
keywordInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") openSearch();
});

floatEnabled.addEventListener("change", () => {
  persist({ [STORAGE_KEYS.floatEnabled]: floatEnabled.checked });
});

schemeRadios.forEach((r) => {
  r.addEventListener("change", () => {
    const desktop = schemeRadios.find((x) => x.checked)?.value === "desktop";
    persist({ [STORAGE_KEYS.desktop]: desktop });
  });
});

botInput.addEventListener("input", updateBotHint);
botInput.addEventListener("change", () => {
  const safe = sanitizeBotUsername(botInput.value.replace(/^@/, ""));
  botInput.value = safe;
  persist({ [STORAGE_KEYS.bot]: safe });
  updateBotHint();
});

resetBot.addEventListener("click", () => {
  botInput.value = DEFAULT_BOT;
  persist({ [STORAGE_KEYS.bot]: DEFAULT_BOT });
  updateBotHint();
});

load();