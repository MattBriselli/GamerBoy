This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

- **Default to local iOS builds (`--local`) to preserve EAS Free-tier cloud quota:** Matt's default iOS ship/preview workflow is `npm run testflight` (which builds locally with Xcode via `eas build --platform ios --profile production --local --output ./build-ios.ipa`, submits to TestFlight via `eas submit --path`, and cleans up the `.ipa`). Use `npm run testflight:cloud` only when away from Xcode.
- **Prefer OTA for JS/UI changes:** run `npm run ota` (`eas update`) from any OS (including Linux Codespaces) whenever native packages and `app.json` haven't changed. `eas.json` has `autoIncrement: true` on `production` so build numbers increment automatically on native builds.
- **Native builds from Linux/Codespaces:** trigger `gh workflow run ios-testflight.yml` (runs on GitHub's `xcode-27` Apple Silicon runner, 0 EAS cloud credits; requires `EXPO_TOKEN` repo secret).
- **Keep iOS SDK current with Apple's annual April deadline (`ITMS-90725`):**
  - **Never use `runs-on: macos-latest`** in `.github/workflows/ios-testflight.yml` — GitHub's `macos-latest` lags 1 major Xcode version behind. Pin GitHub's standard Xcode-versioned Apple Silicon runner (currently `runs-on: xcode-27` with `MIN_IOS_SDK_MAJOR: "27"`; bump each fall/winter once the next Xcode GA runner ships, never paid `-xlarge` labels) and keep the `Select & verify Xcode / iOS SDK` guard step active.
  - Ensure local Xcode (`xcode-select -p`) also meets the upcoming April iOS SDK minimum before running `npm run testflight`.
Docs: https://docs.expo.dev/eas/index.md

## Studio Playbook & Rules

Read **[STUDIO_PLAYBOOK.md](./STUDIO_PLAYBOOK.md)** before scaffolding any new game (`apps/<game>`) or modifying shared studio infrastructure. Key non-negotiables:

- **Home-screen display name convention:** use `GB <Game>` for `expo.name` and `ios.infoPlist.CFBundleDisplayName` (e.g. `GB Solitaire`, `GB <Original>`) so names stay crisp and never truncate under phone icons.
- **Reuse `@gamerboy/core` & `@gamerboy/monetization` from Day 1:** never re-implement sound engines (`createSoundEngine`), two-stage rating prompts (`ReviewPromptModal`, `maybeRequestStoreReview`, `triggerImmediateStoreReview`), personal records (`evaluatePersonalRecords`, `PersonalRecordPills`), daily reminders (`syncDailyReminder`), feedback (`FeedbackModal`), telemetry/DAU pings, leaderboards, or AdMob banners per game.
- **All-Time Personal Bests & Rich Stats (all games):** always call out every all-time personal best on win/completion across all key metrics (High Score, Min Time, Min Moves, Best Streak) with improvement deltas and `Best X` baselines, and expose dedicated All-Time Records, Lifetime Stats, Win Averages, and Recent Wins in Stats + a compact Home strip.
- **In-app feedback convention:** always include a visible **Send Feedback / Report a Bug** entry in Settings/Stats and a subtle Home footer link using `@gamerboy/core`'s `FeedbackModal` (submitting via HTTP POST to `https://gamerboy-feedback.mattbriselli.workers.dev/feedback` → labeled GitHub Issues on `MattBriselli/GamerBoy`, PII-scrubbed, offline queued) — never use `mailto:` or shake-to-feedback.
- **AdMob placement & audio convention (all games):** only show banner ads during active gameplay (never on Home, Loading, Daily selector, or Settings/Stats screens), keep ad audio muted (`setAppMuted(true)`, `setAppVolume(0)`, `setAudioSessionIsApplicationManaged(true)`), and configure `expo-audio` with `playsInSilentMode: false`, `interruptionMode: 'mixWithOthers'`, and all mic/background-audio permissions disabled so games & ads never interrupt Spotify, podcasts, or Picture-in-Picture video.
- **Player identity / leaderboard convention (all games):** use generated studio handles (`Adjective + Noun + ##`, e.g. `VelvetAce42`) with a 1-tap Reroll button stored locally alongside an anonymous player UUID — zero login wall, zero Sign in with Apple / account deletion overhead, and zero free-text UGC moderation risk. Always include `submissionId` idempotency (handled automatically by `submitLeaderboardScore`).
- **Offline-first & zero-jargon UX:** core gameplay, daily challenges, stats, and customization must work 100% offline with graceful queueing/caching/collapse for network features. Never expose internal dev terms (`Seed`, `Winning D1`) in player-facing UI — use plain English (`New Game`, `Random Shuffle`, `Friend's Deal #`).
- **Day-1 App Store & AdMob compliance:** include real iOS AdMob App ID, all 48 Google `skAdNetworkItems`, `delayAppMeasurementInit: true`, `ITSAppUsesNonExemptEncryption: false`, custom URL scheme (`gb<slug>://` with hidden `://owner` exclusion — no visible UI toggle), and Marketing URL `https://mattbriselli.com` (`app-ads.txt` already verified). Never write *"zero ads"* in store copy if banners are planned. Automate App Store Connect releases with `node scripts/asc.mjs`.
- **iOS-first focus:** Android / Google Play is parked unless an LLC/Organization Play account is formed.
- **Unified feature, install & error telemetry:** Route new feature actions, personal-best milestones, deadlock events, and JS/ad errors through `@gamerboy/core`'s `recordFeatureEvent` (`feature_events_daily` on `gamerboy-feedback`) so God Mode tracks adoption and errors automatically. Tag `app_open` / `first_open` with `channel` + `version` and guard against OTA or version updates firing false "new install" alerts so beta/dev testing stays excluded from production download alerts.
- **Clean release & TestFlight notes (submitted changes only):** TestFlight "What to Test" and App Store "What's New" notes must list only actual user-facing changes submitted in that build—never TODO/roadmap items, unshipped feature flags, raw commit messages, or file/code identifiers.
- **Cloudflare D1 Free-tier hygiene:** Back every frequent `WHERE`/`ORDER BY` query on `gamerboy-feedback` D1 with a covering/order index, cache read-heavy aggregates with bounded TTLs, and put explicit `AbortController` timeouts on external fetches to stay safely inside the 5M D1 rows-read/day Free tier.
- **Solitaire gameplay invariants (`apps/solitaire`):** Stop the game clock immediately when auto-win triggers; always move Kings to the **leftmost** open column; wait for the player's first foundation tap before auto-chaining additional cards to foundation; surface deadlock (`No Moves`) early rather than waiting until the final move.
- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
