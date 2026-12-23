# SpeakFlow — English Speaking Practice Studio

A calm, fast, client-side web app for practicing spoken English: shadowing phrases with live pronunciation feedback, multi-turn conversation roleplays, natural phrasing comparisons, and daily streak tracking.

Built with zero build steps (HTML, CSS, and ES modules) so it deploys instantaneously on **Cloudflare Pages**.

## Features

- **Speaking Studio:** Listen to model pronunciation at `0.75×`, `1.0×`, or `1.15×` speed using Microsoft Edge online neural voices (US, UK, Indian, or Australian English). Speak into your mic for live transcription, word-by-word accuracy feedback, speaking pace (WPM), and IPA stress guides. Includes a typed-response fallback if speech recognition isn't available in your browser.
- **Roleplay Scenarios:** Multi-turn conversations across job interviews, workplace updates, ordering at a café, and hotel check-ins—with toggleable response hints and keyword coverage scoring. On phones the roleplay screen fits the viewport, with only the conversation feed scrolling.
- **Natural Phrasing Library:** Searchable collection of everyday & workplace upgrades ("Instead of saying… try…") with instant audio playback.
- **Local Progress Tracking:** Daily speaking goal, streak, scenario mastery, and recent session history saved privately in `localStorage` (with JSON export and reset).

## Hosting on Cloudflare Pages (from GitHub)

1. Push this repository to GitHub.
2. Open the **Cloudflare Dashboard** → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
3. Select this repository.
4. Use these build settings:
   - **Framework preset:** `None`
   - **Build command:** *(leave empty)*
   - **Build output directory:** `/`
5. Click **Save and Deploy**. Every future push to `main` deploys automatically.

## Deploying via Wrangler CLI (optional)

```bash
npx wrangler pages deploy . --project-name speakflow
```

## Browser Support

- Audio playback uses Microsoft Edge's online neural TTS through the `/api/tts` Cloudflare Pages Function (requires internet). If the endpoint is unreachable, the app automatically falls back to the browser's Web Speech API (`speechSynthesis`).
- Microphone transcription uses `SpeechRecognition` / `webkitSpeechRecognition`, supported best in Chrome, Edge, and Safari on HTTPS (Cloudflare Pages provides HTTPS automatically). Other browsers can use the built-in typed practice mode.
