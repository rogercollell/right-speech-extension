# Right Speech v2 Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rewrite the Right Speech Chrome extension as a compassion practice tool with a platform-agnostic engine, streaming Ollama reflections, and a beautiful contemplative UI.

**Architecture:** Modular split. `engine/` (ES modules, runs in service worker) handles sanitization, prompting, and streaming from Ollama. `ui/` (Web Components with Shadow DOM) provides two components: a breathing presence indicator and a streaming reflection panel. `adapters/gmail/` (classic scripts) wires Gmail compose detection to the engine via MessagePort and mounts the UI. Settings popup handles Ollama configuration and onboarding.

**Tech Stack:** Vanilla JavaScript (ES modules for service worker, classic scripts for content), Chrome Extension Manifest V3, Web Components with Shadow DOM, Ollama REST API (streaming), Node.js built-in test runner for engine tests.

**Spec:** `docs/superpowers/specs/2026-03-17-right-speech-v2-design.md`

---

## Spec Deviations

- **`engine/stream-relay.js` collapsed into `background.js`.** The spec lists a separate `stream-relay.js` module. In practice, the relay logic is thin enough (iterate async generator, post message chunks) to inline in the service worker. No separate file needed.
- **Manifest `content_scripts.js` expanded.** The spec shows only `adapters/gmail/index.js` as the content script. Since content scripts are classic scripts (no ES module imports), we list all UI and adapter files in dependency order. See below.

## Important: Content Script Module Strategy

Chrome Manifest V3 content scripts are **classic scripts** (no `import`/`export`). The service worker CAN use ES modules (`"type": "module"`). This means:

- **Service worker side:** `background.js` uses `import` to load `engine/*.js` modules.
- **Content script side:** All files listed in `manifest.json` `content_scripts.js` array, loaded in order. Files communicate via a shared `window.RightSpeech` namespace.

The manifest `content_scripts` entry lists files in dependency order:

```json
"js": [
  "ui/styles.js",
  "ui/presence-indicator.js",
  "ui/reflection-panel.js",
  "adapters/gmail/detector.js",
  "adapters/gmail/injector.js",
  "adapters/gmail/index.js"
]
```

## Security Note: Web Component Templates

The UI Web Components use `document.createElement` and DOM APIs for constructing their Shadow DOM contents. Style strings are set via `adoptedStyleSheets` or `<style>` elements created programmatically. No user content is ever interpolated into HTML strings. All user-facing text (reflections) is set via `textContent`, never `innerHTML`.

## Testing Strategy

- **Engine modules** (`engine/*.js`): Tested with Node.js built-in test runner (`node:test`). These are pure functions with ES module exports, no DOM, no Chrome APIs. Tests live in `tests/engine/`.
- **UI components** (`ui/*.js`): Manual testing via a standalone `tests/ui-test.html` page that loads the components outside of Gmail.
- **Gmail adapter** (`adapters/gmail/*.js`): Manual testing by loading the extension in Chrome and composing emails in Gmail.
- **Integration**: Full E2E manual testing with Ollama running locally.

---

## Chunk 1: Engine Core

The engine is the heart: pure functions, zero DOM, fully testable. Built first because everything depends on it.

### Task 1: Project Scaffolding and Manifest

**Files:**
- Create: `manifest.json`
- Keep: `icons/` (already exists)

- [ ] **Step 1: Create manifest.json**

**Important:** The spec shows only `adapters/gmail/index.js` in the `content_scripts.js` array. Override this with the full ordered list from the "Content Script Module Strategy" section above — content scripts are classic scripts and cannot use ES module imports, so all files must be listed explicitly.

Key manifest fields:
- `manifest_version: 3`
- `permissions: ["storage"]`
- `host_permissions: ["http://localhost:*/*", "http://127.0.0.1:*/*"]`
- `background.service_worker: "background.js"` with `type: "module"`
- `content_scripts` matching `https://mail.google.com/*` with `js` listing all 6 files in dependency order (see above)
- `content_security_policy.extension_pages: "script-src 'self'; object-src 'none'; connect-src http://localhost:* http://127.0.0.1:*"`
- `action.default_popup: "settings/popup.html"`

- [ ] **Step 2: Create directory structure**

```bash
mkdir -p engine ui adapters/gmail settings tests/engine
```

- [ ] **Step 3: Create minimal background.js stub**

```js
console.log('Right Speech v2: service worker loaded');
```

- [ ] **Step 4: Verify extension loads in Chrome**

Load unpacked at `chrome://extensions/`. Verify no errors, icon appears.

- [ ] **Step 5: Commit**

```bash
git add manifest.json background.js icons/
git commit -m "feat: scaffold v2 project with manifest and directory structure"
```

---

### Task 2: Input Sanitizer (engine/sanitizer.js)

**Files:**
- Create: `engine/sanitizer.js`
- Create: `tests/engine/sanitizer.test.js`

The sanitizer strips prompt injection patterns from email text and wraps it in structural delimiters. Pure functions, no dependencies.

- [ ] **Step 1: Write failing tests for sanitizer**

Create `tests/engine/sanitizer.test.js` with tests for:
- `clean()`: passes normal text unchanged, strips "ignore previous instructions", strips "you are now", strips `<|system|>` and `[INST]` markers, normalizes whitespace, strips zero-width chars, truncates at 6000 chars with marker, does not truncate under 6000
- `wrapInDelimiters()`: wraps body with subject/to and `<email>` delimiters, handles missing subject/to

Use `node:test` and `node:assert/strict`.

- [ ] **Step 2: Run tests to verify they fail**

```bash
node --test tests/engine/sanitizer.test.js
```

Expected: FAIL (module not found).

- [ ] **Step 3: Implement sanitizer**

Create `engine/sanitizer.js` with:
- `INJECTION_PATTERNS` array of regexes (ignore previous instructions, you are now, act as, pretend you are, `<|system|>`, `[INST]`, `<<SYS>>`, etc.)
- `INVISIBLE_CHARS` regex for zero-width unicode
- `clean(text)` function: strip invisible chars, strip injection patterns, normalize whitespace, truncate at 6000 chars
- `wrapInDelimiters({ body, subject, to })` function: format as `Subject: {subject}\nTo: {to}\n\n<email>\n{body}\n</email>`

- [ ] **Step 4: Run tests to verify they pass**

```bash
node --test tests/engine/sanitizer.test.js
```

Expected: All PASS.

- [ ] **Step 5: Commit**

```bash
git add engine/sanitizer.js tests/engine/sanitizer.test.js
git commit -m "feat: add input sanitizer with prompt injection defense"
```

---

### Task 3: Bodhisattva Prompt Builder (engine/prompt.js)

**Depends on:** Task 2 (imports `wrapInDelimiters` from sanitizer.js)

**Files:**
- Create: `engine/prompt.js`
- Create: `tests/engine/prompt.test.js`

- [ ] **Step 1: Write failing tests**

Tests for:
- `buildSystemPrompt()`: returns non-empty string, contains all five Pali terms (Sacca, Attha, Piya, Metta, Kala), contains anti-injection instruction about `<email>` markers, contains bodhisattva voice guidance (compassion, never shame)
- `buildUserMessage({ body, subject, to })`: includes subject and to when provided, wraps body in `<email>` delimiters

- [ ] **Step 2: Run tests to verify they fail**

```bash
node --test tests/engine/prompt.test.js
```

- [ ] **Step 3: Implement prompt builder**

Create `engine/prompt.js` with:
- `SYSTEM_PROMPT` constant containing the full bodhisattva voice prompt from the spec (section "Prompt Text")
- `buildSystemPrompt()` returns the constant
- `buildUserMessage({ body, subject, to })` calls `wrapInDelimiters` from sanitizer to format the user message. **Note:** `buildUserMessage` does NOT call `clean()` — sanitization is the caller's responsibility. The `analyze()` function (Task 5) calls `clean()` before passing text to `buildUserMessage`.

- [ ] **Step 4: Run tests to verify they pass**

```bash
node --test tests/engine/prompt.test.js
```

- [ ] **Step 5: Commit**

```bash
git add engine/prompt.js tests/engine/prompt.test.js
git commit -m "feat: add bodhisattva voice prompt builder"
```

---

### Task 4: Ollama Streaming Client (engine/ollama-client.js)

**Files:**
- Create: `engine/ollama-client.js`
- Create: `tests/engine/ollama-client.test.js`

- [ ] **Step 1: Write failing tests**

Tests for the pure/testable functions:
- `isLocalhostEndpoint()`: accepts `http://localhost:11434`, accepts `http://127.0.0.1:11434`, accepts localhost without port, rejects remote URLs, rejects empty string, rejects invalid URL
- `buildChatPayload()`: builds correct message structure with system + user roles, sets `stream: true`, sets `temperature: 0.3`

(Note: `streamChat` and `listModels` use `fetch` and are tested via integration.)

- [ ] **Step 2: Run tests to verify they fail**

```bash
node --test tests/engine/ollama-client.test.js
```

- [ ] **Step 3: Implement Ollama client**

Create `engine/ollama-client.js` with:
- `isLocalhostEndpoint(endpoint)`: validates URL hostname is localhost or 127.0.0.1
- `buildChatPayload({ model, systemPrompt, userMessage })`: returns Ollama `/api/chat` payload with `stream: true`, `temperature: 0.3`, `num_predict: 1500`
- `async function* streamChat(endpoint, payload, signal)`: validates localhost, POSTs to `/api/chat`, reads streaming NDJSON response, yields `message.content` strings. Throws descriptive errors for 403 (CORS_BLOCKED) and 404 (MODEL_NOT_FOUND).
- `async listModels(endpoint)`: GETs `/api/tags` with 5-second timeout, returns array of model names

- [ ] **Step 4: Run tests to verify they pass**

```bash
node --test tests/engine/ollama-client.test.js
```

- [ ] **Step 5: Commit**

```bash
git add engine/ollama-client.js tests/engine/ollama-client.test.js
git commit -m "feat: add Ollama streaming client with localhost enforcement"
```

---

### Task 5: Analyzer Orchestrator (engine/analyzer.js)

**Files:**
- Create: `engine/analyzer.js`
- Create: `tests/engine/analyzer.test.js`

- [ ] **Step 1: Write failing tests**

Tests for:
- `validateOutput()`: accepts normal text, truncates text over 2000 chars (appends "..."), rejects text with triple backticks (returns null), rejects text with `<script>` tags (returns null), returns null for empty/null
- `hashContent()`: returns hex string, same hash for same content, different hash for different content, trims whitespace before hashing

- [ ] **Step 2: Run tests to verify they fail**

```bash
node --test tests/engine/analyzer.test.js
```

- [ ] **Step 3: Implement analyzer**

Create `engine/analyzer.js` with:
- `validateOutput(text)`: output sanity checks per spec Layer 3
- `hashContent(text)`: SHA-256 hash using `node:crypto` (Node.js tests)
- `hashContentBrowser(text)`: SHA-256 using `crypto.subtle` (service worker context)
- `async function* analyze({ body, subject, to, endpoint, model, signal })`: orchestrator that calls `clean()` on the body, skips if cleaned body < 12 chars, builds prompt via `buildUserMessage` (with already-cleaned body), streams from Ollama, validates output progressively, yields text chunks. **Note:** `analyze()` does NOT handle caching — that is `background.js`'s responsibility. `background.js` hashes content, checks the cache, and only calls `analyze()` on a cache miss.

- [ ] **Step 4: Run tests to verify they pass**

```bash
node --test tests/engine/analyzer.test.js
```

- [ ] **Step 5: Run all engine tests together**

```bash
node --test tests/engine/*.test.js
```

Expected: All PASS.

- [ ] **Step 6: Commit**

```bash
git add engine/analyzer.js tests/engine/analyzer.test.js
git commit -m "feat: add analyzer orchestrator with output validation and caching"
```

---

## Chunk 2: UI Components

Web Components with Shadow DOM. Run in content script context (Gmail page). Use `window.RightSpeech` namespace.

**Critical: All user-facing text must be set via `textContent`, never interpolated into HTML. Template HTML is static (no dynamic content).**

### Task 6: Shared Design Tokens (ui/styles.js)

**Files:**
- Create: `ui/styles.js`

- [ ] **Step 1: Create design tokens**

Create `ui/styles.js` defining `window.RightSpeech.tokens` object with:
- Colors: `colorPrimary: '#6b5744'`, `colorAccent: '#c5a55a'`, `colorBg: '#faf8f5'`, `colorText: '#3d3229'`, `colorTextLight: '#7a6b5d'`, `colorBorder: '#e8e0d6'`
- Typography: serif reflection font, system UI font, 15px reflection size, 1.7 line height
- Spacing: 12px radius, 24px padding, panel shadow, 380px max width
- Timing: 4s breathe cycle, 400ms/300ms transitions, 10px/12px presence sizes

Also define `window.RightSpeech.buildTokenCSS()` that returns a CSS custom properties string for use inside Shadow DOM.

- [ ] **Step 2: Commit**

```bash
git add ui/styles.js
git commit -m "feat: add shared design tokens for UI components"
```

---

### Task 7: Presence Indicator (ui/presence-indicator.js)

**Files:**
- Create: `ui/presence-indicator.js`
- Create: `tests/ui-test.html` (manual test page)

- [ ] **Step 1: Implement presence indicator Web Component**

Create `ui/presence-indicator.js` defining `<right-speech-presence>`:
- Shadow DOM with encapsulated styles
- Observed attribute: `state` (resting, listening, reflecting, spoken)
- **Resting:** small dot, opacity 0.3, earthy brown
- **Listening:** breathing animation at 4s cycle (`@keyframes breathe` with scale 1-1.25, opacity 0.4-0.7)
- **Reflecting:** faster breathing at 2.5s cycle
- **Spoken:** larger dot (12px), golden color, opacity 0.85
- ARIA: `role="button"`, `aria-label="Right Speech reflection"`, `tabindex="0"`
- Events: dispatches `presence-click` on click or Enter/Space
- Construct Shadow DOM using `document.createElement` and `textContent`/`style.textContent` (not innerHTML with user content)

Register as `customElements.define('right-speech-presence', ...)` and expose on `window.RightSpeech.PresenceIndicator`.

- [ ] **Step 2: Create manual test page (presence indicator only)**

Create `tests/ui-test.html` that loads `ui/styles.js` and `ui/presence-indicator.js` (NOT reflection-panel.js — it doesn't exist yet). Show all four presence indicator states side by side with labels.

- [ ] **Step 3: Open test page in browser, verify all four states**

```bash
open tests/ui-test.html
```

Verify resting (subtle/still), listening (4s breathing), reflecting (2.5s breathing), spoken (golden/larger).

- [ ] **Step 4: Commit**

```bash
git add ui/presence-indicator.js tests/ui-test.html
git commit -m "feat: add presence indicator Web Component with breathing states"
```

---

### Task 8: Reflection Panel (ui/reflection-panel.js)

**Files:**
- Create: `ui/reflection-panel.js`
- Modify: `tests/ui-test.html`

- [ ] **Step 1: Implement reflection panel Web Component**

Create `ui/reflection-panel.js` defining `<right-speech-reflection>`:
- Shadow DOM with encapsulated styles
- Floating card: warm off-white bg, soft shadow, rounded corners, 380px max width
- Positioned absolute (top-right of compose container)
- `open` attribute controls visibility with fadeIn animation (400ms)
- Close button (x), Escape key, click-outside all dismiss
- **Paced rendering:** `appendText(text)` adds to a buffer. A render interval (~30 chars/sec = ~33ms per char) gradually reveals text via `textContent`. `streamEnd()` lets the render loop finish naturally.
- Blinking cursor (CSS pseudo-element) while content is empty
- `showOnboarding(text)` shows italic onboarding message above reflection content
- `clear()` resets everything
- `show()`/`hide()` control visibility
- Dispatches `panel-closed` event on hide
- All text set via `textContent` only (no innerHTML for user content)

Serif font (Georgia), 15px, line-height 1.7 for reflections.

Register as `customElements.define('right-speech-reflection', ...)` and expose on `window.RightSpeech.ReflectionPanel`.

- [ ] **Step 2: Update tests/ui-test.html to include reflection panel**

Add `<script src="../ui/reflection-panel.js">` to the test page. Add a reflection panel demo area with a "Stream Test Reflection" button that simulates streaming text word by word, and a "Clear" button.

- [ ] **Step 3: Test manually with tests/ui-test.html**

Click "Stream Test Reflection". Verify:
- Panel fades in
- Text renders at readable pace, not all at once
- Close button, Escape, click-outside all work
- Serif font, warm colors, contemplative feel

- [ ] **Step 4: Commit**

```bash
git add ui/reflection-panel.js tests/ui-test.html
git commit -m "feat: add reflection panel Web Component with paced streaming"
```

---

## Chunk 3: Service Worker and Gmail Adapter

Wiring the engine to the UI.

### Task 9a: Service Worker — Settings and Message Handlers (background.js)

**Files:**
- Modify: `background.js`

- [ ] **Step 1: Implement settings and one-shot message handlers**

Replace stub `background.js` with:

**Imports:** `listModels` from engine/ollama-client.js

**Settings management:**
- `DEFAULT_SETTINGS`: endpoint `http://localhost:11434`, model `llama3.2`, practiceActive true, autoReveal false, onboardingShown false
- `getSettings()`: reads from `chrome.storage.local`, merges with defaults

**Message handlers (`chrome.runtime.onMessage`):**
- `GET_SETTINGS`: returns settings via async sendResponse
- `TEST_CONNECTION`: calls `listModels()`, returns ok/error with descriptive messages per spec (see Settings section)
- `LIST_MODELS`: returns model list from Ollama
- **Unknown message types are dropped silently** (no response, no error). This is a security requirement per spec.

**First-install handler:**
- `chrome.runtime.onInstalled` listener: on `reason === 'install'`, set a flag in storage so the popup shows the setup guide on first open.

- [ ] **Step 2: Verify extension loads with no errors**

Reload extension. Check service worker console — should show no errors. Test by opening the popup (it won't have UI yet, but the message handlers should respond).

- [ ] **Step 3: Commit**

```bash
git add background.js
git commit -m "feat: add service worker settings and message handlers"
```

---

### Task 9b: Service Worker — Streaming Analysis Relay (background.js)

**Files:**
- Modify: `background.js`

- [ ] **Step 1: Add streaming port handler**

Add to `background.js`:

**Imports:** Add `analyze`, `hashContentBrowser`, `validateOutput` from engine/analyzer.js

**Content hash cache:**
- `lastHash` and `lastReflection` variables in service worker memory. `background.js` owns the cache. Lost on service worker termination (acceptable — causes one redundant re-analysis).

**Streaming handler (`chrome.runtime.onConnect`):**
- **Port name validation:** Only accept ports named `right-speech-stream`. Reject all others silently.
- On `ANALYZE` message:
  1. Check practiceActive setting — if off, send `STREAM_END` immediately
  2. Hash body text via `hashContentBrowser()` — if matches `lastHash`, replay `lastReflection` as a single `STREAM_CHUNK` + `STREAM_END` (cached)
  3. On cache miss: call `analyze()` async generator, relay each yielded chunk as `STREAM_CHUNK`
  4. On stream completion: validate accumulated text, cache if valid (update `lastHash`/`lastReflection`), send `STREAM_END`
  5. On error: send `STREAM_ERROR` with message
- **Unknown message types on the port are dropped silently.**

- [ ] **Step 2: Verify extension loads with no errors**

Reload extension. Check service worker console.

- [ ] **Step 3: Commit**

```bash
git add background.js
git commit -m "feat: add streaming analysis relay with content-hash caching"
```

---

### Task 10: Gmail Compose Detector (adapters/gmail/detector.js)

**Files:**
- Create: `adapters/gmail/detector.js`

- [ ] **Step 1: Implement compose detector**

Create `adapters/gmail/detector.js` exposing `window.RightSpeech.detector`:

**Selector arrays** (ARIA-first, class fallback):
- `COMPOSE_BODY_SELECTORS`: `div[role="textbox"][aria-label*="Body"]`, `div[g_editable="true"]`, etc.
- `COMPOSE_CONTAINER_SELECTORS`: `div[role="dialog"]`, `div.AD`, `form`
- `SUBJECT_SELECTORS`: `input[name="subjectbox"]`, ARIA fallbacks
- `RECIPIENT_SELECTORS`: `input[name="to"]`, ARIA fallbacks

**Functions:**
- `queryFirst(root, selectors)`: tries selectors in order, returns first match
- `findComposeContainer(bodyEl)`: walks up DOM to find container
- `extractBodyText(bodyEl)`: clones body, removes `.gmail_quote`/blockquote/`.gmail_signature`, extracts `textContent`, strips zero-width chars, normalizes whitespace
- `extractEmail(container)`: returns `{ body, subject, to }` or null
- `observeCompose({ onComposeDetected, onComposeInput })`: MutationObserver on document.body, scans for compose windows via body selectors, tracks seen containers in WeakSet, adds input listeners

- [ ] **Step 2: Commit**

```bash
git add adapters/gmail/detector.js
git commit -m "feat: add Gmail compose detector with ARIA-based selectors"
```

---

### Task 11: Gmail UI Injector (adapters/gmail/injector.js)

**Files:**
- Create: `adapters/gmail/injector.js`

- [ ] **Step 1: Implement UI injector**

Create `adapters/gmail/injector.js` exposing `window.RightSpeech.injector`:

- `SEND_BUTTON_SELECTORS`: data-tooltip Send/Enviar/Envoyer, Gmail class fallback
- `findToolbarArea(container)`: finds send button, returns its parent row
- `mount(container)`: creates `<right-speech-presence>` (appended to toolbar), creates `<right-speech-reflection>` (appended to container). Ensures the compose container has `position: relative` (adds inline style if needed) so the reflection panel's `position: absolute` anchors correctly. Returns `{ presence, reflection }` or null. Skips if already mounted.
- `unmount(container)`: removes both components

- [ ] **Step 2: Commit**

```bash
git add adapters/gmail/injector.js
git commit -m "feat: add Gmail UI injector for mounting Web Components"
```

---

### Task 12: Gmail Adapter Entry Point (adapters/gmail/index.js)

**Files:**
- Create: `adapters/gmail/index.js`

- [ ] **Step 1: Implement adapter wiring**

Create `adapters/gmail/index.js` as an IIFE:

**State:** WeakMap keyed on compose container, storing debounceTimer, currentPort, presence, reflection, lastHash

**Settings:** Load via `chrome.runtime.sendMessage({ type: 'GET_SETTINGS' })`. Listen for `chrome.storage.onChanged`. When practiceActive is false, hide all presence indicators.

**`requestAnalysis(container)`:**
1. Check practiceActive, extract email via detector
2. Skip if body < 12 chars
3. Set presence to "reflecting"
4. Disconnect any existing port
5. Open `chrome.runtime.connect({ name: 'right-speech-stream' })`
6. Send `{ type: 'ANALYZE', body, subject, to }`
7. On `STREAM_CHUNK`: show onboarding if first time (update storage), appendText to reflection panel, auto-reveal if setting is on, set presence to "spoken"
8. On `STREAM_END`: call `reflection.streamEnd()`
9. On `STREAM_ERROR`: set presence to resting (silent failure)
10. On port disconnect: reset presence if still reflecting

**`onComposeDetected(container, bodyEl)`:**
- Return if not practiceActive
- Call `injector.mount(container)`
- Store presence/reflection refs in state
- Add presence-click listener to toggle reflection panel

**`onComposeInput(container)`:**
- Return if not practiceActive
- Set presence to "listening"
- Clear and restart 1500ms debounce timer, then call `requestAnalysis`

**Start:** Call `detector.observeCompose({ onComposeDetected, onComposeInput })`

- [ ] **Step 2: Load extension in Chrome and test with Gmail**

1. Reload extension
2. Open Gmail, compose new email
3. Verify presence indicator appears near send button
4. Type 12+ characters, wait 1.5s
5. If Ollama running: verify streaming reflection
6. If not: verify silent failure (resting state)

- [ ] **Step 3: Commit**

```bash
git add adapters/gmail/index.js
git commit -m "feat: wire Gmail adapter with debounced analysis and streaming UI"
```

---

## Chunk 4: Settings and Polish

### Task 13: Settings Popup

**Files:**
- Create: `settings/popup.html`
- Create: `settings/popup.js`
- Create: `settings/popup.css`

- [ ] **Step 1: Create popup HTML**

Layout per spec "Settings" section:
- Ollama Connection fieldset: endpoint text input, model dropdown (select), Test Connection button, status message div
- Setup guide section (hidden by default): welcome text, 4 setup steps (install Ollama, pull model, start with CORS, test connection)
- Practice fieldset: "Practice active" checkbox, "Auto-reveal reflections" checkbox
- About section: privacy statement

No inline scripts. All logic in popup.js loaded via `<script src>`.

- [ ] **Step 2: Create popup CSS**

Warm earth tone styling matching the extension's visual language:
- 320px width, warm off-white background
- Georgia serif for heading, system sans-serif for labels
- Earthy brown and gold accents
- Status messages: green-tinted for ok, warm-tinted for error
- `.disabled` class for grayed-out auto-reveal when practice is off
- Setup guide with code blocks and ordered steps

- [ ] **Step 3: Create popup JS**

Logic:
- Load settings from service worker via `GET_SETTINGS` message on popup open
- Auto-save on every change via `chrome.storage.local.set()` directly (popup pages have direct access to the storage API — no message to the service worker needed for saving)
- `loadModels()`: sends `LIST_MODELS` message to service worker, populates dropdown. Shows setup guide if no models found.
- Test Connection: sends `TEST_CONNECTION`, shows descriptive ok/error per spec
- Auto-reveal checkbox disabled when practice is off
- Model dropdown auto-selects current saved model

- [ ] **Step 4: Test the settings popup**

Reload extension, click icon. Verify endpoint, model dropdown, test connection, toggle behaviors.

- [ ] **Step 5: Commit**

```bash
git add settings/popup.html settings/popup.js settings/popup.css
git commit -m "feat: add settings popup with onboarding and model auto-detection"
```

---

### Task 14: End-to-End Integration Test

Manual verification of the complete flow.

- [ ] **Step 1: Ensure Ollama is running with CORS**

```bash
OLLAMA_ORIGINS="chrome-extension://*" ollama serve
```

Verify model installed: `ollama list`. If not: `ollama pull llama3.2`

- [ ] **Step 2: Load extension and open Gmail compose**

Verify presence indicator appears near send button in resting state.

- [ ] **Step 3: Test harsh email**

Type: "Hey, I need you to fix this ASAP. This is the third time I've asked and I'm getting really frustrated with your lack of attention."

Verify: presence shifts to reflecting, then spoken. Click to see reflection. Should be compassionate, noting frustration. Text streams at readable pace in serif font.

- [ ] **Step 4: Test kind email**

Type: "Hi Sarah, thank you for your thoughtful presentation today. Your insights were really helpful."

Verify: reflection offers brief practice encouragement.

- [ ] **Step 5: Test error handling**

Stop Ollama. Type in compose. Verify: presence stays resting, no errors. Open popup: shows connection error. Restart Ollama: next analysis works.

- [ ] **Step 6: Verify onboarding**

First successful analysis should prepend onboarding message. Subsequent analyses should not.

- [ ] **Step 7: Verify settings**

Uncheck "Practice active": presence vanishes. Re-check: returns. Toggle "Auto-reveal": next analysis auto-opens panel.

- [ ] **Step 8: Archive old v1 files**

```bash
mkdir -p _old-versions/v1.0
for f in content.js content.css popup.html popup.js popup.css prompt.js; do
  [ -f "$f" ] && mv "$f" _old-versions/v1.0/
done
```

- [ ] **Step 9: Final commit**

```bash
git add -A
git commit -m "feat: complete Right Speech v2 with full E2E integration

Clean rewrite with modular architecture:
- Platform-agnostic engine with streaming Ollama analysis
- Web Components (Shadow DOM) for Gmail integration
- Bodhisattva voice with natural prose reflections
- Local-only, no scores, never blocks send
- Onboarding flow and settings with model auto-detection"
```

---

## File Summary

| File | Responsibility |
|------|---------------|
| `manifest.json` | Extension config: permissions, content scripts, CSP |
| `background.js` | Service worker: relays streaming analysis, caches hashes |
| `engine/sanitizer.js` | Input cleaning, prompt injection defense |
| `engine/prompt.js` | Bodhisattva voice system prompt |
| `engine/ollama-client.js` | Ollama streaming HTTP client, localhost enforcement |
| `engine/analyzer.js` | Orchestrator: sanitize, prompt, stream, validate |
| `ui/styles.js` | Shared design tokens (colors, typography, spacing) |
| `ui/presence-indicator.js` | Breathing circle Web Component |
| `ui/reflection-panel.js` | Streaming reflection panel Web Component |
| `adapters/gmail/detector.js` | Gmail compose detection and text extraction |
| `adapters/gmail/injector.js` | Mount UI components into Gmail DOM |
| `adapters/gmail/index.js` | Adapter entry: wires detection to engine to UI |
| `settings/popup.html` | Settings page markup |
| `settings/popup.js` | Settings logic, model dropdown, test connection |
| `settings/popup.css` | Settings styles |
| `tests/engine/*.test.js` | Engine unit tests (Node.js test runner) |
| `tests/ui-test.html` | Manual UI component test page |
