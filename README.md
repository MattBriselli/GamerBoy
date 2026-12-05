# GamerBoy Studio Monorepo

A shared-package **React Native (Fabric) + Expo (TypeScript)** monorepo for launching standalone mobile card games on **iOS** and **Android**, backed by **Cloudflare Workers + D1** for global leaderboards, player feedback intake, and zero-PII daily telemetry.

Live Support & Landing Page: **[https://mattbriselli.github.io/GamerBoy/](https://mattbriselli.github.io/GamerBoy/)** · Privacy Policy: **[privacy-policy.html](https://mattbriselli.github.io/GamerBoy/privacy-policy.html)**

## Highlights (`GB Solitaire`)

- **100% Solvable Winning Deals & Deterministic Daily Challenges:** Built-in heuristic Klondike solver with verified winning seeds, reproducible custom seeds, Draw 1 / Draw 3 modes, unlimited undo, smart-tap, and hint suggestions.
- **60fps Persistent Card Physics:** 52-card persistent animation engine with concurrent flight arcs, 3D flips, spring snap-back, auto-complete victory cascade, 4-color deck, 6 table felts & independent card backs, Left-Handed mode, Zen mode, and 10 achievements.
- **Global Daily & Weekly Leaderboards (`services/leaderboard-worker`):** Cloudflare Worker + D1 leaderboards supporting Score, Time, Moves, and Streak sorting, compact D1 streak & win-rate stats, generated Studio Handles, and Champion Badges.
- **Respectful Monetization (`@gamerboy/monetization`):** Silent gameplay-only AdMob adaptive banners with ATT/UMP consent (`setAppMuted`, `setAppVolume(0)`, PiP/background-audio safe, clean null collapse on offline/no-fill) and zero video ads or popups, verified via domain-root `https://mattbriselli.github.io/app-ads.txt`.
- **Feedback Intake & Zero-PII Telemetry (`services/feedback-worker`):** Rate-limited in-app & web feedback routing directly to GitHub Issues (`user-feedback`), plus anonymous daily-aggregated D1 counters (review pre-prompt, core loop, settings toggles, badge unlocks, cross-promo shelf, landing CTAs, and AdMob fill / ATT opt-in rates).

## Workspace Layout

```text
GamerBoy/
├── packages/
│   ├── core/          # @gamerboy/core — themes, haptics, identity/handles, leaderboard & telemetry SDKs, PRNG
│   ├── card-kit/      # @gamerboy/card-kit — 52-card types, deck utils, Modern Classic PlayingCard
│   ├── monetization/  # @gamerboy/monetization — AdMob (Banner, Capped Interstitial, Rewarded), ATT/UMP, Cross-Promo
│   └── multiplayer/   # @gamerboy/multiplayer — game-agnostic rooms, invite codes, quick-match & sync contracts
├── apps/
│   └── solitaire/     # @gamerboy/solitaire — Standalone Klondike Solitaire app (com.gamerboy.solitaire)
├── services/
│   ├── feedback-worker/     # Cloudflare Worker + D1 (feedback → GitHub Issues, rate limiting, daily telemetry)
│   └── leaderboard-worker/  # Cloudflare Worker + D1 (Global Daily & Weekly Leaderboards + player stats)
└── docs/              # GitHub Pages Landing, Support, Privacy Policy & app-ads.txt
```

## Quick Start

```bash
# Install workspace dependencies
npm install

# Run checks across the entire studio monorepo
npm run lint
npm run typecheck
npm test

# Launch GB Solitaire (Web / iOS / Android)
npm run web
npm run ios
npm run android
```

See [STORE_SUBMISSION_GUIDE.md](./STORE_SUBMISSION_GUIDE.md) and [ROADMAP.md](./ROADMAP.md) for EAS release steps, AdMob configuration, and upcoming studio titles.
