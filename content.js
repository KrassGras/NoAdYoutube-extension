(() => {
  "use strict";

  const DEFAULTS = {
    enabled: true,
    mode: "theater", // "theater" | "fullscreen"
    autoUnmute: true,
    showButton: true,
    hoverLock: true,
  };

  const CARD_SELECTORS = [
    "ytd-rich-item-renderer",
    "ytd-video-renderer",
    "ytd-compact-video-renderer",
    "ytd-grid-video-renderer",
    "ytd-playlist-video-renderer",
    "yt-lockup-view-model",
    "[data-ytpe-card]",
  ].join(",");

  const PREVIEW_SELECTORS = [
    "ytd-video-preview",
    "[data-ytpe-preview]",
  ].join(",");

  const SPEEDS = [1, 1.25, 1.5, 2];

  const ICONS = {
    expand: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>`,
    collapse: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/></svg>`,
    play: `<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>`,
    pause: `<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>`,
    volumeHigh: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" stroke="none"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a9.5 9.5 0 0 1 0 14"/></svg>`,
    volumeMuted: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" stroke="none"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/></svg>`,
    back10: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><text x="12" y="15.5" font-size="7.5" font-weight="700" text-anchor="middle" fill="currentColor" stroke="none">10</text></svg>`,
    fwd10: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/><text x="12" y="15.5" font-size="7.5" font-weight="700" text-anchor="middle" fill="currentColor" stroke="none">10</text></svg>`,
    close: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`,
    openExt: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>`,
  };

  let settings = { ...DEFAULTS };
  let lastHoveredCard = null;
  let activePreview = null;
  let activeVideo = null;
  let activeMeta = { title: "YouTube Preview", url: "" };
  let isExpanded = false;
  let isDraggingSeek = false;
  let userPaused = false;
  let expandedAt = 0;
  let liftedAncestors = [];
  let hudIdleTimer = null;
  let keepAliveTimer = null;
  let toastTimer = null;
  let rafId = null;
  let videoEventCleanup = null;

  // --- Settings sync (works both as Chrome Extension & standalone demo) ---
  function loadSettings() {
    if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.sync) {
      chrome.storage.sync.get(DEFAULTS, (stored) => {
        settings = { ...DEFAULTS, ...stored };
        updateExpandButton();
      });
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== "sync") return;
        for (const [key, change] of Object.entries(changes)) {
          settings[key] = change.newValue;
        }
        if (!settings.enabled && isExpanded) {
          collapsePreview();
        }
        updateExpandButton();
      });
    }
  }

  // --- Utilities ---
  function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
    const total = Math.floor(seconds);
    const hrs = Math.floor(total / 3600);
    const mins = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    if (hrs > 0) {
      return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    }
    return `${mins}:${String(secs).padStart(2, "0")}`;
  }

  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.add("ytpe-toast-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove("ytpe-toast-visible");
    }, 1500);
  }

  function getActivePreviewElement() {
    const candidates = document.querySelectorAll(PREVIEW_SELECTORS);
    for (const el of candidates) {
      const videos = Array.from(el.querySelectorAll("video"));
      if (videos.length === 0) continue;
      // Prefer an active/playing video over any empty placeholder <video>
      const video =
        videos.find((v) => !v.paused && v.readyState > 0) ||
        videos.find((v) => v.readyState > 0 || Boolean(v.currentSrc)) ||
        videos[0];
      const rect = el.getBoundingClientRect();
      if (rect.width >= 80 && rect.height >= 45) {
        const style = window.getComputedStyle(el);
        if (style.display !== "none" && style.visibility !== "hidden" && parseFloat(style.opacity) > 0.05) {
          return { preview: el, video };
        }
      }
    }
    return null;
  }

  function liftAncestors(el) {
    unliftAncestors();
    let cur = el ? el.parentElement : null;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      cur.classList.add("ytpe-ancestor-lift");
      liftedAncestors.push(cur);
      cur = cur.parentElement;
    }
  }

  function unliftAncestors() {
    for (const el of liftedAncestors) {
      el.classList.remove("ytpe-ancestor-lift");
    }
    liftedAncestors = [];
  }

  function extractMetadata(card, preview) {
    let title = "";
    let url = "";

    const searchRoots = [card, preview].filter(Boolean);
    for (const root of searchRoots) {
      if (!title) {
        const titleEl =
          root.querySelector("#video-title") ||
          root.querySelector("[data-ytpe-title]") ||
          root.querySelector("h3 a") ||
          root.querySelector("h3");
        if (titleEl && titleEl.textContent.trim()) {
          title = titleEl.textContent.trim();
        }
      }
      if (!url) {
        const linkEl =
          root.querySelector("a#thumbnail[href]") ||
          root.querySelector("a#video-title-link[href]") ||
          root.querySelector("a#video-title[href]") ||
          root.querySelector("a[href*='/watch?v=']") ||
          root.querySelector("a[href]");
        if (linkEl && linkEl.href) {
          url = linkEl.href;
        }
      }
    }

    return {
      title: title || "YouTube Video Preview",
      url,
    };
  }

  // --- UI Construction ---
  const expandBtn = document.createElement("button");
  expandBtn.type = "button";
  expandBtn.className = "ytpe-expand-btn";
  expandBtn.setAttribute("aria-label", "Expand video preview to fullscreen");
  expandBtn.innerHTML = `${ICONS.expand}<span>Expand</span>`;
  expandBtn.title = "Expand preview (Shift+F)";

  const backdrop = document.createElement("div");
  backdrop.className = "ytpe-backdrop";

  const hud = document.createElement("div");
  hud.className = "ytpe-hud";
  hud.innerHTML = `
    <div class="ytpe-hud-top">
      <div class="ytpe-title-wrap">
        <span class="ytpe-badge">Preview Mode</span>
        <h2 class="ytpe-title" id="ytpe-hud-title">YouTube Preview</h2>
      </div>
      <div class="ytpe-top-actions">
        <a class="ytpe-pill-btn" id="ytpe-open-link" target="_blank" rel="noopener noreferrer">
          ${ICONS.openExt}
          <span>Open Video</span>
        </a>
        <button type="button" class="ytpe-icon-btn ytpe-close-btn" id="ytpe-close-btn" title="Exit preview (Esc)" aria-label="Exit expanded preview">
          ${ICONS.close}
        </button>
      </div>
    </div>

    <div class="ytpe-hud-bottom">
      <div class="ytpe-progress-wrap" id="ytpe-progress-wrap" role="slider" aria-label="Seek preview" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
        <div class="ytpe-seek-tooltip" id="ytpe-seek-tooltip">0:00</div>
        <div class="ytpe-progress-track">
          <div class="ytpe-progress-buffered" id="ytpe-progress-buffered"></div>
          <div class="ytpe-progress-filled" id="ytpe-progress-filled"></div>
          <div class="ytpe-progress-thumb" id="ytpe-progress-thumb"></div>
        </div>
      </div>

      <div class="ytpe-controls-row">
        <div class="ytpe-controls-left">
          <button type="button" class="ytpe-icon-btn" id="ytpe-play-btn" title="Play / Pause (Space)" aria-label="Play or pause">
            ${ICONS.pause}
          </button>
          <button type="button" class="ytpe-icon-btn" id="ytpe-back-btn" title="Back 10s (←)" aria-label="Seek backward 10 seconds">
            ${ICONS.back10}
          </button>
          <button type="button" class="ytpe-icon-btn" id="ytpe-fwd-btn" title="Forward 10s (→)" aria-label="Seek forward 10 seconds">
            ${ICONS.fwd10}
          </button>
          <div class="ytpe-volume-group">
            <button type="button" class="ytpe-icon-btn" id="ytpe-mute-btn" title="Mute / Unmute (M)" aria-label="Toggle mute">
              ${ICONS.volumeMuted}
            </button>
            <input type="range" class="ytpe-volume-slider" id="ytpe-volume-slider" min="0" max="1" step="0.02" value="1" aria-label="Volume" />
          </div>
          <span class="ytpe-time" id="ytpe-time">0:00 / 0:00</span>
        </div>

        <div class="ytpe-controls-right">
          <button type="button" class="ytpe-speed-btn" id="ytpe-speed-btn" title="Playback speed">1x</button>
          <button type="button" class="ytpe-icon-btn" id="ytpe-fs-btn" title="Toggle true fullscreen (F)" aria-label="Toggle browser fullscreen">
            ${ICONS.expand}
          </button>
        </div>
      </div>
    </div>
  `;

  const toastEl = document.createElement("div");
  toastEl.className = "ytpe-toast";

  function mountUI() {
    if (!document.body.contains(backdrop)) document.body.appendChild(backdrop);
    if (!document.body.contains(hud)) document.body.appendChild(hud);
    if (!document.body.contains(toastEl)) document.body.appendChild(toastEl);
  }

  function mountExpandButton(preview) {
    // Mount inside ytd-video-preview (never on document.body) so moving the
    // cursor onto the button never fires mouseleave/pointerleave on the preview.
    const host =
      preview.querySelector("#video-preview-container") ||
      preview.querySelector("#player-container") ||
      preview;

    if (window.getComputedStyle(host).position === "static") {
      host.style.position = "relative";
    }
    if (expandBtn.parentElement !== host) {
      host.appendChild(expandBtn);
    }
  }

  const hudTitle = hud.querySelector("#ytpe-hud-title");
  const openLink = hud.querySelector("#ytpe-open-link");
  const closeBtn = hud.querySelector("#ytpe-close-btn");
  const progressWrap = hud.querySelector("#ytpe-progress-wrap");
  const progressBuffered = hud.querySelector("#ytpe-progress-buffered");
  const progressFilled = hud.querySelector("#ytpe-progress-filled");
  const progressThumb = hud.querySelector("#ytpe-progress-thumb");
  const seekTooltip = hud.querySelector("#ytpe-seek-tooltip");
  const playBtn = hud.querySelector("#ytpe-play-btn");
  const backBtn = hud.querySelector("#ytpe-back-btn");
  const fwdBtn = hud.querySelector("#ytpe-fwd-btn");
  const muteBtn = hud.querySelector("#ytpe-mute-btn");
  const volumeSlider = hud.querySelector("#ytpe-volume-slider");
  const timeEl = hud.querySelector("#ytpe-time");
  const speedBtn = hud.querySelector("#ytpe-speed-btn");
  const fsBtn = hud.querySelector("#ytpe-fs-btn");

  // --- Hover Lock (keeps YouTube preview alive while expanded & while hovering Expand button) ---
  function blockLeaveEvent(e) {
    if (!e.isTrusted) return;
    const movingToButton =
      e.relatedTarget &&
      (e.relatedTarget === expandBtn || expandBtn.contains(e.relatedTarget));

    if (movingToButton) {
      e.stopImmediatePropagation();
      return;
    }

    if (!isExpanded || !settings.hoverLock) return;
    // While expanded, swallow all leave events so YouTube never tears down the preview
    e.stopImmediatePropagation();
  }

  function blockExpandedPointerMove(e) {
    if (!isExpanded || !settings.hoverLock) return;
    if (!e.isTrusted) return;
    wakeHud();
    // Allow events targeting our HUD controls to reach the HUD, then stop in bubble phase.
    // Block all other move/over/enter events from reaching YouTube's global hover-exit listeners.
    if (!hud.contains(e.target)) {
      e.stopImmediatePropagation();
    }
  }

  function startKeepAlive() {
    stopKeepAlive();
    keepAliveTimer = setInterval(() => {
      if (!isExpanded || !settings.hoverLock || !activePreview) return;
      const target = activePreview.querySelector("#inline-preview-player") || activePreview;
      const rect = target.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      ["mouseover", "mousemove"].forEach((type) => {
        target.dispatchEvent(
          new MouseEvent(type, { bubbles: true, cancelable: true, clientX: cx, clientY: cy })
        );
        if (lastHoveredCard) {
          lastHoveredCard.dispatchEvent(
            new MouseEvent(type, { bubbles: true, cancelable: true, clientX: cx, clientY: cy })
          );
        }
      });
    }, 800);
  }

  function stopKeepAlive() {
    if (keepAliveTimer) {
      clearInterval(keepAliveTimer);
      keepAliveTimer = null;
    }
  }

  function simulateHoverOnCard(card) {
    if (!card) return;
    const thumb =
      card.querySelector("a#thumbnail") ||
      card.querySelector("ytd-thumbnail") ||
      card.querySelector("[data-ytpe-thumb]") ||
      card;
    const rect = thumb.getBoundingClientRect();
    const opts = {
      bubbles: true,
      cancelable: true,
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2,
      view: window,
    };
    ["pointerenter", "pointerover", "mouseenter", "mouseover", "mousemove"].forEach((type) => {
      thumb.dispatchEvent(new MouseEvent(type, opts));
    });
  }

  // --- HUD Synchronization ---
  function syncHudState() {
    if (!activeVideo) return;
    const dur = activeVideo.duration || 0;
    const cur = activeVideo.currentTime || 0;
    const pct = dur > 0 ? Math.min(100, Math.max(0, (cur / dur) * 100)) : 0;

    if (!isDraggingSeek) {
      progressFilled.style.width = `${pct}%`;
      progressThumb.style.left = `${pct}%`;
      progressWrap.setAttribute("aria-valuenow", String(Math.round(pct)));
    }

    if (dur > 0 && activeVideo.buffered && activeVideo.buffered.length > 0) {
      const bufferedEnd = activeVideo.buffered.end(activeVideo.buffered.length - 1);
      const bufPct = Math.min(100, (bufferedEnd / dur) * 100);
      progressBuffered.style.width = `${bufPct}%`;
    }

    timeEl.textContent = `${formatTime(cur)} / ${formatTime(dur)}`;
    playBtn.innerHTML = activeVideo.paused ? ICONS.play : ICONS.pause;

    const muted = activeVideo.muted || activeVideo.volume === 0;
    muteBtn.innerHTML = muted ? ICONS.volumeMuted : ICONS.volumeHigh;
    volumeSlider.value = String(muted ? 0 : activeVideo.volume);
    speedBtn.textContent = `${activeVideo.playbackRate}x`;
    fsBtn.innerHTML = document.fullscreenElement ? ICONS.collapse : ICONS.expand;
  }

  function wakeHud() {
    if (!isExpanded) return;
    hud.classList.add("ytpe-hud-open");
    hud.classList.remove("ytpe-hud-hidden");
    clearTimeout(hudIdleTimer);
    hudIdleTimer = setTimeout(() => {
      if (isExpanded && activeVideo && !activeVideo.paused && !isDraggingSeek) {
        hud.classList.remove("ytpe-hud-open");
        hud.classList.add("ytpe-hud-hidden");
      }
    }, 2600);
  }

  function attachVideoListeners(video) {
    detachVideoListeners();
    const onUpdate = () => syncHudState();
    const onPauseGuard = () => {
      // If YouTube's hover/blur teardown pauses the video while expanded (and user didn't pause), resume it.
      if (isExpanded && !userPaused) {
        video.play().catch(() => {});
      }
      syncHudState();
    };
    const events = ["timeupdate", "play", "volumechange", "ratechange", "loadedmetadata", "progress"];
    events.forEach((ev) => video.addEventListener(ev, onUpdate));
    video.addEventListener("pause", onPauseGuard);
    videoEventCleanup = () => {
      events.forEach((ev) => video.removeEventListener(ev, onUpdate));
      video.removeEventListener("pause", onPauseGuard);
    };
  }

  function detachVideoListeners() {
    if (videoEventCleanup) {
      videoEventCleanup();
      videoEventCleanup = null;
    }
  }

  function tryUnmute(preview, video) {
    if (!settings.autoUnmute) return;
    // Try clicking YouTube's native mute button if present so internal state stays synced
    const nativeMuteBtn =
      preview.querySelector(".ytp-unmute") ||
      preview.querySelector("button[aria-label*='Unmute' i]") ||
      preview.querySelector("[data-ytpe-native-mute]");
    if (nativeMuteBtn && video.muted) {
      nativeMuteBtn.click();
    }
    video.muted = false;
    if (video.volume === 0) video.volume = 0.85;
  }

  // --- Expand / Collapse ---
  function expandPreview(target) {
    if (!settings.enabled) return;
    const found = target || getActivePreviewElement();
    if (!found) {
      showToast("Hover a video thumbnail to load its preview first");
      return;
    }

    activePreview = found.preview;
    activeVideo = found.video;
    activeMeta = extractMetadata(lastHoveredCard, activePreview);
    isExpanded = true;
    userPaused = false;
    expandedAt = Date.now();

    mountUI();
    expandBtn.classList.remove("ytpe-visible");

    hudTitle.textContent = activeMeta.title;
    if (activeMeta.url) {
      openLink.href = activeMeta.url;
      openLink.style.display = "inline-flex";
    } else {
      openLink.style.display = "none";
    }

    document.documentElement.classList.add("ytpe-scroll-lock");
    document.body.classList.add("ytpe-scroll-lock");
    // Lift every ancestor from activeVideo (inside ytd-video-preview) all the way up to <body>
    liftAncestors(activeVideo);
    activePreview.classList.add("ytpe-expanded");

    attachVideoListeners(activeVideo);
    tryUnmute(activePreview, activeVideo);

    if (activeVideo.paused) {
      activeVideo.play().catch(() => {});
    }

    syncHudState();
    wakeHud();
    startKeepAlive();

    if (settings.mode === "fullscreen" && !document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    }
  }

  function collapsePreview() {
    if (!isExpanded) return;
    isExpanded = false;
    userPaused = false;

    stopKeepAlive();
    detachVideoListeners();
    clearTimeout(hudIdleTimer);

    hud.classList.remove("ytpe-hud-open", "ytpe-hud-hidden");
    backdrop.classList.remove("ytpe-active");
    document.documentElement.classList.remove("ytpe-scroll-lock");
    document.body.classList.remove("ytpe-scroll-lock");

    if (activePreview) {
      activePreview.classList.remove("ytpe-expanded");
    }
    unliftAncestors();

    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }

    activePreview = null;
    activeVideo = null;
    updateExpandButton();
  }

  function togglePlay() {
    if (!activeVideo) return;
    if (activeVideo.paused) {
      userPaused = false;
      activeVideo.play().catch(() => {});
    } else {
      userPaused = true;
      activeVideo.pause();
    }
    wakeHud();
  }

  function toggleMute() {
    if (!activeVideo) return;
    activeVideo.muted = !activeVideo.muted;
    if (!activeVideo.muted && activeVideo.volume === 0) {
      activeVideo.volume = 0.85;
    }
    showToast(activeVideo.muted ? "Muted" : `Volume ${Math.round(activeVideo.volume * 100)}%`);
    wakeHud();
  }

  function seekBy(delta) {
    if (!activeVideo || !Number.isFinite(activeVideo.duration)) return;
    activeVideo.currentTime = Math.max(0, Math.min(activeVideo.duration, activeVideo.currentTime + delta));
    showToast(delta > 0 ? `+${delta}s` : `${delta}s`);
    wakeHud();
  }

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
    wakeHud();
  }

  function cycleSpeed() {
    if (!activeVideo) return;
    const idx = SPEEDS.indexOf(activeVideo.playbackRate);
    const next = SPEEDS[(idx + 1) % SPEEDS.length];
    activeVideo.playbackRate = next;
    showToast(`Speed ${next}x`);
    wakeHud();
  }

  // --- Floating Expand Button Positioning ---
  function updateExpandButton() {
    if (!settings.enabled || !settings.showButton || isExpanded) {
      expandBtn.classList.remove("ytpe-visible");
      return;
    }

    const found = getActivePreviewElement();
    if (!found) {
      expandBtn.classList.remove("ytpe-visible");
      return;
    }

    mountUI();
    mountExpandButton(found.preview);
    expandBtn.classList.add("ytpe-visible");
  }

  function scheduleButtonUpdate() {
    if (rafId) return;
    rafId = requestAnimationFrame(() => {
      rafId = null;
      updateExpandButton();
    });
  }

  // --- Event Listeners ---
  // Prevent YouTube's underlying thumbnail link / preview handlers from reacting to button clicks
  ["pointerdown", "mousedown", "pointerup", "mouseup", "click"].forEach((evType) => {
    expandBtn.addEventListener(evType, (e) => {
      e.stopPropagation();
      if (evType === "click" || evType === "pointerdown" || evType === "mousedown") {
        e.preventDefault();
      }
      if (evType === "click") {
        expandPreview();
      }
    });
  });

  // Keep hover state alive on the preview when hovering the Expand button itself
  ["pointerenter", "mouseenter", "pointerover", "mouseover"].forEach((evType) => {
    expandBtn.addEventListener(evType, (e) => {
      e.stopPropagation();
    });
  });

  closeBtn.addEventListener("click", collapsePreview);
  playBtn.addEventListener("click", togglePlay);
  backBtn.addEventListener("click", () => seekBy(-10));
  fwdBtn.addEventListener("click", () => seekBy(10));
  muteBtn.addEventListener("click", toggleMute);
  speedBtn.addEventListener("click", cycleSpeed);
  fsBtn.addEventListener("click", toggleFullscreen);

  volumeSlider.addEventListener("input", () => {
    if (!activeVideo) return;
    const val = parseFloat(volumeSlider.value);
    activeVideo.volume = val;
    activeVideo.muted = val === 0;
    wakeHud();
  });

  // Scrubber click & drag
  function seekFromPointer(e) {
    if (!activeVideo || !Number.isFinite(activeVideo.duration)) return;
    const rect = progressWrap.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const targetTime = ratio * activeVideo.duration;
    progressFilled.style.width = `${ratio * 100}%`;
    progressThumb.style.left = `${ratio * 100}%`;
    seekTooltip.style.left = `${ratio * 100}%`;
    seekTooltip.textContent = formatTime(targetTime);
    return targetTime;
  }

  progressWrap.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    e.stopPropagation();
    isDraggingSeek = true;
    progressWrap.classList.add("ytpe-dragging");
    progressWrap.setPointerCapture(e.pointerId);
    const t = seekFromPointer(e);
    if (t !== undefined) activeVideo.currentTime = t;
    wakeHud();
  });

  progressWrap.addEventListener("pointermove", (e) => {
    if (!activeVideo || !Number.isFinite(activeVideo.duration)) return;
    const rect = progressWrap.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    seekTooltip.style.left = `${ratio * 100}%`;
    seekTooltip.textContent = formatTime(ratio * activeVideo.duration);
    if (isDraggingSeek) {
      const t = seekFromPointer(e);
      if (t !== undefined) activeVideo.currentTime = t;
    }
  });

  progressWrap.addEventListener("pointerup", (e) => {
    if (!isDraggingSeek) return;
    isDraggingSeek = false;
    progressWrap.classList.remove("ytpe-dragging");
    progressWrap.releasePointerCapture?.(e.pointerId);
    wakeHud();
  });

  // Click backdrop/video stage to toggle play/pause; double-click to toggle fullscreen
  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) collapsePreview();
  });

  document.addEventListener(
    "click",
    (e) => {
      if (!isExpanded || !activePreview) return;
      if (hud.contains(e.target) || expandBtn.contains(e.target)) return;
      if (activePreview.contains(e.target)) {
        e.preventDefault();
        e.stopPropagation();
        togglePlay();
      }
    },
    true
  );

  document.addEventListener(
    "dblclick",
    (e) => {
      if (!isExpanded || !activePreview) return;
      if (hud.contains(e.target)) return;
      if (activePreview.contains(e.target)) {
        e.preventDefault();
        e.stopPropagation();
        toggleFullscreen();
      }
    },
    true
  );

  // Track hovered video card & wake HUD
  document.addEventListener(
    "pointermove",
    (e) => {
      if (isExpanded) {
        wakeHud();
        return;
      }
      const card = e.target.closest?.(CARD_SELECTORS);
      if (card) lastHoveredCard = card;
      scheduleButtonUpdate();
    },
    { passive: true }
  );

  // Capture-phase hover-leave, focus-loss & move blockers when expanded
  ["mouseleave", "pointerleave", "mouseout", "pointerout"].forEach((eventType) => {
    window.addEventListener(eventType, blockLeaveEvent, true);
  });

  ["blur", "focusout"].forEach((eventType) => {
    window.addEventListener(
      eventType,
      (e) => {
        if (isExpanded && settings.hoverLock) {
          e.stopImmediatePropagation();
        }
      },
      true
    );
  });

  ["mousemove", "pointermove", "mouseover", "pointerover", "mouseenter", "pointerenter"].forEach((eventType) => {
    window.addEventListener(eventType, blockExpandedPointerMove, true);
    hud.addEventListener(eventType, (e) => {
      if (isExpanded && settings.hoverLock) {
        e.stopPropagation();
      }
    });
  });

  // Keyboard shortcuts
  document.addEventListener("keydown", (e) => {
    if (!settings.enabled) return;
    const tag = (e.target.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || e.target.isContentEditable) return;

    if (isExpanded) {
      switch (e.key) {
        case "Escape":
          e.preventDefault();
          collapsePreview();
          break;
        case " ":
        case "k":
        case "K":
          e.preventDefault();
          togglePlay();
          break;
        case "m":
        case "M":
          e.preventDefault();
          toggleMute();
          break;
        case "ArrowLeft":
          e.preventDefault();
          seekBy(-5);
          break;
        case "ArrowRight":
          e.preventDefault();
          seekBy(5);
          break;
        case "f":
        case "F":
          e.preventDefault();
          toggleFullscreen();
          break;
      }
      return;
    }

    // Shift + F expands the currently hovered video preview
    if (e.shiftKey && (e.key === "F" || e.key === "f")) {
      e.preventDefault();
      const found = getActivePreviewElement();
      if (found) {
        expandPreview(found);
      } else if (lastHoveredCard) {
        simulateHoverOnCard(lastHoveredCard);
        showToast("Activating preview…");
        let attempts = 0;
        const waitTimer = setInterval(() => {
          attempts += 1;
          const retry = getActivePreviewElement();
          if (retry) {
            clearInterval(waitTimer);
            expandPreview(retry);
          } else if (attempts > 16) {
            clearInterval(waitTimer);
            showToast("Preview unavailable for this video");
          }
        }, 150);
      }
    }
  });

  document.addEventListener("fullscreenchange", syncHudState);
  window.addEventListener("scroll", scheduleButtonUpdate, { passive: true });
  window.addEventListener("resize", scheduleButtonUpdate, { passive: true });

  // Observe DOM mutations (YouTube is an SPA that dynamically activates ytd-video-preview)
  const observer = new MutationObserver(() => {
    if (!isExpanded) scheduleButtonUpdate();
  });

  function init() {
    loadSettings();
    mountUI();
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["hidden", "style", "active", "class"],
    });
    // Also expose a minimal hook for the local demo/test harness
    window.__YTPE__ = {
      expandPreview,
      collapsePreview,
      isExpanded: () => isExpanded,
    };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
