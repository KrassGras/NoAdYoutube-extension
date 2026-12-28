const DEFAULTS = {
  enabled: true,
  mode: "theater", // "theater" | "fullscreen"
  autoUnmute: true,
  showButton: true,
  hoverLock: true,
};

const MODE_HINTS = {
  theater: "Fills the browser window with instant Esc exit.",
  fullscreen: "Expands using the browser Fullscreen API.",
};

const enabledToggle = document.getElementById("enabledToggle");
const autoUnmuteToggle = document.getElementById("autoUnmuteToggle");
const showButtonToggle = document.getElementById("showButtonToggle");
const hoverLockToggle = document.getElementById("hoverLockToggle");
const modeButtons = Array.from(document.querySelectorAll(".seg-btn"));
const modeHint = document.getElementById("modeHint");
const statusDot = document.getElementById("statusDot");
const statusText = document.getElementById("statusText");

let currentSettings = { ...DEFAULTS };

function render(settings) {
  enabledToggle.checked = settings.enabled;
  autoUnmuteToggle.checked = settings.autoUnmute;
  showButtonToggle.checked = settings.showButton;
  hoverLockToggle.checked = settings.hoverLock;

  modeButtons.forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.mode === settings.mode);
  });
  modeHint.textContent = MODE_HINTS[settings.mode] || MODE_HINTS.theater;

  statusDot.classList.toggle("off", !settings.enabled);
  statusText.textContent = settings.enabled
    ? "Active on youtube.com"
    : "Paused — toggle on to enable";
}

function save(patch) {
  currentSettings = { ...currentSettings, ...patch };
  render(currentSettings);
  if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.sync) {
    chrome.storage.sync.set(patch);
  }
}

if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.sync) {
  chrome.storage.sync.get(DEFAULTS, (stored) => {
    currentSettings = { ...DEFAULTS, ...stored };
    render(currentSettings);
  });
} else {
  render(currentSettings);
}

enabledToggle.addEventListener("change", () =>
  save({ enabled: enabledToggle.checked })
);
autoUnmuteToggle.addEventListener("change", () =>
  save({ autoUnmute: autoUnmuteToggle.checked })
);
showButtonToggle.addEventListener("change", () =>
  save({ showButton: showButtonToggle.checked })
);
hoverLockToggle.addEventListener("change", () =>
  save({ hoverLock: hoverLockToggle.checked })
);

modeButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    save({ mode: btn.dataset.mode });
  });
});
