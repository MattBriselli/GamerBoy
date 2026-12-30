# GamerBoy Studio — Game Dev Playbook

Codified studio standards extracted from shipping **GB Solitaire** (`v1.0` → `v1.1.0`). Every new GamerBoy game (`apps/<game>`) MUST adopt these standards from Day 1 so every title ships fast, passes App Store Review cleanly on the first try, and shares a cohesive studio experience.

---

## 1. Monorepo Architecture — What You Get for Free

Always reuse the shared packages and Cloudflare services instead of rebuilding them per game:

| Capability | Shared Location | What It Provides |
| :--- | :--- | :--- |
| **Sound Engine** | `@gamerboy/core` (`createSoundEngine`) | Silent-switch safe (`playsInSilentMode: false`), never interrupts Spotify/Podcasts/PiP (`interruptionMode: 'mixWithOthers'`), OTA-safe lazy `expo-audio` import, AVPlayer short-clip zero-tolerance `seekTo(0, 0, 0)`, per-sound throttle & race guards. |
| **Store Reviews** | `@gamerboy/core` (`ReviewPromptModal`, `maybeRequestStoreReview`, `triggerImmediateStoreReview`) | Two-stage pre-prompt after early milestone (e.g. 3rd win) routing happy players to direct App Store write-review URL (HIG compliant) and unhappy players to `FeedbackModal`; silent `SKStoreReviewController` nudges at later milestones (10th, 25th). |
| **Daily Reminders** | `@gamerboy/core` (`syncDailyReminder`, `configureDailyReminderHandler`, `hasDailyReminderPermission`) | Opt-in local 7:00 PM Daily Challenge notification via `expo-notifications` (`enableRemoteNotifications: false` — no push entitlement bloat). |
| **Feedback → GitHub Issues** | `@gamerboy/core` (`FeedbackModal`, `submitFeedback`, `flushPendingFeedback`) + `services/feedback-worker` | In-app modal posting to `https://gamerboy-feedback.mattbriselli.workers.dev/feedback` → labeled GitHub Issues on `MattBriselli/GamerBoy`. Offline queued, rate-limited, PII-scrubbed (never send OS version or device fingerprints). Never use `mailto:` or shake-to-feedback. |
| **Identity & Leaderboards** | `@gamerboy/core` (`loadOrCreatePlayerIdentity`, `rerollPlayerHandle`, `submitLeaderboardScore`, `fetchLeaderboard`, `loadCachedLeaderboard`) + `services/leaderboard-worker` | Generated studio handles (`Adjective + Noun + ##`, 1-tap Reroll) + anonymous UUID. Zero login wall, zero Sign in with Apple / account deletion overhead, zero free-text UGC moderation. Daily & Weekly Top-50 boards, Champion badges, offline queue with `submissionId` idempotency, stale-while-revalidate cache. |
| **Telemetry & God Mode** | `@gamerboy/core` (`sendGamerBoyActiveUserPings`, `sendGamerBoyTelemetry`, `trackFeatureEvent`, `setOwnerDevice`, `isOwnerDevice`) + `services/feedback-worker` | Zero-ID `dau_ping` / `wau_ping` / `mau_ping`, daily/hourly feature rollups, offline queue, hidden `<scheme>://owner` exclusion (no visible UI toggle), and `?ignore_analytics=1` web flag. |
| **Monetization & Cross-Promo** | `@gamerboy/monetization` (`AdBanner`, `initializeAds`, `CrossPromoShelf`) | Gameplay-only muted banners, ATT + UMP consent, `null` collapse on offline/no-fill, automatic reconnect retry, and cross-promotion between GamerBoy titles. |
| **Personal Records & Stats** | `@gamerboy/core` (`evaluatePersonalRecords`, `PersonalRecordPills`, `formatPersonalRecordsShareLine`, `formatDurationImprovement`, `formatShortRecordDate`) | Multi-metric all-time personal best detection (both higher-is-better like High Score/Best Streak and lower-is-better like Min Time/Min Moves), celebratory victory pills with improvement deltas, share-text callouts, and compact record dates. |
| **PRNG, Haptics & Themes** | `@gamerboy/core` (`randomSeed`, `createPrng`, `haptics`, `THEMES`, `resolveTheme`, `storage`) | Deterministic 32-bit seeded RNG for Daily Challenges & Friend's Challenges, tactile haptics, theme tokens, and safe JSON `AsyncStorage`. |
| **App Store Connect CLI** | `scripts/asc.mjs` | Zero-dependency REST API automation (`status`, `prepare`, `submit`, `cancel-review`). |

---

## 2. Day-1 New Game Scaffolding Checklist (`apps/<game>`)

Bake all of these into the **initial `v1.0.0` binary** so there are zero avoidable App Review or AdMob detours:

1. **Naming & Identifiers**
   - `expo.name` & `ios.infoPlist.CFBundleDisplayName`: **`GB <Game>`** (crisp, never truncates under iOS icons).
   - Bundle ID: `com.gamerboy.<slug>`.
   - Custom URL scheme: `gb<slug>` (handle `://owner` deep link in `App.tsx` to silently mark owner test devices).
   - Marketing URL in App Store Connect: **`https://mattbriselli.com`** (hosts verified `app-ads.txt` for `pub-9445578878788319`).
2. **`app.json` Native Plugins & InfoPlist**
   - `ios.infoPlist.ITSAppUsesNonExemptEncryption: false` (skips manual export-compliance dialog).
   - `expo-audio`: explicitly disable unneeded permissions:
     ```json
     ["expo-audio", { "microphonePermission": false, "recordAudioAndroid": false, "enableBackgroundPlayback": false, "enableBackgroundRecording": false }]
     ```
   - `expo-notifications`: `enableRemoteNotifications: false`.
   - `expo-tracking-transparency` + `react-native-google-mobile-ads`: include real iOS App ID, `delayAppMeasurementInit: true`, clear `NSUserTrackingUsageDescription`, and all **48 Google `skAdNetworkItems`** (copy directly from `apps/solitaire/app.json`).
   - `runtimeVersion: { "policy": "appVersion" }` + `expo-updates` configured from Day 1 for instant OTA JS/UI patches.
3. **Platform Scope**
   - **iOS-first** (Android parked unless forming an LLC/Org Google Play account exempt from the 12-tester / 14-day personal gate).
   - Keep `packages/core`, `packages/monetization`, and game UI cross-platform clean (`Platform.OS === 'web'` safe) so web previews work effortlessly.
4. **Testing & Build Scripts (`package.json`)**
   - Include `npm run typecheck`, `npm run lint`, and a fast zero-dependency Node engine test suite (`npm run test`) covering pure game rules, scoring, determinism, and edge cases.
   - `testflight` script MUST use free local Xcode builds with `--non-interactive` (`eas build --platform ios --profile production --local --non-interactive --output ./build-ios.ipa && eas submit --platform ios --profile production --non-interactive --path ./build-ios.ipa && rm -f ./build-ios.ipa`).
   - `ota` script: `eas update --channel production --environment production`.

---

## 3. Gameplay, Polish & UX Standards

Every GamerBoy title should feel effortless, respectful, and rock-solid on a real iPhone:

- **Zero-Jargon Player Copy:** Never expose developer/internal terms (`Seed`, `Winning D1`, `RNG`) in player-facing HUDs or menus. Use plain English (`New Game`, `Random Shuffle`, `Friend's Deal #` / `Friend's Challenge #`).
- **100% Offline-First:** Core gameplay, Daily Challenges (deterministic local calendar seeds), achievements, stats, and customization MUST work with zero network. Leaderboards, telemetry, feedback, and ads queue/cache/collapse gracefully and recover automatically on foreground/reconnect.
- **Anti-Friction Controls & Race Hardening:**
  - Support fast single-tap smart actions alongside drag/gestures where appropriate, with clean drag thresholds so taps never misfire.
  - Use synchronous ref guards / interaction locks around animations, timers, and win detection so rapid double-taps, undo presses, or auto-finishes never corrupt state or double-award wins.
  - Automate tedious endgames whenever a round is mathematically decided or trivially won.
- **Audio & Media Respect:**
  - Call `soundEngine.warm(soundEnabled)` on startup even when muted so the OS audio session stays ambient (`mixWithOthers`).
  - Never pause, duck, or take over Spotify, Apple Music, Podcasts, or Picture-in-Picture video.
- **Player Comfort & Accessibility:**
  - Provide **Zen Mode** (hide score/timer) + **Pause Overlay** (freezes timer and conceals the board).
  - Support **Left-Handed / Mirrored Layout** and **Color-Blind Friendly** palettes where layout or color distinguishes game state.
  - Gate destructive actions (e.g. Reset Stats) behind explicit confirmation dialogs.
  - Make Settings/Stats prominent from Home, and place **Send Feedback / Report a Bug** in both Settings and the Home footer.
- **Rich Stats & All-Time Personal Bests (Required for Every Game):**
  - Always celebrate **every** all-time personal best broken on victory/completion — not just High Score, but also **Min Time (Fastest Win)**, **Min Moves (Fewest Moves)**, and **Best Streak** (or game-specific equivalents) using `@gamerboy/core`'s `evaluatePersonalRecords` and `PersonalRecordPills`.
  - Highlight each broken stat directly on the victory card with an accent badge and improvement delta (e.g., `14s faster`, `6 fewer`, `+45 pts`), show the existing `Best <value>` baseline under non-record metrics, and include new personal bests in share text.
  - Give Stats screens dedicated **All-Time Records** cards (nothing buried as tiny subtext), **Lifetime Stats**, **Win Averages** (tracked with a separate sample counter so upgrading players never get skewed historical averages), and a **Recent Wins** log — plus a compact glanceable All-Time Bests strip on Home once the player has at least 1 win.
- **Customization & Retention Polish:**
  - Include visual themes/styles with a live preview; on horizontal style rails, always include explicit swipe cues (`Swipe · N styles`, trailing card peek, right-edge fade + scroll chevron).
  - Include local Achievements/Badges with non-intrusive unlock pills, a toggleable celebratory win animation, and a 1-tap shareable challenge/result card.
  - Use schema-versioned `AsyncStorage` persistence with safe defaults & migrations.

---

## 4. Monetization, Privacy & App Store Compliance

- **Banner-Only, Gameplay-Only Ads:** Never show banners on Home, Loading, Daily Selector, Settings/Stats, or Modals. Keep interstitials/rewarded disabled unless Matt explicitly opts in.
- **Store Copy Alignment:** Never promise *"zero ads"* in App Store descriptions if banners are planned or present — write *"non-intrusive, muted banners — zero pop-ups or interruptions"*.
- **App Store Privacy Declarations (Day 1):**
  - `Device ID` → Third-Party Advertising (Tracking, when ATT is included).
  - `User ID` (anonymous leaderboard UUID) & `Gameplay Content` → App Functionality, Not Linked to User.
- **Privacy & Analytics Hygiene:**
  - Never collect emails/PII unless optionally typed into `FeedbackModal`.
  - Exclude `__DEV__`, `NODE_ENV=test`, `navigator.webdriver`, bots, non-production hosts, and Owner Devices from leaderboards and telemetry by default.
  - Web landing & privacy pages live under `docs/` and share studio GA4 property **`G-Y4EW7FHCSJ`**.

---

## 5. Shipping & Automation Workflow

1. **JS/UI changes:** `npm run lint && npm run typecheck && npm run test` → `git commit && git push` → `npm --workspace=@gamerboy/<game> run ota -- --non-interactive --message "..."`.
2. **Native / `app.json` changes:** Bump `version`, run free local Xcode TestFlight build (`npm --workspace=@gamerboy/<game> run testflight`), then prepare and submit to App Store Review via `node scripts/asc.mjs` (never ask Matt to click through App Store Connect manually when the API supports it).
3. **Cloudflare Workers:** Deploy with `npx wrangler deploy --keep-vars` after running Worker unit tests (`node --test`).
4. **Portfolio Sync:** After major launches/approvals, update `mattbriselli.com` (`index.html`, `neomatt.html`, `llms.txt`, `resume.json`) and activate `CrossPromoShelf` across GamerBoy titles.
