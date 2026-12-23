# Ren'Py Visual Novel UI for SillyTavern

A custom **Classic Ren'Py–style Visual Novel** UI extension for **SillyTavern** (optimized for both desktop and mobile/Android). It keeps SillyTavern's full backend—Character Cards, Lorebooks, Presets, Swipes, Streaming, and Character Expressions—while replacing the chat interface with a classic VN stage.

## Features
- **Classic Ren'Py Dialogue Box:** Dark translucent bottom text window with a floating speaker nameplate and styled `*action*` italics and `"dialogue"` highlights.
- **Typewriter Effect & Auto-Paging:** Automatically splits long replies into bite-sized pages (`1 / 3 ▼`) for comfortable reading on phones and desktops.
- **Live Streaming Support:** Streams tokens smoothly into the dialogue box without getting stuck on placeholders.
- **Full-Height Sprite Stage:** Displays full, uncropped Character Expressions sprites above the dialogue box (with automatic fallback to the character card image).
- **Quick Menu Controls:**
  - **◀ Prev / Next ▶** — Swipe between alternate AI replies or generate a new one.
  - **Reply** — Opens the inline reply box right above the dialogue window.
  - **History** — Opens a full-screen Ren'Py-style dialogue backlog.
  - **Sprite: On/Off** — Toggle the character sprite visibility.
  - **Hide** — Hide the dialogue box to view the full scene and sprite.
  - **ST Menu** — Temporarily show SillyTavern's top bar to switch characters, edit Lorebooks, or tweak API settings.
  - **Exit VN** — Return to standard SillyTavern UI anytime.

## Installation
1. In SillyTavern, open **Extensions** (stacked cubes icon) → **Install extension**.
2. Paste your repository URL: `https://github.com/ghifarinaufal12-hub/renpy-vn-ui/`
3. Install and reload SillyTavern.

## How to Use
1. Open **Extensions → Ren'Py Visual Novel UI** and check **Enable Classic Ren'Py VN Mode** (or tap the **Magic Wand** menu → **Toggle Ren'Py VN Mode**).
2. **Tap the dialogue box** (or press `Space` / `Enter` on desktop) to skip typing animation, advance pages, and open the reply bar on the final page.
3. **Desktop Shortcuts:** `H` toggles Hide UI, `Esc` closes History or unhides the UI.

## Tips for the Best VN Experience
- **Transparent Sprites:** Enable SillyTavern's built-in **Character Expressions** extension and add transparent PNG sprites (`neutral`, `joy`, `sad`, `angry`, etc.) for your character.
- **VN-Length Replies:** In SillyTavern's **AI Response Configuration** (sliders icon), set **Response (tokens)** to `120–200` and instruct the AI in your System Prompt or Author's Note to reply in short 1–3 sentence VN beats.
