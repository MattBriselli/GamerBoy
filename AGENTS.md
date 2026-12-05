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

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

- **Matt's default iOS ship/preview workflow is TestFlight:** after shipping meaningful changes to an app, build and auto-submit to TestFlight via `npm run testflight` (`npx eas-cli@latest build --platform ios --profile production --auto-submit --non-interactive` when `EXPO_TOKEN` is configured, or provide the one-line command if auth is local). `eas.json` has `autoIncrement: true` on `production` so build numbers increment automatically.

## Rules

- **Home-screen display name convention:** use `GB <Game>` for `expo.name` and `ios.infoPlist.CFBundleDisplayName` (e.g. `GB Solitaire`, `GB FreeCell`, `GB Spider`) so names stay crisp and never truncate under phone icons.
- **In-app feedback convention:** always include a visible **Send Feedback / Report a Bug** entry in Settings/Stats and a subtle Home footer link using `@gamerboy/core`'s in-app `FeedbackModal` (submitting via HTTP POST to `https://gamerboy-feedback.mattbriselli.workers.dev/feedback` → labeled GitHub Issues on `MattBriselli/GamerBoy`) — never use `mailto:` or shake-to-feedback.
- **AdMob placement & audio convention (all games):** only show banner ads during active gameplay (never on Home, Loading, Daily selector, or Settings/Stats screens), and always keep ad audio muted (`setAppMuted(true)`, `setAppVolume(0)`, and `setAudioSessionIsApplicationManaged(true)` in `@gamerboy/monetization`) so ads never interrupt background music, podcasts, or Picture-in-Picture video.
- **Player identity / leaderboard convention (all games):** use generated studio handles (`Adjective + Noun + ##`, e.g. `VelvetAce42`) with a 1-tap Reroll button stored locally alongside an anonymous player UUID — zero login wall, zero Sign in with Apple / account deletion overhead, and zero free-text UGC moderation risk.
- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
