# YouTube Preview Expander

A lightweight Manifest V3 Chrome extension that expands YouTube's native inline hover video preview into a **Theater Overlay** or **True Fullscreen** view while keeping sound, scrubbing, and playback controls working smoothly.

## How It Works

1. Hover over any video thumbnail on YouTube (Home, Subscriptions, Search, or Watch sidebar) to trigger YouTube's native inline preview (`ytd-video-preview`).
2. A sleek floating **Expand** pill appears in the top-left corner of the preview — or press `Shift + F`.
3. Clicking **Expand** promotes the live `<video>` container (without cloning or detaching it) to fill the viewport, locks the hover state so YouTube keeps the preview alive, optionally unmutes audio, and shows a dark-glass floating HUD.
4. Scrub through the timeline, adjust volume/mute, skip `±10s`, change playback speed, jump to the full video page, or press `Esc` to exit cleanly.

## Features

- **Hover-Lock Keep-Alive**: Stops `mouseleave` / `pointerleave` / `mouseout` events from dismissing the preview and sends periodic synthetic `mousemove` events while expanded.
- **Two Expand Modes** (configurable in the extension popup):
  - **Theater Overlay** — fills the browser viewport with instant `Esc` exit.
  - **True Fullscreen** — uses the browser Fullscreen API.
- **Auto-Unmute on Expand** — clicks YouTube's native unmute button and unmutes the underlying video element.
- **Full Floating HUD** — auto-hides after 2.6 seconds of inactivity:
  - Play / Pause (`Space` or `K`)
  - Interactive scrubber with hover timestamp preview & buffered indicator
  - Skip `-10s` / `+10s` buttons and `←` / `→` (`±5s`) arrow keys
  - Mute / Unmute (`M`) & volume slider
  - Playback speed toggle (`1x`, `1.25x`, `1.5x`, `2x`)
  - Direct **Open Video** link
  - Browser Fullscreen toggle (`F`) & Close (`Esc`)

## Installation (Load Unpacked)

1. Open Chrome and navigate to `chrome://extensions`.
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked**.
4. Select this directory (`/work`).
5. Visit `https://www.youtube.com` and hover over any video thumbnail.

## Project Structure

- [manifest.json](manifest.json) — Manifest V3 extension configuration
- [content.js](content.js) — Preview detection, hover lock, expand/collapse controller, and floating HUD
- [content.css](content.css) — Scoped (`ytpe-*`) dark-glass overlay and HUD styles
- [popup.html](popup.html), [popup.css](popup.css), [popup.js](popup.js) — Toolbar popup settings UI
- [icons/](icons/) — Extension icons (`16px`, `48px`, `128px`)
- [demo/index.html](demo/index.html) — Standalone interactive UI preview simulating a YouTube feed and loading the real `content.js` + `content.css`
