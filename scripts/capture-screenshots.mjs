#!/usr/bin/env node
/**
 * Captures fresh, high-variety App Store screenshots directly from the live
 * apps/solitaire web build via headless Chrome (CDP over built-in Node WebSocket)
 * and composes crisp, opaque RGB marketing frames for iPhone & iPad App Store sets.
 *
 * Usage:
 *   node scripts/capture-screenshots.mjs [--skip-export]
 */
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const APP_DIR = path.join(ROOT_DIR, 'apps', 'solitaire');
const STORE_SHOTS_DIR = path.join(APP_DIR, 'store', 'screenshots');
const EXPORT_DIR = '/tmp/gb-solitaire-screenshots-web';
const CHROME_PATH =
  process.env.CHROME_PATH ||
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const SKIP_EXPORT = process.argv.includes('--skip-export');

const DEVICE_SPECS = [
  {
    id: 'iphone-61',
    dir: path.join(STORE_SHOTS_DIR, 'ios-iphone-medium'),
    width: 1206,
    height: 2622,
    // Exact 975:2009 inner screen aspect ratio -> zero distortion & zero clipping
    captureWidth: 390,
    captureHeight: 804,
    captureScale: 3,
    isTablet: false,
  },
  {
    id: 'iphone-69',
    dir: path.join(STORE_SHOTS_DIR, 'ios-iphone'),
    width: 1320,
    height: 2868,
    captureWidth: 390,
    captureHeight: 804,
    captureScale: 3,
    isTablet: false,
  },
  {
    id: 'ipad-13',
    dir: path.join(STORE_SHOTS_DIR, 'ios-ipad'),
    width: 2064,
    height: 2752,
    // Exact 1572:2172 inner screen aspect ratio -> zero distortion & zero clipping
    captureWidth: 744,
    captureHeight: 1028,
    captureScale: 2,
    isTablet: true,
  },
];

// ---------------------------------------------------------------------------
// Valid 52-card Klondike board builder (strictly verifies 52 unique cards)
// ---------------------------------------------------------------------------
const SUITS = ['spades', 'hearts', 'clubs', 'diamonds'];
const RED_SUITS = new Set(['hearts', 'diamonds']);

function makeCard(suit, rank, faceUp = true) {
  return {
    id: `${suit}-${rank}`,
    suit,
    rank,
    color: RED_SUITS.has(suit) ? 'red' : 'black',
    faceUp,
  };
}

function createBoard({
  seed,
  drawMode,
  dealType = 'winning',
  dailyDate,
  score,
  moves,
  elapsedSeconds,
  foundationsSpec,
  tableauSpec,
  wasteSpec,
}) {
  const used = new Set();
  const take = (suit, rank, faceUp = true) => {
    const id = `${suit}-${rank}`;
    if (used.has(id)) {
      throw new Error(`Duplicate card in board ${seed}: ${id}`);
    }
    used.add(id);
    return makeCard(suit, rank, faceUp);
  };

  const foundations = foundationsSpec.map((pile) =>
    pile.map(([suit, rank]) => take(suit, rank, true))
  );
  const waste = wasteSpec.map(([suit, rank]) => take(suit, rank, true));

  const explicitTableau = tableauSpec.map((col) => ({
    downCount: col.down || 0,
    upCards: col.up.map(([suit, rank]) => take(suit, rank, true)),
  }));

  const pool = [];
  for (const suit of SUITS) {
    for (let rank = 1; rank <= 13; rank++) {
      const id = `${suit}-${rank}`;
      if (!used.has(id)) {
        pool.push(makeCard(suit, rank, false));
      }
    }
  }

  const tableau = explicitTableau.map((col) => {
    const downCards = [];
    for (let i = 0; i < col.downCount; i++) {
      const next = pool.pop();
      if (!next) {
        throw new Error(`Not enough cards for tableau down slots in seed ${seed}`);
      }
      downCards.push({ ...next, faceUp: false });
    }
    return [...downCards, ...col.upCards];
  });

  const stock = pool.map((c) => ({ ...c, faceUp: false }));

  const total =
    stock.length +
    waste.length +
    foundations.reduce((s, p) => s + p.length, 0) +
    tableau.reduce((s, p) => s + p.length, 0);
  if (total !== 52) {
    throw new Error(`Board ${seed} has ${total} cards instead of 52`);
  }

  const snapshot = {
    stock: stock.map((c) => ({ ...c })),
    waste: waste.map((c) => ({ ...c })),
    foundations: foundations.map((p) => p.map((c) => ({ ...c }))),
    tableau: tableau.map((p) => p.map((c) => ({ ...c }))),
    score: Math.max(0, score - 10),
    moves: Math.max(0, moves - 1),
    recycleCount: 0,
  };

  return {
    seed,
    drawMode,
    dealType,
    ...(dailyDate ? { dailyDate } : {}),
    stock,
    waste,
    foundations,
    tableau,
    score,
    moves,
    elapsedSeconds,
    isWon: false,
    recycleCount: 0,
    history: [snapshot],
  };
}

// 1. Emerald Classic mid-game (Pretty Stack Red/Black/Red/Black foundations)
const BOARD_EMERALD_CLASSIC = createBoard({
  seed: 482910,
  drawMode: 1,
  dealType: 'winning',
  score: 315,
  moves: 38,
  elapsedSeconds: 102,
  foundationsSpec: [
    [['hearts', 1], ['hearts', 2], ['hearts', 3], ['hearts', 4]],
    [['spades', 1], ['spades', 2], ['spades', 3]],
    [['diamonds', 1], ['diamonds', 2], ['diamonds', 3]],
    [['clubs', 1], ['clubs', 2]],
  ],
  wasteSpec: [['clubs', 4]],
  tableauSpec: [
    { down: 0, up: [['diamonds', 13], ['clubs', 12], ['hearts', 11], ['spades', 10], ['diamonds', 9], ['clubs', 8], ['hearts', 7]] },
    { down: 1, up: [['spades', 7], ['diamonds', 6], ['clubs', 5]] },
    { down: 0, up: [['spades', 13], ['hearts', 12], ['clubs', 11], ['diamonds', 10], ['spades', 9], ['hearts', 8]] },
    { down: 2, up: [['diamonds', 8], ['clubs', 7], ['hearts', 6]] },
    { down: 1, up: [['clubs', 13], ['diamonds', 12], ['spades', 11], ['hearts', 10]] },
    { down: 2, up: [['hearts', 9], ['spades', 8]] },
    { down: 1, up: [['hearts', 13], ['spades', 12], ['diamonds', 11]] },
  ],
});

// 2. Warm Ivory + Heritage + 4-Color Deck + Draw 3 fanned waste
const BOARD_IVORY_4COLOR = createBoard({
  seed: 731044,
  drawMode: 3,
  dealType: 'winning',
  score: 265,
  moves: 31,
  elapsedSeconds: 87,
  foundationsSpec: [
    [['diamonds', 1], ['diamonds', 2], ['diamonds', 3], ['diamonds', 4]],
    [['clubs', 1], ['clubs', 2], ['clubs', 3]],
    [['hearts', 1], ['hearts', 2]],
    [['spades', 1]],
  ],
  wasteSpec: [['spades', 8], ['diamonds', 10], ['clubs', 7]],
  tableauSpec: [
    { down: 0, up: [['spades', 13], ['diamonds', 12], ['clubs', 11], ['hearts', 10], ['spades', 9]] },
    { down: 1, up: [['spades', 6], ['hearts', 5], ['clubs', 4]] },
    { down: 0, up: [['hearts', 13], ['spades', 12], ['diamonds', 11], ['clubs', 10], ['hearts', 9], ['clubs', 8], ['diamonds', 7]] },
    { down: 2, up: [['diamonds', 8], ['spades', 7], ['hearts', 6], ['clubs', 5]] },
    { down: 1, up: [['clubs', 13], ['hearts', 12]] },
    { down: 2, up: [['clubs', 6], ['diamonds', 5]] },
    { down: 1, up: [['diamonds', 13], ['clubs', 12], ['spades', 11]] },
  ],
});

// 3. Obsidian Gold + GamerBoy Neon Deck + Retro Neon Card Back (mid-to-late game with Stock cards showing Retro Neon back!)
const BOARD_OBSIDIAN_ARCADE = createBoard({
  seed: 904215,
  drawMode: 1,
  dealType: 'daily',
  dailyDate: '2026-12-31',
  score: 455,
  moves: 51,
  elapsedSeconds: 129,
  foundationsSpec: [
    [['hearts', 1], ['hearts', 2], ['hearts', 3], ['hearts', 4], ['hearts', 5]],
    [['spades', 1], ['spades', 2], ['spades', 3], ['spades', 4]],
    [['diamonds', 1], ['diamonds', 2], ['diamonds', 3], ['diamonds', 4]],
    [['clubs', 1], ['clubs', 2], ['clubs', 3]],
  ],
  wasteSpec: [['diamonds', 7]],
  tableauSpec: [
    { down: 0, up: [['spades', 13], ['hearts', 12], ['clubs', 11], ['diamonds', 10], ['spades', 9], ['hearts', 8]] },
    { down: 1, up: [['clubs', 10], ['hearts', 9], ['spades', 8], ['hearts', 7]] },
    { down: 0, up: [['diamonds', 13], ['clubs', 12], ['hearts', 11], ['spades', 10], ['diamonds', 9], ['clubs', 8]] },
    { down: 1, up: [['spades', 7], ['diamonds', 6], ['clubs', 5]] },
    { down: 0, up: [['hearts', 13], ['spades', 12], ['diamonds', 11]] },
    { down: 1, up: [['clubs', 9], ['diamonds', 8]] },
    { down: 0, up: [['clubs', 13], ['diamonds', 12], ['spades', 11], ['hearts', 10]] },
  ],
});

// ---------------------------------------------------------------------------
// Realistic player identity, stats, and leaderboard fixture
// ---------------------------------------------------------------------------
const PLAYER_IDENTITY = {
  playerId: 'gb-showcase-0001-4a9b-8c2d-9f1e2a3b4c5d',
  handle: 'VelvetAce42',
  createdAt: '2026-12-01T14:00:00.000Z',
};

const COMPLETED_DAILY_DATES = [
  '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-06', '2026-12-07',
  '2026-12-09', '2026-12-10', '2026-12-12', '2026-12-14', '2026-12-15',
  '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24',
  '2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29',
  '2026-12-30',
];

const SHOWCASE_STATS = {
  gamesStarted: 47,
  gamesWon: 42,
  draw3Wins: 11,
  currentStreak: 6,
  bestStreak: 9,
  highScore: 765,
  bestTimeSeconds: 78,
  fewestMoves: 84,
  highScoreDate: '2026-12-29',
  bestTimeDate: '2026-12-30',
  fewestMovesDate: '2026-12-27',
  bestStreakDate: '2026-12-24',
  trackedWinsCount: 34,
  totalWinScore: 22032,
  totalWinSeconds: 4556,
  totalWinMoves: 3298,
  recentWins: [
    {
      date: '2026-12-30',
      score: 740,
      timeSeconds: 78,
      moves: 89,
      drawMode: 1,
      dealType: 'daily',
      seed: 20261230,
      recordsBroken: ['time'],
    },
    {
      date: '2026-12-29',
      score: 765,
      timeSeconds: 104,
      moves: 92,
      drawMode: 1,
      dealType: 'winning',
      seed: 814922,
      recordsBroken: ['score'],
    },
    {
      date: '2026-12-28',
      score: 690,
      timeSeconds: 138,
      moves: 96,
      drawMode: 3,
      dealType: 'winning',
      seed: 640119,
      recordsBroken: [],
    },
    {
      date: '2026-12-27',
      score: 725,
      timeSeconds: 112,
      moves: 84,
      drawMode: 1,
      dealType: 'daily',
      seed: 20261227,
      recordsBroken: ['moves'],
    },
  ],
  completedDailyDates: COMPLETED_DAILY_DATES,
  recentSeeds: [482910, 731044, 904215],
  unlockedAchievements: [
    'first_win',
    'streak_3',
    'streak_7',
    'speed_demon',
    'clean_sweep',
    'draw3_shark',
    'daily_first',
    'daily_7',
    'veteran_10',
    'high_roller',
  ],
  championBadges: ['daily_1', 'daily_10', 'weekly_10'],
  reviewPromptHandled: true,
  hasSeenGestureTip: true,
};

const MOCK_LEADERBOARD_RESPONSE = {
  ok: true,
  game: 'solitaire',
  period: 'daily',
  sort: 'score',
  periodKey: '2026-12-31',
  totalPlayers: 64,
  badges: ['daily_1', 'daily_10', 'weekly_10'],
  me: {
    rank: 2,
    handle: 'VelvetAce42',
    score: 765,
    timeSeconds: 78,
    moves: 84,
    wins: 4,
    currentStreak: 6,
    bestStreak: 9,
    gamesStarted: 47,
    gamesWon: 42,
    winRate: 89,
    isMe: true,
  },
  entries: [
    {
      rank: 1,
      handle: 'EmeraldKing77',
      score: 790,
      timeSeconds: 74,
      moves: 82,
      wins: 5,
      currentStreak: 8,
      bestStreak: 11,
      gamesStarted: 62,
      gamesWon: 58,
      winRate: 94,
      isMe: false,
    },
    {
      rank: 2,
      handle: 'VelvetAce42',
      score: 765,
      timeSeconds: 78,
      moves: 84,
      wins: 4,
      currentStreak: 6,
      bestStreak: 9,
      gamesStarted: 47,
      gamesWon: 42,
      winRate: 89,
      isMe: true,
    },
    {
      rank: 3,
      handle: 'CobaltDuke19',
      score: 745,
      timeSeconds: 91,
      moves: 88,
      wins: 3,
      currentStreak: 4,
      bestStreak: 7,
      gamesStarted: 38,
      gamesWon: 33,
      winRate: 87,
      isMe: false,
    },
    {
      rank: 4,
      handle: 'IvoryQueen88',
      score: 720,
      timeSeconds: 102,
      moves: 91,
      wins: 3,
      currentStreak: 5,
      bestStreak: 8,
      gamesStarted: 44,
      gamesWon: 37,
      winRate: 84,
      isMe: false,
    },
    {
      rank: 5,
      handle: 'CrimsonJack54',
      score: 705,
      timeSeconds: 116,
      moves: 95,
      wins: 2,
      currentStreak: 3,
      bestStreak: 6,
      gamesStarted: 29,
      gamesWon: 24,
      winRate: 83,
      isMe: false,
    },
    {
      rank: 6,
      handle: 'PacificSpade12',
      score: 690,
      timeSeconds: 121,
      moves: 98,
      wins: 2,
      currentStreak: 2,
      bestStreak: 5,
      gamesStarted: 25,
      gamesWon: 20,
      winRate: 80,
      isMe: false,
    },
  ],
};

// ---------------------------------------------------------------------------
// 8-Screenshot App Store Showcase Lineup (Features + Visual Styles Variety)
// ---------------------------------------------------------------------------
const BASE_SETTINGS = {
  drawMode: 1,
  themeId: 'emerald',
  cardBackId: 'royal',
  cardFaceId: 'classic',
  hapticsEnabled: true,
  soundEnabled: true,
  autoFoundationEnabled: true,
  prettyStackEnabled: true,
  victoryCascadeEnabled: true,
  showTimerAndScore: true,
  dailyReminderEnabled: false,
  leftHanded: false,
  fourColorDeck: false,
};

const SHOTS = [
  {
    file: '01-classic-gameplay.png',
    eyebrow: 'MODERN CLASSIC KLONDIKE',
    headline: 'Crisp Cards.<br/>Zero Popups.',
    backdrop: ['#0D4E38', '#06261B', '#041811'],
    statusBg: '#08251A',
    bottomBg: '#08251A',
    accent: '#F4C44E',
    accentBg: 'rgba(244, 196, 78, 0.16)',
    textColor: '#F8FAFC',
    bezelBorder: 'rgba(244, 196, 78, 0.34)',
    lightMode: false,
    settings: {
      ...BASE_SETTINGS,
      themeId: 'emerald',
      cardFaceId: 'classic',
      cardBackId: 'royal',
      fourColorDeck: false,
      prettyStackEnabled: true,
    },
    activeGame: BOARD_EMERALD_CLASSIC,
    action: 'resume-game',
  },
  {
    file: '02-style-customizer.png',
    eyebrow: 'MAKE IT YOURS',
    headline: '6 Felts, 6 Card Faces<br/>&amp; 9 Card Backs.',
    backdrop: ['#561425', '#340B16', '#1F050C'],
    statusBg: '#300B15',
    bottomBg: '#3F0E1B',
    accent: '#F3CF86',
    accentBg: 'rgba(243, 207, 134, 0.16)',
    textColor: '#FFF8F5',
    bezelBorder: 'rgba(243, 207, 134, 0.34)',
    lightMode: false,
    settings: {
      ...BASE_SETTINGS,
      themeId: 'burgundy',
      cardFaceId: 'classic',
      cardBackId: 'crimson',
      fourColorDeck: true,
    },
    activeGame: BOARD_EMERALD_CLASSIC,
    action: 'open-style',
  },
  {
    file: '03-ivory-4color.png',
    eyebrow: '4-COLOR DECK • DRAW 3',
    headline: 'Effortless Clarity<br/>in Sunlit Ivory.',
    backdrop: ['#F4EFE6', '#E5DCCB', '#D5C8B2'],
    statusBg: '#FDFBF5',
    bottomBg: '#FDFBF5',
    accent: '#92400E',
    accentBg: 'rgba(146, 64, 14, 0.11)',
    textColor: '#1C1917',
    bezelBorder: 'rgba(120, 102, 78, 0.32)',
    lightMode: true,
    settings: {
      ...BASE_SETTINGS,
      drawMode: 3,
      themeId: 'ivory',
      cardFaceId: 'vintage',
      cardBackId: 'linen',
      fourColorDeck: true,
    },
    activeGame: BOARD_IVORY_4COLOR,
    action: 'resume-game',
  },
  {
    file: '04-obsidian-neon.png',
    eyebrow: 'OLED DARK • GAMERBOY DECK',
    headline: 'Midnight &amp; Neon<br/>for Evening Play.',
    backdrop: ['#191A22', '#0D0E13', '#040406'],
    statusBg: '#141418',
    bottomBg: '#141418',
    accent: '#EAB308',
    accentBg: 'rgba(234, 179, 8, 0.16)',
    textColor: '#FAFAFA',
    bezelBorder: 'rgba(234, 179, 8, 0.35)',
    lightMode: false,
    settings: {
      ...BASE_SETTINGS,
      themeId: 'obsidian',
      cardFaceId: 'arcade',
      cardBackId: 'arcade',
      fourColorDeck: true,
    },
    activeGame: BOARD_OBSIDIAN_ARCADE,
    action: 'resume-game',
  },
  {
    file: '05-home-hub.png',
    eyebrow: '100% WINNABLE DEALS',
    headline: 'Your Game,<br/>Always Ready.',
    backdrop: ['#0F543D', '#083223', '#041A12'],
    statusBg: '#0F543D',
    bottomBg: '#06261B',
    accent: '#F4C44E',
    accentBg: 'rgba(244, 196, 78, 0.16)',
    textColor: '#F8FAFC',
    bezelBorder: 'rgba(244, 196, 78, 0.32)',
    lightMode: false,
    settings: {
      ...BASE_SETTINGS,
      themeId: 'emerald',
      cardFaceId: 'classic',
      cardBackId: 'royal',
      fourColorDeck: false,
    },
    activeGame: BOARD_EMERALD_CLASSIC,
    action: 'home',
  },
  {
    file: '06-daily-challenge.png',
    eyebrow: 'DAILY CROWNS & MEDALS',
    headline: 'Same Solvable Deal.<br/>Every Single Day.',
    backdrop: ['#0E5060', '#08303B', '#041A21'],
    statusBg: '#072730',
    bottomBg: '#052029',
    accent: '#5EEAD4',
    accentBg: 'rgba(94, 234, 212, 0.15)',
    textColor: '#F0FDFA',
    bezelBorder: 'rgba(94, 234, 212, 0.32)',
    lightMode: false,
    settings: {
      ...BASE_SETTINGS,
      themeId: 'ocean',
      cardFaceId: 'minimal',
      cardBackId: 'match',
      fourColorDeck: false,
    },
    activeGame: BOARD_EMERALD_CLASSIC,
    action: 'open-daily',
  },
  {
    file: '07-global-leaderboard.png',
    eyebrow: 'GLOBAL LEADERBOARDS',
    headline: 'Climb the Ranks.<br/>No Login Required.',
    backdrop: ['#1C253B', '#101624', '#080C15'],
    statusBg: '#0E1320',
    bottomBg: '#101624',
    accent: '#38BDF8',
    accentBg: 'rgba(56, 189, 248, 0.16)',
    textColor: '#F1F5F9',
    bezelBorder: 'rgba(56, 189, 248, 0.32)',
    lightMode: false,
    settings: {
      ...BASE_SETTINGS,
      themeId: 'midnight',
      cardFaceId: 'dark',
      cardBackId: 'indigo',
      fourColorDeck: false,
    },
    activeGame: BOARD_EMERALD_CLASSIC,
    action: 'open-leaderboard',
  },
  {
    file: '08-stats-personal-bests.png',
    eyebrow: 'RECORDS & ACHIEVEMENTS',
    headline: 'Chase Every<br/>Personal Best.',
    backdrop: ['#5B1628', '#380C18', '#20050C'],
    statusBg: '#300B15',
    bottomBg: '#3F0E1B',
    accent: '#F3CF86',
    accentBg: 'rgba(243, 207, 134, 0.16)',
    textColor: '#FFF8F5',
    bezelBorder: 'rgba(243, 207, 134, 0.34)',
    lightMode: false,
    settings: {
      ...BASE_SETTINGS,
      themeId: 'burgundy',
      cardFaceId: 'vintage',
      cardBackId: 'crimson',
      fourColorDeck: false,
    },
    activeGame: BOARD_EMERALD_CLASSIC,
    action: 'open-stats',
  },
];

// ---------------------------------------------------------------------------
// Minimal static HTTP server for exported Expo web bundle
// ---------------------------------------------------------------------------
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wav': 'audio/wav',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
};

function startStaticServer(rootDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      let filePath = path.join(rootDir, urlPath === '/' ? 'index.html' : urlPath);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(rootDir, 'index.html');
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-store',
      });
      fs.createReadStream(filePath).pipe(res);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

// ---------------------------------------------------------------------------
// Minimal CDP client over built-in Node 24 WebSocket
// ---------------------------------------------------------------------------
class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
  }

  async connect() {
    await new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.wsUrl);
      this.ws.addEventListener('open', () => resolve());
      this.ws.addEventListener('error', (err) => reject(err));
      this.ws.addEventListener('message', (event) => {
        const msg = JSON.parse(String(event.data));
        if (msg.id) {
          const p = this.pending.get(msg.id);
          if (p) {
            this.pending.delete(msg.id);
            if (msg.error) {
              p.reject(new Error(`CDP ${p.method}: ${msg.error.message}`));
            } else {
              p.resolve(msg.result);
            }
          }
        } else if (msg.method) {
          const fns = this.listeners.get(msg.method) || [];
          for (const fn of fns) fn(msg.params);
        }
      });
    });
  }

  on(method, fn) {
    const arr = this.listeners.get(method) || [];
    arr.push(fn);
    this.listeners.set(method, arr);
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, method });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    try {
      this.ws?.close();
    } catch {
      // ignore
    }
  }
}

async function launchChrome() {
  const userDataDir = `/tmp/gb-chrome-shots-${Date.now()}`;
  const proc = spawn(
    CHROME_PATH,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--hide-scrollbars',
      '--force-color-profile=srgb',
      `--user-data-dir=${userDataDir}`,
      '--remote-debugging-port=0',
      'about:blank',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  );

  const wsUrl = await new Promise((resolve, reject) => {
    let stderr = '';
    const timer = setTimeout(
      () => reject(new Error(`Timed out waiting for Chrome DevTools WS:\n${stderr}`)),
      15000
    );
    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
      const m = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
    proc.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Chrome exited early (${code}):\n${stderr}`));
    });
  });

  // Get first page target WS URL
  const port = new URL(wsUrl).port;
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
  if (!pageTarget?.webSocketDebuggerUrl) {
    throw new Error('Could not locate Chrome page target');
  }

  const cdp = new CdpClient(pageTarget.webSocketDebuggerUrl);
  await cdp.connect();

  return {
    cdp,
    cleanup: () => {
      cdp.close();
      try {
        proc.kill('SIGTERM');
      } catch {
        // ignore
      }
      try {
        fs.rmSync(userDataDir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Pure-Node PNG RGBA -> RGB (opaque) converter for App Store Connect compliance
// ---------------------------------------------------------------------------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Ensures PNG is 8-bit RGB (colorType 2, zero alpha channel).
 * Apple App Store Connect rejects screenshots containing alpha channels.
 */
function ensureOpaqueRgbPng(pngBuffer) {
  const sig = pngBuffer.subarray(0, 8);
  if (!sig.equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    throw new Error('Not a valid PNG buffer');
  }

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks = [];

  while (offset < pngBuffer.length) {
    const length = pngBuffer.readUInt32BE(offset);
    const type = pngBuffer.subarray(offset + 4, offset + 8).toString('ascii');
    const data = pngBuffer.subarray(offset + 8, offset + 8 + length);
    offset += 12 + length;

    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }

  if (colorType === 2) {
    return pngBuffer; // Already opaque RGB
  }
  if (colorType !== 6 || bitDepth !== 8) {
    throw new Error(`Unsupported PNG format: colorType=${colorType}, bitDepth=${bitDepth}`);
  }

  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const bpp = 4;
  const strideIn = width * bpp;
  const unfilt = Buffer.alloc(height * strideIn);

  // Unfilter RGBA scanlines
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (strideIn + 1)];
    const rowInStart = y * (strideIn + 1) + 1;
    const rowOutStart = y * strideIn;
    for (let x = 0; x < strideIn; x++) {
      const val = raw[rowInStart + x];
      const a = x >= bpp ? unfilt[rowOutStart + x - bpp] : 0;
      const b = y > 0 ? unfilt[rowOutStart - strideIn + x] : 0;
      const c = x >= bpp && y > 0 ? unfilt[rowOutStart - strideIn + x - bpp] : 0;
      let recon = val;
      if (filter === 1) recon = (val + a) & 0xff;
      else if (filter === 2) recon = (val + b) & 0xff;
      else if (filter === 3) recon = (val + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) recon = (val + paethPredictor(a, b, c)) & 0xff;
      unfilt[rowOutStart + x] = recon;
    }
  }

  // Convert RGBA -> RGB (using Sub filter for small clean PNGs)
  const strideOut = width * 3;
  const rgbFiltered = Buffer.alloc(height * (strideOut + 1));
  for (let y = 0; y < height; y++) {
    const inOff = y * strideIn;
    const outOff = y * (strideOut + 1);
    rgbFiltered[outOff] = 1; // Sub filter
    let pr = 0;
    let pg = 0;
    let pb = 0;
    for (let x = 0; x < width; x++) {
      const r = unfilt[inOff + x * 4];
      const g = unfilt[inOff + x * 4 + 1];
      const b = unfilt[inOff + x * 4 + 2];
      rgbFiltered[outOff + 1 + x * 3] = (r - pr) & 0xff;
      rgbFiltered[outOff + 1 + x * 3 + 1] = (g - pg) & 0xff;
      rgbFiltered[outOff + 1 + x * 3 + 2] = (b - pb) & 0xff;
      pr = r;
      pg = g;
      pb = b;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bitDepth
  ihdr[9] = 2; // colorType = RGB (no alpha)
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(rgbFiltered, { level: 6 });
  return Buffer.concat([
    sig,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', compressed),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Helpers to drive the live Solitaire web app & composite editorial frames
// ---------------------------------------------------------------------------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function evalJs(cdp, expression) {
  const res = await cdp.send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (res.exceptionDetails) {
    throw new Error(
      `JS error: ${res.exceptionDetails.exception?.description || res.exceptionDetails.text}`
    );
  }
  return res.result?.value;
}

async function waitForText(cdp, text, timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const found = await evalJs(
      cdp,
      `document.body && document.body.innerText.includes(${JSON.stringify(text)})`
    );
    if (found) return;
    await sleep(120);
  }
  const bodySnippet = await evalJs(cdp, `document.body?.innerText?.slice(0, 300) || ''`);
  throw new Error(`Timed out waiting for text "${text}". Body:\n${bodySnippet}`);
}

async function clickByText(cdp, label) {
  const clicked = await evalJs(
    cdp,
    `(() => {
      const target = ${JSON.stringify(label)};
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let bestEl = null;
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (node.nodeValue && node.nodeValue.trim().includes(target)) {
          let el = node.parentElement;
          while (el && el !== document.body) {
            const role = el.getAttribute('role');
            const cursor = getComputedStyle(el).cursor;
            if (role === 'button' || cursor === 'pointer' || el.tagName === 'BUTTON') {
              bestEl = el;
              break;
            }
            el = el.parentElement;
          }
          if (bestEl) break;
        }
      }
      if (!bestEl) return false;
      bestEl.click();
      return true;
    })()`
  );
  if (!clicked) {
    throw new Error(`Could not find clickable element matching "${label}"`);
  }
}

function buildFramedHtml({ shot, screenDataUrl, spec }) {
  const { width, height, isTablet } = spec;
  const scale = isTablet ? 1 : width / 1206;
  const padTop = isTablet ? 86 : Math.round(92 * scale);
  const eyebrowSize = isTablet ? 30 : Math.round(26 * scale);
  const eyebrowPadX = isTablet ? 32 : Math.round(28 * scale);
  const eyebrowPadY = isTablet ? 11 : Math.round(10 * scale);
  const headlineSize = isTablet ? 98 : Math.round(88 * scale);
  const headlineMarginTop = isTablet ? 26 : Math.round(24 * scale);
  const deviceMarginTop = isTablet ? 46 : Math.round(44 * scale);
  const deviceWidth = isTablet ? 1620 : Math.round(1018 * scale);
  const bezelPad = isTablet ? 20 : Math.round(18 * scale);
  const outerRadius = isTablet ? 64 : Math.round(108 * scale);
  const innerRadius = isTablet ? 46 : Math.round(90 * scale);
  const islandWidth = Math.round(224 * scale);
  const islandHeight = Math.round(54 * scale);
  const islandTop = Math.round(22 * scale);
  const statusHeight = isTablet ? 42 : Math.round(94 * scale);
  const homeBarHeight = isTablet ? 28 : Math.round(42 * scale);
  const statusBg = shot.statusBg || (shot.lightMode ? '#EFE9DE' : shot.backdrop[1]);
  const bottomBg = shot.bottomBg || statusBg;
  const statusColor = shot.lightMode ? '#1C1917' : '#F8FAFC';

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: ${width}px;
    height: ${height}px;
    overflow: hidden;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Helvetica Neue", sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .canvas {
    position: relative;
    width: ${width}px;
    height: ${height}px;
    background: linear-gradient(168deg, ${shot.backdrop[0]} 0%, ${shot.backdrop[1]} 54%, ${shot.backdrop[2]} 100%);
    display: flex;
    flex-direction: column;
    align-items: center;
    padding-top: ${padTop}px;
    padding-bottom: ${isTablet ? 36 : Math.round(32 * scale)}px;
    overflow: hidden;
  }
  .glow {
    position: absolute;
    width: ${Math.round(width * 1.15)}px;
    height: ${Math.round(width * 1.15)}px;
    left: 50%;
    top: 38%;
    transform: translate(-50%, -50%);
    background: radial-gradient(circle, ${shot.accent}24 0%, transparent 66%);
    pointer-events: none;
  }
  .eyebrow {
    position: relative;
    z-index: 2;
    display: inline-flex;
    align-items: center;
    padding: ${eyebrowPadY}px ${eyebrowPadX}px;
    border-radius: 999px;
    background: ${shot.accentBg};
    border: 2px solid ${shot.accent}55;
    color: ${shot.accent};
    font-size: ${eyebrowSize}px;
    font-weight: 800;
    letter-spacing: ${isTablet ? 3.2 : Math.round(2.8 * scale)}px;
    text-transform: uppercase;
  }
  .headline {
    position: relative;
    z-index: 2;
    margin-top: ${headlineMarginTop}px;
    text-align: center;
    color: ${shot.textColor};
    font-size: ${headlineSize}px;
    font-weight: 900;
    line-height: 1.07;
    letter-spacing: -0.025em;
    padding: 0 ${isTablet ? 100 : Math.round(64 * scale)}px;
  }
  .device-wrap {
    position: relative;
    z-index: 2;
    margin-top: ${deviceMarginTop}px;
    width: ${deviceWidth}px;
    flex: 1;
    min-height: 0;
    padding: ${bezelPad}px;
    border-radius: ${outerRadius}px;
    background: ${shot.lightMode ? '#292524' : '#0B0C10'};
    border: ${isTablet ? 4 : Math.round(3.5 * scale)}px solid ${shot.bezelBorder};
    box-shadow:
      0 ${isTablet ? 44 : Math.round(38 * scale)}px ${isTablet ? 100 : Math.round(88 * scale)}px rgba(0, 0, 0, ${shot.lightMode ? 0.24 : 0.56}),
      0 8px 24px rgba(0, 0, 0, 0.22);
    display: flex;
    flex-direction: column;
  }
  .screen {
    position: relative;
    width: 100%;
    flex: 1;
    min-height: 0;
    border-radius: ${innerRadius}px;
    overflow: hidden;
    background: ${bottomBg};
    display: flex;
    flex-direction: column;
  }
  .status-bar {
    position: relative;
    width: 100%;
    height: ${statusHeight}px;
    background: ${statusBg};
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 ${isTablet ? 48 : Math.round(68 * scale)}px;
    color: ${statusColor};
    font-size: ${isTablet ? 24 : Math.round(32 * scale)}px;
    font-weight: 700;
    letter-spacing: -0.01em;
    flex-shrink: 0;
  }
  .island {
    position: absolute;
    left: 50%;
    top: ${islandTop}px;
    transform: translateX(-50%);
    width: ${islandWidth}px;
    height: ${islandHeight}px;
    border-radius: 999px;
    background: #050507;
  }
  .status-icons {
    display: flex;
    align-items: center;
    gap: ${isTablet ? 12 : Math.round(14 * scale)}px;
    font-size: ${isTablet ? 22 : Math.round(28 * scale)}px;
  }
  .battery {
    width: ${isTablet ? 42 : Math.round(52 * scale)}px;
    height: ${isTablet ? 20 : Math.round(25 * scale)}px;
    border-radius: ${isTablet ? 6 : Math.round(7 * scale)}px;
    border: ${isTablet ? 2.5 : Math.round(3 * scale)}px solid ${statusColor}cc;
    padding: ${isTablet ? 3 : Math.round(3.5 * scale)}px;
    display: flex;
    align-items: center;
  }
  .battery-fill {
    width: 88%;
    height: 100%;
    border-radius: ${isTablet ? 2 : Math.round(3 * scale)}px;
    background: ${statusColor};
  }
  .app-slot {
    flex: 1;
    min-height: 0;
    width: 100%;
    overflow: hidden;
    background: ${bottomBg};
    display: flex;
  }
  .app-img {
    width: 100%;
    height: 100%;
    display: block;
    object-fit: contain;
    object-position: top center;
  }
  .home-bar {
    height: ${homeBarHeight}px;
    background: ${bottomBg};
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .home-pill {
    width: ${isTablet ? 360 : Math.round(320 * scale)}px;
    height: ${isTablet ? 10 : Math.round(12 * scale)}px;
    border-radius: 999px;
    background: ${statusColor}55;
  }
</style>
</head>
<body>
  <div class="canvas">
    <div class="glow"></div>
    <div class="eyebrow">${shot.eyebrow}</div>
    <div class="headline">${shot.headline}</div>
    <div class="device-wrap">
      <div class="screen">
        <div class="status-bar">
          <span>9:41</span>
          ${isTablet ? '' : '<div class="island"></div>'}
          <div class="status-icons">
            <span>5G</span>
            <div class="battery"><div class="battery-fill"></div></div>
          </div>
        </div>
        <div class="app-slot">
          <img class="app-img" src="${screenDataUrl}" />
        </div>
        <div class="home-bar"><div class="home-pill"></div></div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

async function captureAppScreen(cdp, baseUrl, shot, spec) {
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: spec.captureWidth,
    height: spec.captureHeight,
    deviceScaleFactor: spec.captureScale,
    mobile: !spec.isTablet,
  });

  // Navigate to a static same-origin non-HTML asset first so React doesn't mount
  // and overwrite localStorage with an empty debounced saveActiveGame(null).
  await cdp.send('Page.navigate', { url: `${baseUrl}/metadata.json` });
  await sleep(150);

  const cacheKey = '@gamerboy_leaderboard_cache_v1:solitaire:daily:score';
  const cachedPayload = {
    data: MOCK_LEADERBOARD_RESPONSE,
    cachedAt: new Date().toISOString(),
  };

  await evalJs(
    cdp,
    `(() => {
      localStorage.clear();
      localStorage.setItem('@gamerboy_player_identity_v1', ${JSON.stringify(
        JSON.stringify(PLAYER_IDENTITY)
      )});
      localStorage.setItem('@gamerboy_solitaire_settings_v1', ${JSON.stringify(
        JSON.stringify(shot.settings)
      )});
      localStorage.setItem('@gamerboy_solitaire_stats_v1', ${JSON.stringify(
        JSON.stringify(SHOWCASE_STATS)
      )});
      localStorage.setItem('@gamerboy_solitaire_active_game_v1', ${JSON.stringify(
        JSON.stringify(shot.activeGame)
      )});
      localStorage.setItem(${JSON.stringify(cacheKey)}, ${JSON.stringify(
        JSON.stringify(cachedPayload)
      )});
    })()`
  );

  // Now navigate to the live app so React hydrates cleanly from seeded state
  await cdp.send('Page.navigate', { url: `${baseUrl}/` });
  await waitForText(cdp, 'Continue Game', 12000);
  await sleep(350);

  if (shot.action === 'resume-game') {
    await clickByText(cdp, 'Continue Game');
    await waitForText(cdp, 'Undo', 8000);
    await sleep(500);
  } else if (shot.action === 'open-style') {
    await clickByText(cdp, 'Style');
    await waitForText(cdp, 'Deck & Table Style', 8000);
    await sleep(450);
  } else if (shot.action === 'open-daily') {
    await clickByText(cdp, 'Daily Challenge');
    await waitForText(cdp, 'December Crowns', 8000);
    await sleep(450);
  } else if (shot.action === 'open-leaderboard') {
    await clickByText(cdp, 'Global Leaderboard');
    await waitForText(cdp, 'EmeraldKing77', 8000);
    await sleep(450);
  } else if (shot.action === 'open-stats') {
    await clickByText(cdp, 'Stats & Badges');
    await waitForText(cdp, 'ALL-TIME RECORDS', 8000);
    await sleep(450);
  } else if (shot.action === 'home') {
    await sleep(350);
  }

  const { data } = await cdp.send('Page.captureScreenshot', {
    format: 'png',
    fromSurface: true,
  });
  return `data:image/png;base64,${data}`;
}

async function renderFramedShot(cdp, shot, screenDataUrl, spec, outPath) {
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: spec.width,
    height: spec.height,
    deviceScaleFactor: 1,
    mobile: false,
  });

  const html = buildFramedHtml({ shot, screenDataUrl, spec });
  await cdp.send('Page.setDocumentContent', {
    frameId: (await cdp.send('Page.getFrameTree')).frameTree.frame.id,
    html,
  });

  // Ensure the embedded screenshot image has finished decoding
  await evalJs(
    cdp,
    `Promise.all(Array.from(document.images).map(img => img.complete ? Promise.resolve() : new Promise(r => { img.onload = r; img.onerror = r; })))`
  );
  await sleep(120);

  const { data } = await cdp.send('Page.captureScreenshot', {
    format: 'png',
    fromSurface: true,
  });

  const opaquePng = ensureOpaqueRgbPng(Buffer.from(data, 'base64'));
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, opaquePng);
}

async function main() {
  if (!fs.existsSync(CHROME_PATH)) {
    throw new Error(`Google Chrome not found at ${CHROME_PATH}`);
  }

  if (!SKIP_EXPORT || !fs.existsSync(path.join(EXPORT_DIR, 'index.html'))) {
    console.log('Exporting apps/solitaire web bundle...');
    fs.rmSync(EXPORT_DIR, { recursive: true, force: true });
    execFileSync(
      'npx',
      ['expo', 'export', '--platform', 'web', '--output-dir', EXPORT_DIR],
      { cwd: APP_DIR, stdio: 'inherit' }
    );
  } else {
    console.log(`Reusing existing web export at ${EXPORT_DIR}`);
  }

  const { server, url: baseUrl } = await startStaticServer(EXPORT_DIR);
  const { cdp, cleanup } = await launchChrome();

  try {
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');
    await cdp.send('Fetch.enable', {
      patterns: [
        { urlPattern: '*gamerboy-leaderboards.mattbriselli.workers.dev*' },
        { urlPattern: '*gamerboy-feedback.mattbriselli.workers.dev*' },
      ],
    });

    cdp.on('Fetch.requestPaused', async (params) => {
      const reqUrl = params.request.url || '';
      const isLeaderboard = reqUrl.includes('gamerboy-leaderboards');
      const bodyStr = isLeaderboard
        ? JSON.stringify(MOCK_LEADERBOARD_RESPONSE)
        : JSON.stringify({ ok: true });
      try {
        await cdp.send('Fetch.fulfillRequest', {
          requestId: params.requestId,
          responseCode: 200,
          responseHeaders: [
            { name: 'Content-Type', value: 'application/json' },
            { name: 'Access-Control-Allow-Origin', value: '*' },
            { name: 'Access-Control-Allow-Headers', value: '*' },
            { name: 'Access-Control-Allow-Methods', value: 'GET, POST, OPTIONS' },
          ],
          body: Buffer.from(bodyStr, 'utf8').toString('base64'),
        });
      } catch {
        // Ignore cancelled request
      }
    });

    // Capture raw app screens once per viewport class (phone vs tablet), then frame per target spec
    const rawCache = new Map();

    for (const spec of DEVICE_SPECS) {
      // Remove stale old screenshots from this target folder before writing fresh set
      if (fs.existsSync(spec.dir)) {
        for (const existing of fs.readdirSync(spec.dir)) {
          if (existing.endsWith('.png')) {
            fs.unlinkSync(path.join(spec.dir, existing));
          }
        }
      }

      for (const shot of SHOTS) {
        const cacheKey = `${spec.isTablet ? 'tablet' : 'phone'}:${shot.file}`;
        let screenDataUrl = rawCache.get(cacheKey);
        if (!screenDataUrl) {
          console.log(`Capturing live ${spec.isTablet ? 'iPad' : 'iPhone'} screen: ${shot.file}`);
          screenDataUrl = await captureAppScreen(cdp, baseUrl, shot, spec);
          rawCache.set(cacheKey, screenDataUrl);
        }

        const outPath = path.join(spec.dir, shot.file);
        console.log(`Compositing ${spec.id} (${spec.width}x${spec.height}) -> ${shot.file}`);
        await renderFramedShot(cdp, shot, screenDataUrl, spec, outPath);
      }
    }

    console.log('\nAll screenshots generated successfully!');
  } finally {
    cleanup();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
