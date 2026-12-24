# GamerBoy Studio — Roadmap & Reminders

Living backlog. Agents: surface the open items here at the end of each GamerBoy session so nothing gets dropped.

## 🍎 iOS Launch: GB Solitaire (Primary — LIVE on the App Store! 🎉)
- [x] Apple Developer Program ($107.79 total: $99.00 + $8.79 tax, Order W1635373831, 2026-12-04 — logged in God Mode ledger)
- [x] Expo account + `eas init` (moved to `@eatbrandbite/gamerboy` after lockout from `matt-breezy`)
- [x] iOS App Store screenshots (`apps/solitaire/store/screenshots/ios-iphone-medium/` 1206×2622, `ios-iphone/` 1320×2868 & `ios-ipad/` 2064×2752)
- [x] iOS build + App Store Connect listing + submission (App ID `6843199668`, submitted 2026-12-23)
- [x] Apple App Review approval → **LIVE** at `https://apps.apple.com/us/app/gamerboy-solitaire/id6843199668` (released `2026-12-23T09:26:24Z`)
- [x] Mark Matt's iPhone as Owner Device (and removed visible toggle from Settings; invisible `gamerboy://owner` link preserved)
- [ ] **NEXT ACTION #1 — Link iOS App in AdMob (starts serving live banners, no code change needed):**
  1. App Store URL (`https://apps.apple.com/us/app/gamerboy-solitaire/id6843199668`) is linked in AdMob (`ca-app-pub-9445578878788319~1591533120`, banner `…/2666821975`)
  2. Retry **Check for updates** on AdMob → **Apps** → **View all apps** → **app-ads.txt** (if `mattbriselli.github.io/app-ads.txt` still fails after 24h, `1.0.1` switches App Store Marketing URL to `https://mattbriselli.com` where `https://mattbriselli.com/app-ads.txt` is already live)
  3. Confirm **Payments** (payout + tax info) so Google can approve serving (App Readiness takes 1–3 days)
- [ ] **NEXT ACTION #2 — Ship `1.0.1` native build (`npm run testflight`, free local Xcode build):**
  1. Remove the two **"zero ads"** mentions from the live App Store Connect **Description** (replace with *"non-intrusive, muted banners — zero pop-ups or interruptions"*)
  2. Switch App Store Connect **Marketing URL** to `https://mattbriselli.com` (backed by `https://mattbriselli.com/app-ads.txt` on your apex domain — zero `github.io` crawler quirk, covers all future GamerBoy apps)
  3. Bake in the 48 Google `skAdNetworkItems` (already in `apps/solitaire/app.json`, boosts iOS AdMob eCPM/fill) + `gamerboy://` URL scheme
  4. Update App Store Connect **App Privacy** to add anonymous leaderboard `User ID` (App Functionality, Not Linked) + `Gameplay Content`
  5. Verify live AdMob banners on a real Store install
- [ ] **NEXT ACTION #3 — Refresh `mattbriselli.com` & launch posts:** confirm live App Store badge/copy on `mattbriselli.com` (`index.html`, `neomatt.html`, `llms.txt`, `resume.json`) and post launch announcements (`r/iosgaming`, `r/solitaire`, `r/SideProject`, Show HN)

## ⏸️ Android / Google Play (Parked for the Foreseeable Future)
> **Decision (2026-12-23):** Staying iOS-first to avoid the 12-tester / 14-day personal Play Console gate. Revisit only if forming an LLC/Organization Play account (exempt from the tester gate) or if iOS traction warrants it.
- [x] Google Play Console account paid ($25, 2026-11-27 — logged in God Mode ledger)
- [x] Feature graphic (`apps/solitaire/store/feature-graphic.png`) + Android phone screenshots (`apps/solitaire/store/screenshots/`)
- [x] Signed ad-free production Android build (`.aab`) preserved (`ObWsB4roEH2KSf61jjHNQSNiYLNHP3rX5q57oO5NfXo.aab`)
- [ ] *(Parked)* Play Console verification, closed testing (12 testers / 14 days), and production access

## 💰 Monetization (AdMob — Banner-Only Live on `main`!)
- [x] Create AdMob account (publisher `pub-9445578878788319`) — payments/tax profile still to confirm
- [x] iOS Solitaire app (`ca-app-pub-9445578878788319~1591533120`) + Banner (`…/2666821975`) live in `app.json` & `eas.json`
- [x] Android Solitaire app (`ca-app-pub-9445578878788319~1228453500`) + Banner (`…/8260444915`) live in `app.json` & `eas.json`
- [x] Publish `docs/app-ads.txt` with real pub ID & restore AdMob disclosures in `docs/privacy-policy.html`
- [x] Gameplay-only banners (no Home/Daily/Settings ads), silent non-interrupting audio/PiP (`setAppMuted`, `setAppVolume(0)`, `setAudioSessionIsApplicationManaged`), and clean null collapse on offline/no-fill
- [x] GDPR/UK consent message in AdMob Privacy & messaging + App Store Connect Privacy ("Contains Ads" / Advertising Data)
- [ ] **On hold (banner-only for now):** enable interstitial + rewarded by adding env vars in `eas.json` — no code change needed
  - iOS: create interstitial/rewarded units in AdMob if/when desired
  - Android *(parked)*: `…/7083415417` (interstitial), `…/4704664089` (rewarded)

## ✨ Solitaire features
- [x] Achievements / win-streak badges (10 badges + victory unlock pills + Stats gallery)
- [x] More card backs & felts (6 table felts + 6 selectable card backs)
- [x] Shareable win result + Play Custom Seed # (friends can race the exact same seed)
- [x] Native In-App Review prompt (`expo-store-review` triggered after milestone wins — 3rd, 10th, 25th win)
- [x] In-app Feedback & Support (in-app `FeedbackModal` → Cloudflare Worker → GitHub Issues — no mailto, no shake)
- [x] Classic Victory Card Cascade animation on win (toggleable in Settings)
- [x] Zen Mode (toggleable Score/Timer) + Pause Board overlay (freezes clock & hides cards)
- [x] Left-Handed Layout (toggleable — mirrors Stock/Waste to right & Foundations to left)
- [x] 4-Color Deck (toggleable — ♠ black, ♥ red, ♦ blue, ♣ green)
- [x] Daily Streak Reminders (toggleable 7:00 PM local notification via `expo-notifications`)
- [x] Pre-prompt review/feedback dialogue (`ReviewPromptModal` after 3rd win → Rate App or in-app `FeedbackModal`)
- [ ] Same-Seed Race multiplayer (on hold — needs `@gamerboy/multiplayer` transport)

## 🃏 Studio Cadence: 1 App / Week (reusing shared packages, `GB <Game>` display names)
- [x] **Week 1:** `GB Solitaire` (`apps/solitaire`) — LIVE on iOS App Store (`id6843199668`)
- [ ] **Next — Game #2 (Truly Original & Unique!):** Brainstorm & design a genuinely original mobile game concept (not just another classic clone) that still leverages `@gamerboy/core` (leaderboards, daily seeds, feedback, telemetry), `@gamerboy/monetization`, GA4 (`G-Y4EW7FHCSJ`), and turns on `CrossPromoShelf`
- [ ] **Week 3+:** Additional `GB <Game>` originals & classics + expand cross-app promotion shelf

## 🔧 Shared platform
- [x] Default TestFlight ship script (`npm run testflight` → `eas build -p ios --profile production --auto-submit`)
- [x] `expo-updates` / `eas update` configured (`npm run ota` for instant OTA JS/UI patches)
- [x] Zero-ID Active User Pings (`dau_ping`/`wau_ping`/`mau_ping`) + Owner Device toggle (`@gamerboy/core` + `gamerboy-feedback` D1 `active_user_pings` → God Mode)
- [x] **Global Daily & Weekly Leaderboards + Top-X Badges** (`gamerboy-leaderboards` Worker + D1, shared across all GamerBoy games via `@gamerboy/core`):
  - Generated Studio Handles (`Adjective + Noun + ##`, e.g. `VelvetAce42`) with 1-tap Reroll — zero login, zero UGC moderation risk
  - Daily & Weekly Top 50 boards + permanent Top-X Champion badges (Daily #1 / Top 10 / Top 50, Weekly #1 / Top 10)
- [ ] `@gamerboy/multiplayer` transport implementation (Cloudflare Durable Objects — on hold)
- [ ] Revenue connector: AdMob → God Mode ledger income

## 📣 Portfolio & Discovery
- [x] Showcase GamerBoy on the Personal Website (`index.html`, `llms.txt`, `resume.json`) with App Store link
- [x] Dedicated GamerBoy landing page (`docs/index.html` with Apple Smart App Banner, App Store CTA & live feedback form)
- [ ] Launch distribution once approved (Reddit `r/iosgaming` / `r/SideProject`, Show HN, ASO keyword tuning)
- [ ] Apple Search Ads (later — test free \$100 Apple credit on exact-match `"clean solitaire"` / `"solitaire no popups"` / `"classic klondike solitaire"`)
