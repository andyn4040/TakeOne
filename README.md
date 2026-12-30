# TakeOne

Your camera. Your script. Your cadence.

A personal teleprompter camera for iPhone, built as a Progressive Web App (PWA) and installed from Safari with **Share › Add to Home Screen**. You don't need the App Store, a developer account, a backend, or any paid service.

## What it does

- **Script library** (IndexedDB, on the device): create, paste, edit, rename, delete. Line breaks and blank-line paragraphs are kept. The editor autosaves.
- **Recording screen**: full-screen camera preview with the script over it. The reading line sits just under the front camera. It has an optional 3s/5s countdown, a timer, pause/resume, front/rear switching (not mid-take) and a screen wake lock.
- **Speech following** (the core feature). The text moves only when recognized words show you've moved on. When you pause, it stays still. See *How following works* below.
- **Manual control, always available**: tap any word to jump there, ◀ ▶ moves one phrase, ⏮ ⏭ moves one paragraph, and tapping the status pill holds or resumes tracking.
- **Fixed-speed fallback**: scrolls by words per minute (80–240).
- **Teleprompter settings**: text size (14–120), width, left/right position, reading-line position (up to the very top), text-window height, color, backdrop opacity and phrase highlight. These are available mid-take from **Aa**. Named **presets** save a whole setup: tap a chip to apply it, and manage them (update, rename, delete) on the Settings screen.
- **Review and export**: plays the take back. **Save to Photos** opens the iOS share sheet; choose *Save Video*. If file sharing isn't offered, it downloads to Files instead.
- **Google Drive filing** (Settings › Google Drive): connect a Google account, pick a folder, and every take uploads to `Folder/NNN - (Series) Title/Raw Clips/NNN - Title - Take NN.mp4`. An `Exports` folder is made alongside. Numbers continue from the highest already in the folder, and an existing folder with the same title is reused. Patterns, subfolder names and digits are configurable. Uploads queue on the phone (IndexedDB) and resume after a lost connection, closing the app, or a sign-in. Needs `GOOGLE_CLIENT_ID` in `src/config.ts`.
- **Mirrored saving**: front-camera takes are recorded as the camera sees them, then flipped on the review screen so the saved file matches the preview. Flipping uses WebCodecs and [Mediabunny](https://mediabunny.dev) (MPL-2.0) on the phone, at about 11.6 Mbps (the recording is 8 Mbps), and copies the audio unchanged. There's a Mirrored switch on each take and a setting for the default. (Flipping live through a canvas while recording left some takes with frozen video and a broken length.)
- **Device check** (Settings › Run device check) is the Stage 1 proof of concept. See below.
- **Offline**: a service worker caches the app shell. The app tells you when following your voice needs a connection.

## How following works

`src/lib/tracker.ts` is a pure module covered by unit tests.

On each recognizer update, the tracker aligns the last 8 recognized words against a window of the script around the current position. The alignment is local and tolerates skipped, extra and misheard words, plurals and near-misses. Numbers are normalized the same way on both sides, so `$250,000`, `250000` and "two hundred fifty thousand" all match.

How far the tracker may move depends on how strong the evidence is:

| Move | Evidence needed |
|---|---|
| 1–3 words forward | about one solid recent word (common words count less) |
| up to ~12 words forward | two or more solid words |
| a sentence or more forward | three or more, at most 45 words ahead |
| backward (you re-read a line) | the strongest match |
| after ~12 words with no match ("Searching…") | wider search, stricter evidence |

The tracker is stateless about the transcript: an unchanged transcript always gives the same answer. That means:

- **Pauses can't scroll it.** No new words means no movement.
- **Revised interim text can't drift it.** The recognizer often rewrites or repeats its interim results; the answer depends only on the words, not on how many updates arrived.
- **Manual moves win.** Words heard before you tap or nudge are discarded, so they can't pull the position back.

`npm test` runs 22 tests. They include randomized reads with 15% misrecognized or dropped words plus improvised words, and they check that the tracker never runs more than 2 words ahead of the speaker and still reaches the end.

## Verified vs. not yet verified

**Verified on Windows** (desktop Chrome, with a fake camera and mic driven by Playwright):

- The production build and typecheck are clean.
- The whole flow works: create a script, open the recording screen, nudge, countdown, record, stop, review (an MP4 file), back to the list, device check.
- There were no runtime errors.

**Not verified: everything on the iPhone 18 Pro.** These are the real risks, roughly in order of how likely they are to bite:

1. **Speech recognition running at the same time as recording.**
   - Safari's `webkitSpeechRecognition` opens its own microphone session.
   - On some iOS versions this has muted or interrupted the `getUserMedia` mic track, which leaves the video with no audio.
   - The device check measures this directly: it counts mute events and dead-silent frames on the recorded track, and you play the take back.
2. **Speech recognition in the installed Home Screen app.** It has been missing or broken in standalone mode on some iOS versions even when it works in a Safari tab. Run the check both ways.
3. **Long sessions.** iOS ends recognition sessions on silence or after a while. TakeOne restarts them and keeps the words already heard, but the gap at each restart (a fraction of a second) is unmeasured. Use the 10-minute check.
4. **Privacy.** Safari's recognizer is Apple's dictation service. Audio may be processed on Apple's servers, and it may need a connection. The Settings screen discloses this.
5. **Saving to Photos.** The expected path is MP4 via `navigator.share` › *Save Video*. This is unconfirmed until it's done on the phone.
6. **Video orientation and resolution.** The app asks for 1920×1080. iOS decides what portrait recording actually produces.

**If speech recognition fails on the iPhone**, the fallback that keeps the product goal is on-device recognition in the browser: Vosk compiled to WebAssembly, with a free ~40 MB English model that runs locally. It's heavier, and phone performance would need testing.

- The tracker is already independent of the recognizer, so only `src/lib/speech.ts` would change.
- Fixed speed is a fallback, not a replacement.
- No paid cloud speech-to-text will be added without explicit approval.

## Testing on the iPhone (Stage 1)

Camera and mic need HTTPS. Free options:

- **Static hosting** (recommended): `npm run build`, then publish `dist/` to GitHub Pages, Cloudflare Pages or Netlify. Every URL is relative, so a sub-path such as `/TakeOne/` works. Nothing private is in the app: your scripts live only on the phone.
- **A temporary tunnel from this PC**: `npm run build && npm run preview`, then `cloudflared tunnel --url http://localhost:4173` (a free quick tunnel with no account). Open the printed `https://…trycloudflare.com` URL on the phone.

On the phone:

1. Open the URL in Safari and go to Settings › **Run device check**. Run the 20s test and read the sample aloud with a pause or two.
2. Play the take back: is your voice there the whole time? Tap **Test "Save to Photos"**, then **Copy full report**.
3. Share › **Add to Home Screen**. Open TakeOne from the icon and run the check again, including the 2-minute test.
4. Create a script and record a real take.

## Development

```
npm install
npm run dev       # http://localhost:5173 (camera works on localhost)
npm test          # tracker and normalization tests
npm run build     # outputs dist/
npm run icons     # re-renders the PNG icons (Windows PowerShell)
```

The stack is React 19, TypeScript and Vite. There are no runtime dependencies besides React, and there is no backend, analytics or accounts.

```
src/lib/normalize.ts    word and number normalization (shared by script and speech)
src/lib/scriptModel.ts  script into lines, words, phrases, paragraphs and match tokens
src/lib/tracker.ts      speech-following engine
src/lib/speech.ts       Web Speech API wrapper (auto-restart)
src/lib/media.ts        camera, MediaRecorder, share/download, wake lock
src/lib/storage.ts      IndexedDB scripts and localStorage settings
src/screens/            Home, Editor, Recorder, Review, Settings, DeviceCheck
public/sw.js            app-shell cache
```
