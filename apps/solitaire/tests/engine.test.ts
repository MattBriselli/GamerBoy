import { AchievementStats, evaluateAchievements } from '../src/engine/achievements';
import {
  computeDailyChallengeStreak,
  findNextUncompletedDailyDate,
  getMonthlyMedal,
} from '../src/engine/dailyStats';
import {
  computeAllCardPoses,
  computeBoardMetrics,
} from '../src/components/boardGeometry';
import {
  canAutoComplete,
  createOrderedDeck,
  dealKlondike,
  drawOrRecycleStock,
  executeMove,
  findHint,
  findSafeAutoFoundationMove,
  findSmartMoveForLocation,
  hasConstructiveMoves,
  isSafeAutoFoundation,
  rescueShuffleStock,
  shouldArmAutoFoundationCascade,
  stepAutoComplete,
  undoMove,
} from '../src/engine/klondike';
import {
  getDailyWinningSeed,
  isSeedWinnable,
  VERIFIED_WINNING_SEEDS,
} from '../src/engine/solver';
import { Card, GameState } from '../src/engine/types';
import {
  CARD_BACK_LIST,
  CARD_FACE_LIST,
  resolveTheme,
  THEME_LIST,
} from '../../../packages/core/src/themes';
import {
  generatePlayerId,
  generateStudioHandle,
  isValidPlayerId,
  isValidStudioHandle,
} from '../../../packages/core/src/handleGenerator';

function expect(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

const suites: { name: string; fn: () => void }[] = [];
function runTest(name: string, fn: () => void) {
  suites.push({ name, fn });
}

runTest('Klondike deal contains 52 unique cards in classic 1..7 + 24 layout', () => {
  const game = dealKlondike({ seed: 42, drawMode: 1, dealType: 'standard' });

  expect(game.stock.length === 24, 'stock should have 24 cards');
  expect(game.waste.length === 0, 'waste should start empty');
  expect(game.tableau.length === 7, 'tableau should have 7 columns');

  const seen = new Set<string>();
  game.stock.forEach((c) => {
    expect(c.faceUp === false, 'stock cards should be face down');
    seen.add(c.id);
  });

  game.tableau.forEach((pile, colIdx) => {
    expect(pile.length === colIdx + 1, `column ${colIdx} length`);
    pile.forEach((c, rowIdx) => {
      expect(c.faceUp === (rowIdx === colIdx), 'only top tableau card is face up');
      seen.add(c.id);
    });
  });

  expect(seen.size === 52, 'all 52 unique cards present');
});

runTest('Draw 3 and recycle preserves exact deck order and Unlimited Undo restores state', () => {
  const initial = dealKlondike({ seed: 10027, drawMode: 3, dealType: 'winning' });
  const originalStockIds = initial.stock.map((c) => c.id).join(',');

  let state = initial;
  for (let i = 0; i < 8; i++) {
    state = drawOrRecycleStock(state);
  }
  expect(state.stock.length === 0, 'stock emptied after 8 Draw-3 pulls');
  expect(state.waste.length === 24, 'all 24 cards in waste');
  expect(state.moves === 8, '8 moves recorded');

  state = drawOrRecycleStock(state);
  expect(state.stock.length === 24, 'recycled back to 24 stock cards');
  expect(state.waste.length === 0, 'waste emptied on recycle');
  expect(state.recycleCount === 1, 'recycleCount incremented');
  expect(
    state.stock.map((c) => c.id).join(',') === originalStockIds,
    'recycled stock order matches initial stock order'
  );

  for (let i = 0; i < 9; i++) {
    state = undoMove(state);
  }
  expect(state.moves === 0, 'moves undone back to 0');
  expect(state.history.length === 0, 'history stack emptied');
  expect(
    state.stock.map((c) => c.id).join(',') === originalStockIds,
    'undone stock matches original'
  );
});

runTest('Tableau enforces alternating colors, descending ranks, and King-only empty columns', () => {
  const base = dealKlondike({ seed: 99, drawMode: 1, dealType: 'standard' });
  const redQueen: Card = {
    id: 'hearts-12',
    suit: 'hearts',
    rank: 12,
    color: 'red',
    faceUp: true,
  };
  const blackKing: Card = {
    id: 'spades-13',
    suit: 'spades',
    rank: 13,
    color: 'black',
    faceUp: true,
  };
  const redKing: Card = {
    id: 'diamonds-13',
    suit: 'diamonds',
    rank: 13,
    color: 'red',
    faceUp: true,
  };

  base.tableau = [[], [blackKing], [redKing], [], [], [], []];
  base.waste = [redQueen];

  expect(
    executeMove(base, { zone: 'waste' }, { zone: 'tableau', index: 0 }) === null,
    'non-King rejected on empty column'
  );
  expect(
    executeMove(base, { zone: 'waste' }, { zone: 'tableau', index: 2 }) === null,
    'same-color move rejected'
  );

  const moved = executeMove(base, { zone: 'waste' }, { zone: 'tableau', index: 1 });
  if (!moved) throw new Error('Expected valid Red Queen onto Black King move');
  expect(moved.tableau[1].length === 2, 'Red Queen placed on Black King');
  expect(moved.score === 5, '+5 points for Waste to Tableau');

  const stackMoved = executeMove(
    moved,
    { zone: 'tableau', index: 1, cardIndex: 0 },
    { zone: 'tableau', index: 0 }
  );
  if (!stackMoved) throw new Error('Expected valid King+Queen stack move to empty col');
  expect(stackMoved.tableau[0].length === 2, '2-card stack moved to empty col 0');
  expect(stackMoved.tableau[1].length === 0, 'source col 1 now empty');
});

runTest('Auto-Complete detects revealed board and cascades all 52 cards to victory', () => {
  const ordered = createOrderedDeck().map((c) => ({ ...c, faceUp: true }));
  const tableau: Card[][] = [[], [], [], [], [], [], []];
  for (let s = 0; s < 4; s++) {
    tableau[s] = ordered.slice(s * 13, (s + 1) * 13).reverse();
  }

  let state: GameState = {
    ...dealKlondike({ seed: 1, drawMode: 1, dealType: 'winning' }),
    stock: [],
    waste: [],
    foundations: [[], [], [], []],
    tableau,
  };

  expect(canAutoComplete(state) === true, 'board should be auto-completable');

  let steps = 0;
  while (!state.isWon && steps < 60) {
    const next = stepAutoComplete(state);
    if (!next) throw new Error('Expected greedy auto-complete step');
    state = next;
    steps++;
  }

  expect(state.isWon === true, 'game won after auto-complete');
  expect(steps === 52, 'took exact 52 foundation placements');
  expect(state.score === 520, '52 * 10 = 520 foundation points');
});

runTest('Verified Winning Seeds and Daily Challenge seeds are deterministic and solvable', () => {
  for (const seed of VERIFIED_WINNING_SEEDS.slice(0, 6)) {
    expect(isSeedWinnable(seed, 1, 2500), `seed ${seed} winnable in Draw 1`);
    expect(isSeedWinnable(seed, 3, 2500), `seed ${seed} winnable in Draw 3`);
  }

  const dailyA = getDailyWinningSeed('2026-11-22', 1);
  const dailyB = getDailyWinningSeed('2026-11-22', 1);
  expect(dailyA === dailyB, 'Daily Challenge seed is deterministic');
  expect(isSeedWinnable(dailyA, 1, 2500), 'Daily Challenge seed is winnable');
});

runTest('Rewarded rescueShuffleStock preserves all cards and supports Undo', () => {
  let state = dealKlondike({ seed: 10027, drawMode: 3, dealType: 'winning' });
  state = drawOrRecycleStock(state);
  state = drawOrRecycleStock(state);
  expect(state.waste.length === 6, '6 cards drawn into waste');
  expect(state.stock.length === 18, '18 cards left in stock');

  const rescued = rescueShuffleStock(state);
  expect(rescued.stock.length === 24, 'all 24 stock+waste cards returned to stock');
  expect(rescued.waste.length === 0, 'waste cleared after rescue shuffle');
  expect(
    rescued.stock.every((c) => !c.faceUp),
    'all rescued stock cards face down'
  );

  const undone = undoMove(rescued);
  expect(undone.waste.length === 6, 'undo restores pre-rescue waste');
  expect(undone.stock.length === 18, 'undo restores pre-rescue stock');
});

runTest('Achievements unlock cleanly on milestones and never double-fire', () => {
  const baseStats: AchievementStats = {
    gamesWon: 1,
    draw3Wins: 1,
    bestStreak: 3,
    highScore: 640,
    bestTimeSeconds: 95,
    fewestMoves: 88,
    completedDailyDates: ['2026-12-04'],
    unlockedAchievements: [],
  };
  const wonGame: GameState = {
    ...dealKlondike({ seed: 10027, drawMode: 3, dealType: 'daily', dailyDate: '2026-12-04' }),
    isWon: true,
    score: 640,
    moves: 88,
    elapsedSeconds: 95,
  };

  const firstEval = evaluateAchievements(baseStats, wonGame);
  expect(firstEval.newlyUnlocked.length === 7, `expected 7 newly unlocked badges, got ${firstEval.newlyUnlocked.length}`);
  expect(firstEval.unlockedIds.includes('first_win'), 'first_win unlocked');
  expect(firstEval.unlockedIds.includes('streak_3'), 'streak_3 unlocked');
  expect(firstEval.unlockedIds.includes('speed_demon'), 'speed_demon unlocked');
  expect(firstEval.unlockedIds.includes('clean_sweep'), 'clean_sweep unlocked');
  expect(firstEval.unlockedIds.includes('draw3_shark'), 'draw3_shark unlocked');
  expect(firstEval.unlockedIds.includes('daily_first'), 'daily_first unlocked');
  expect(firstEval.unlockedIds.includes('high_roller'), 'high_roller unlocked');

  const secondEval = evaluateAchievements(
    { ...baseStats, unlockedAchievements: firstEval.unlockedIds },
    wonGame
  );
  expect(secondEval.newlyUnlocked.length === 0, 'already-earned badges do not re-trigger');
});

runTest('Themes, Card Faces, and independent Card Backs resolve cleanly', () => {
  expect(THEME_LIST.length === 6, '6 table felts available');
  expect(CARD_BACK_LIST.length === 9, '9 card back options available');
  expect(CARD_FACE_LIST.length === 6, '6 card face options available');

  const matched = resolveTheme('obsidian', 'match');
  expect(matched.id === 'obsidian', 'obsidian felt resolved');
  expect(matched.cardBackGlyph === '♠', 'obsidian default glyph preserved');
  expect(matched.cardBackPattern === 'deco', 'obsidian default back pattern preserved');
  expect(matched.cardFaceId === 'classic', 'card face defaults to classic');

  const mixed = resolveTheme('emerald', 'sunset');
  expect(mixed.id === 'emerald', 'emerald felt preserved');
  expect(mixed.cardBackGlyph === '☀', 'sunset card back glyph applied');
  expect(mixed.cardBackPrimary === '#9A3412', 'sunset card back primary applied');
  expect(mixed.cardBackPattern === 'stripes', 'sunset card back pattern applied');
  expect(mixed.fourColorDeck === false, 'fourColorDeck defaults to false');

  const darkFace = resolveTheme('emerald', 'arcade', true, 'dark');
  expect(darkFace.cardFaceId === 'dark', 'midnight dark card face applied');
  expect(darkFace.cardFaceIsDark === true, 'dark card face flag set');
  expect(darkFace.cardFace === '#192130', 'dark card stock color applied');
  expect(darkFace.cardBackPattern === 'pixel', 'arcade card back pattern applied');
  expect(darkFace.fourColorDeck === true, 'fourColorDeck enabled');
  expect(Boolean(darkFace.cardBlue && darkFace.cardGreen), 'blue and green inks present');

  const vintageFace = resolveTheme('ivory', 'linen', false, 'vintage');
  expect(vintageFace.cardFaceId === 'vintage', 'vintage face applied');
  expect(vintageFace.cardBackPattern === 'tattersall', 'ivory club back pattern applied');
  expect(Boolean(vintageFace.cardFaceInnerBorder), 'vintage inner border present');
});

runTest('Left-Handed Layout mirrors Stock/Waste to right and Foundations to left without overlap', () => {
  const rightM = computeBoardMetrics(390, 640, false);
  const leftM = computeBoardMetrics(390, 640, true);

  expect(rightM.stockCol === 0 && rightM.wasteCol === 1 && rightM.wasteFanDir === 1, 'right-handed top row cols');
  expect(rightM.foundationCol(0) === 3 && rightM.foundationCol(3) === 6, 'right-handed foundations cols 3..6');

  expect(leftM.stockCol === 6 && leftM.wasteCol === 5 && leftM.wasteFanDir === -1, 'left-handed top row cols');
  expect(leftM.foundationCol(0) === 0 && leftM.foundationCol(3) === 3, 'left-handed foundations cols 0..3');

  let state = dealKlondike({ seed: 10027, drawMode: 3, dealType: 'winning' });
  state = drawOrRecycleStock(state); // 3 cards in waste
  const poses = computeAllCardPoses(state, 3, leftM);
  const w0 = poses.get(state.waste[0].id);
  const w2 = poses.get(state.waste[2].id);
  const f3RightEdge = leftM.colX(leftM.foundationCol(3)) + leftM.cardWidth;
  expect(Boolean(w0 && w2 && w2.x < w0.x), 'left-handed Draw 3 waste fans leftward');
  expect(Boolean(w2 && w2.x > f3RightEdge), 'left-handed waste fan does not overlap Foundation 3');
});

runTest('Smart-Tap routes Aces to Foundation and Hint finds constructive moves', () => {
  const base = dealKlondike({ seed: 77, drawMode: 1, dealType: 'standard' });
  const aceSpades: Card = {
    id: 'spades-1',
    suit: 'spades',
    rank: 1,
    color: 'black',
    faceUp: true,
  };
  base.waste = [aceSpades];
  base.foundations = [[], [], [], []];

  const smartDest = findSmartMoveForLocation(base, { zone: 'waste' });
  expect(smartDest !== null && smartDest.zone === 'foundation', 'Ace smart-taps to foundation');

  const hint = findHint(base);
  expect(hint !== null, 'findHint returns a constructive suggestion');
});

runTest('Studio Handle and Player ID generators satisfy leaderboard validation rules', () => {
  const first = generateStudioHandle();
  expect(isValidStudioHandle(first), `generated handle "${first}" is valid`);
  const rerolled = generateStudioHandle(first);
  expect(isValidStudioHandle(rerolled), `rerolled handle "${rerolled}" is valid`);
  expect(rerolled !== first, 'reroll produces a different handle');
  expect(!isValidStudioHandle('bad handle!'), 'rejects spaces and punctuation');
  expect(!isValidStudioHandle('VelvetAce'), 'rejects missing two-digit suffix');

  const pid = generatePlayerId();
  expect(isValidPlayerId(pid), `generated playerId "${pid}" is valid`);
  expect(!isValidPlayerId('short'), 'rejects too-short playerId');
});

runTest('Smart-Tap fills empty foundation slots left-to-right and Unlimited Undo exceeds 100 moves', () => {
  const base = dealKlondike({ seed: 77, drawMode: 1, dealType: 'standard' });
  base.foundations = [[], [], [], []];

  const spadesAce: Card = { id: 'spades-1', suit: 'spades', rank: 1, color: 'black', faceUp: true };
  const heartsAce: Card = { id: 'hearts-1', suit: 'hearts', rank: 1, color: 'red', faceUp: true };
  const clubsAce: Card = { id: 'clubs-1', suit: 'clubs', rank: 1, color: 'black', faceUp: true };
  const diamondsAce: Card = { id: 'diamonds-1', suit: 'diamonds', rank: 1, color: 'red', faceUp: true };

  // Regardless of suit, first Ace goes to slot 0 (1st slot)
  base.waste = [diamondsAce];
  const firstDest = findSmartMoveForLocation(base, { zone: 'waste' });
  expect(firstDest?.zone === 'foundation' && firstDest.index === 0, 'first Ace routes to leftmost slot 0');

  // If slots 0 and 2 (1st and 3rd) already hold Aces, next Ace fills slot 1 (2nd), not slot 3 (4th)
  base.foundations = [[spadesAce], [], [clubsAce], []];
  base.waste = [diamondsAce];
  const gapDest = findSmartMoveForLocation(base, { zone: 'waste' });
  expect(gapDest?.zone === 'foundation' && gapDest.index === 1, 'Ace of Diamonds fills open slot 1 instead of jumping to slot 3');

  base.foundations = [[spadesAce], [diamondsAce], [clubsAce], []];
  base.waste = [heartsAce];
  const lastDest = findSmartMoveForLocation(base, { zone: 'waste' });
  expect(lastDest?.zone === 'foundation' && lastDest.index === 3, 'final Ace fills remaining slot 3');

  // Pretty Stack (Red / Black / Red / Black, ignoring suits):
  base.foundations = [[], [], [], []];
  base.waste = [clubsAce];
  const psBlack1 = findSmartMoveForLocation(base, { zone: 'waste' }, true);
  expect(psBlack1?.zone === 'foundation' && psBlack1.index === 1, 'Pretty Stack routes first black Ace (♣) to slot 1');

  base.foundations = [[], [clubsAce], [], []];
  base.waste = [diamondsAce];
  const psRed1 = findSmartMoveForLocation(base, { zone: 'waste' }, true);
  expect(psRed1?.zone === 'foundation' && psRed1.index === 0, 'Pretty Stack routes first red Ace (♦) to slot 0');

  base.foundations = [[diamondsAce], [clubsAce], [], []];
  base.waste = [spadesAce];
  const psBlack2 = findSmartMoveForLocation(base, { zone: 'waste' }, true);
  expect(psBlack2?.zone === 'foundation' && psBlack2.index === 3, 'Pretty Stack routes second black Ace (♠) to slot 3');

  base.foundations = [[diamondsAce], [clubsAce], [], [spadesAce]];
  base.waste = [heartsAce];
  const psRed2 = findSmartMoveForLocation(base, { zone: 'waste' }, true);
  expect(psRed2?.zone === 'foundation' && psRed2.index === 2, 'Pretty Stack routes second red Ace (♥) to slot 2');

  // Pretty Stack adapts parity if a Black Ace is already in slot 0 (e.g. manual drag or mid-game toggle)
  base.foundations = [[spadesAce], [], [], []];
  base.waste = [diamondsAce];
  const psAdaptedRed = findSmartMoveForLocation(base, { zone: 'waste' }, true);
  expect(psAdaptedRed?.zone === 'foundation' && psAdaptedRed.index === 1, 'Pretty Stack adapts to Black/Red/Black/Red when slot 0 is Black');

  base.foundations = [[spadesAce], [diamondsAce], [], []];
  base.waste = [clubsAce];
  const psAdaptedBlack = findSmartMoveForLocation(base, { zone: 'waste' }, true);
  expect(psAdaptedBlack?.zone === 'foundation' && psAdaptedBlack.index === 2, 'Pretty Stack places second Black Ace in slot 2 to keep alternating');

  // Pretty Stack fallback when both matching-parity slots are already full
  base.foundations = [[spadesAce], [], [clubsAce], []];
  base.waste = [diamondsAce];
  const psFallback = findSmartMoveForLocation(base, { zone: 'waste' }, true);
  expect(psFallback?.zone === 'foundation' && psFallback.index === 1, 'Pretty Stack still alternates into slot 1');

  // Verify Hint & Auto-Complete also honor prettyStack = true
  base.foundations = [[], [], [], []];
  base.waste = [clubsAce];
  const psHint = findHint(base, true);
  expect(psHint?.to?.zone === 'foundation' && psHint.to.index === 1, 'findHint routes Black Ace to slot 1 when Pretty Stack is on');
  const psAutoStep = stepAutoComplete(base, true);
  expect(psAutoStep !== null && psAutoStep.foundations[1][0]?.id === 'clubs-1', 'stepAutoComplete routes Black Ace to slot 1 when Pretty Stack is on');

  // Verify undo history grows past the old 100-move cap
  let state = dealKlondike({ seed: 42, drawMode: 1, dealType: 'standard' });
  for (let i = 0; i < 125; i++) {
    state = drawOrRecycleStock(state);
  }
  expect(state.history.length === 125, `undo history retains 125 moves (got ${state.history.length})`);
});

runTest('Dead-End Detection accurately catches stuck boards and reachable Draw-3 Stock plays', () => {
  const mk = (suit: Card['suit'], rank: Card['rank'], faceUp = true): Card => ({
    id: `${suit}-${rank}`,
    suit,
    rank,
    color: suit === 'hearts' || suit === 'diamonds' ? 'red' : 'black',
    faceUp,
  });

  // Completely deadlocked board: all 7 columns blocked by mismatched ranks, stock has unplayable 6s/8s
  const stuck: GameState = {
    seed: 1,
    drawMode: 3,
    dealType: 'standard',
    stock: [mk('spades', 8, false), mk('clubs', 8, false), mk('hearts', 8, false)],
    waste: [mk('diamonds', 8, true)],
    foundations: [[], [], [], []],
    tableau: [
      [mk('spades', 4)],
      [mk('clubs', 4)],
      [mk('hearts', 4)],
      [mk('diamonds', 4)],
      [mk('spades', 6)],
      [mk('clubs', 6)],
      [mk('hearts', 6)],
    ],
    score: 0,
    moves: 10,
    recycleCount: 1,
    elapsedSeconds: 30,
    isWon: false,
    history: [],
  };

  expect(!hasConstructiveMoves(stuck), 'stuck board reports no constructive moves');
  expect(findHint(stuck) === null, 'findHint returns null instead of looping stock on dead-end');

  // Put a playable Ace reachable on a Draw-3 pull (index 0 of 3-card stock -> 3rd card popped -> top of waste)
  const recoverable: GameState = {
    ...stuck,
    stock: [mk('spades', 1, false), mk('clubs', 8, false), mk('hearts', 8, false)],
  };
  expect(hasConstructiveMoves(recoverable), 'detects playable Ace reachable in Draw-3 stock');
  const hint = findHint(recoverable);
  expect(hint !== null && hint.from?.zone === 'stock', 'findHint suggests stock when playable card is reachable');

  // Constructive Foundation -> Tableau rescue: pulling 5♥ onto 6♠ unlocks 4♣ (revealing face-down card)
  const foundationRescue: GameState = {
    ...stuck,
    stock: [],
    waste: [],
    foundations: [
      [],
      [mk('hearts', 1), mk('hearts', 2), mk('hearts', 3), mk('hearts', 4), mk('hearts', 5)],
      [mk('clubs', 1), mk('clubs', 2)],
      [],
    ],
    tableau: [
      [mk('diamonds', 3, false), mk('clubs', 4, true)],
      [mk('spades', 6, true)],
      [mk('clubs', 9, true)],
      [mk('spades', 9, true)],
      [mk('hearts', 9, true)],
      [mk('diamonds', 9, true)],
      [mk('clubs', 11, true)],
    ],
  };
  expect(hasConstructiveMoves(foundationRescue), 'detects constructive Foundation -> Tableau pull');
  const pullHint = findHint(foundationRescue);
  expect(
    pullHint !== null && pullHint.from?.zone === 'foundation' && pullHint.to?.zone === 'tableau',
    'findHint suggests constructive Foundation -> Tableau rescue'
  );
});

runTest('Daily Challenge streaks, monthly medals, and next missed daily date compute accurately', () => {
  const streakActive = computeDailyChallengeStreak(
    ['2026-12-20', '2026-12-21', '2026-12-23', '2026-12-24', '2026-12-25'],
    '2026-12-25'
  );
  expect(streakActive.current === 3 && streakActive.best === 3, 'counts consecutive streak ending today');

  const streakAliveYesterday = computeDailyChallengeStreak(
    ['2026-12-22', '2026-12-23', '2026-12-24'],
    '2026-12-25'
  );
  expect(streakAliveYesterday.current === 3 && streakAliveYesterday.best === 3, 'keeps streak alive if yesterday done');

  const streakBroken = computeDailyChallengeStreak(
    ['2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22'],
    '2026-12-25'
  );
  expect(streakBroken.current === 0 && streakBroken.best === 4, 'resets current streak when 2+ days missed while preserving best');

  // Impossible calendar dates must be rejected instead of rolling over into March
  const invalidDates = computeDailyChallengeStreak(
    ['2026-02-30', '2025-02-29', '2026-03-03'],
    '2026-03-03'
  );
  expect(invalidDates.current === 1 && invalidDates.best === 1, 'ignores impossible calendar dates');

  expect(getMonthlyMedal(9, 31).tier === 'none', '9 days = none');
  expect(getMonthlyMedal(10, 31).tier === 'bronze', '10 days = bronze');
  expect(getMonthlyMedal(20, 31).tier === 'silver', '20 days = silver');
  expect(getMonthlyMedal(31, 31).tier === 'gold', 'full month = gold');

  const nextMissed = findNextUncompletedDailyDate(
    ['2026-12-25', '2026-12-24'],
    '2026-12-25',
    '2026-12-25'
  );
  expect(nextMissed === '2026-12-23', `next missed daily is 2026-12-23 (got ${nextMissed})`);
});

runTest('Safe Auto-Foundation stacks Aces, 2s, +2 from min, and blocks overstacking', () => {
  const mk = (suit: Card['suit'], rank: Card['rank'], faceUp = true): Card => ({
    id: `${suit}-${rank}`,
    suit,
    rank,
    color: suit === 'hearts' || suit === 'diamonds' ? 'red' : 'black',
    faceUp,
  });
  const pileUpTo = (suit: Card['suit'], maxRank: number): Card[] =>
    Array.from({ length: maxRank }, (_, i) => mk(suit, (i + 1) as Card['rank']));

  // 1. Aces and 2s are ALWAYS safe when legally playable (even if all other foundations are empty)
  expect(
    isSafeAutoFoundation(mk('spades', 1), [[], [], [], []]),
    'Ace is always safe'
  );
  expect(
    isSafeAutoFoundation(mk('hearts', 2), [[], pileUpTo('hearts', 1), [], []]),
    '2 is always safe when its Ace is on foundation'
  );
  expect(
    !isSafeAutoFoundation(mk('hearts', 2), [[], [], [], []]),
    '2 is rejected if its Ace is not on foundation yet'
  );

  // 2. +1 from opposite-color min is always safe even if same-color partner lags at 0
  const oppReady = [pileUpTo('spades', 5), pileUpTo('hearts', 5), pileUpTo('clubs', 5), []];
  expect(
    isSafeAutoFoundation(mk('hearts', 6), oppReady),
    '6♥ is safe when both black 5s are on foundations (oppMin + 1)'
  );

  // 3. +2 from min index is safe when partner >= rank - 3 (including rank <= allMin + 2)
  const allMin3 = [
    pileUpTo('spades', 3),
    pileUpTo('hearts', 4),
    pileUpTo('clubs', 3),
    pileUpTo('diamonds', 3),
  ];
  expect(
    isSafeAutoFoundation(mk('hearts', 5), allMin3),
    '5♥ is safe at allMin(3) + 2'
  );
  expect(
    !isSafeAutoFoundation(mk('hearts', 6), [
      pileUpTo('spades', 3),
      pileUpTo('hearts', 5),
      pileUpTo('clubs', 3),
      pileUpTo('diamonds', 4),
    ]),
    '6♥ is NOT safe at oppMin(3) + 3 (prevents overstacking)'
  );

  // 4. Exact sharp boundary: oppMin = rank - 2 with partner = rank - 3 is safe, partner = rank - 4 is NOT
  const sharpSafe = [
    pileUpTo('spades', 3),
    pileUpTo('hearts', 4),
    pileUpTo('clubs', 3),
    pileUpTo('diamonds', 2),
  ];
  expect(
    isSafeAutoFoundation(mk('hearts', 5), sharpSafe),
    '5♥ is safe when oppMin=3 and partner ♦=2 (♦3 can go straight home)'
  );
  const overstackTrap = [
    pileUpTo('spades', 3),
    pileUpTo('hearts', 4),
    pileUpTo('clubs', 3),
    pileUpTo('diamonds', 1),
  ];
  expect(
    !isSafeAutoFoundation(mk('hearts', 5), overstackTrap),
    '5♥ is NOT safe when oppMin=3 and partner ♦=1 ([♦2 hidden, ♠4, ♦3] could need 5♥)'
  );

  // 5. findSafeAutoFoundationMove picks lowest rank first and prefers Tableau over Waste on ties
  const board: GameState = {
    ...dealKlondike({ seed: 1, drawMode: 1, dealType: 'standard' }),
    stock: [],
    waste: [mk('clubs', 1)],
    foundations: [pileUpTo('spades', 1), [], [], []],
    tableau: [
      [mk('spades', 2)],
      [mk('hearts', 1)],
      [],
      [],
      [],
      [],
      [],
    ],
  };
  const firstPick = findSafeAutoFoundationMove(board);
  expect(
    firstPick !== null && firstPick.card.id === 'hearts-1' && firstPick.from.zone === 'tableau',
    'prefers lowest rank (Ace) and Tableau over Waste on tie'
  );

  // 6. Draw-3 Waste parity guard: NEVER auto-stack Waste in Draw 3 when stock/waste has > 1 card
  const draw3WasteBoard: GameState = {
    ...board,
    drawMode: 3,
    stock: [mk('diamonds', 9, false), mk('clubs', 8, false), mk('hearts', 5, false)],
    waste: [mk('spades', 8, true), mk('clubs', 1, true)],
    tableau: [[], [], [], [], [], [], []],
  };
  expect(
    findSafeAutoFoundationMove(draw3WasteBoard) === null,
    'skips Waste auto-stack in Draw 3 to preserve mod-3 stock parity'
  );

  // Draw-3 Tableau cards STILL auto-stack safely, and sole remaining Waste card (empty stock) is safe too
  const draw3TableauBoard: GameState = {
    ...draw3WasteBoard,
    tableau: [[mk('hearts', 1)], [], [], [], [], [], []],
  };
  const d3TabPick = findSafeAutoFoundationMove(draw3TableauBoard);
  expect(
    d3TabPick !== null && d3TabPick.card.id === 'hearts-1' && d3TabPick.from.zone === 'tableau',
    'Draw 3 still auto-stacks safe Tableau cards'
  );
  const draw3LastWasteBoard: GameState = {
    ...draw3WasteBoard,
    stock: [],
    waste: [mk('clubs', 1, true)],
  };
  const d3LastWastePick = findSafeAutoFoundationMove(draw3LastWasteBoard);
  expect(
    d3LastWastePick !== null && d3LastWastePick.card.id === 'clubs-1' && d3LastWastePick.from.zone === 'waste',
    'Draw 3 auto-stacks Waste when it is the sole remaining stock/waste card'
  );

  // 7. Auto-stack cascade ONLY arms when the player sends a card to a Foundation
  expect(
    shouldArmAutoFoundationCascade({ zone: 'tableau', index: 0, cardIndex: 0 }, { zone: 'foundation', index: 0 }),
    'Tableau -> Foundation arms auto-stack cascade'
  );
  expect(
    shouldArmAutoFoundationCascade({ zone: 'waste' }, { zone: 'foundation', index: 1 }),
    'Waste -> Foundation arms auto-stack cascade'
  );
  expect(
    !shouldArmAutoFoundationCascade({ zone: 'tableau', index: 0, cardIndex: 0 }, { zone: 'tableau', index: 1 }),
    'Tableau -> Tableau does NOT arm auto-stack cascade'
  );
  expect(
    !shouldArmAutoFoundationCascade({ zone: 'waste' }, { zone: 'tableau', index: 2 }),
    'Waste -> Tableau does NOT arm auto-stack cascade'
  );
  expect(
    !shouldArmAutoFoundationCascade({ zone: 'foundation', index: 0 }, { zone: 'tableau', index: 2 }),
    'Foundation -> Tableau pull does NOT arm auto-stack cascade'
  );
  expect(
    !shouldArmAutoFoundationCascade({ zone: 'foundation', index: 0 }, { zone: 'foundation', index: 1 }),
    'Foundation -> Foundation reshuffle does NOT arm auto-stack cascade'
  );

  // End-to-end cascade after player taps an Ace: Ace goes first, then safe follow-ups drain, unsafe card stays put
  const cascadeStart: GameState = {
    ...dealKlondike({ seed: 2, drawMode: 1, dealType: 'standard' }),
    stock: [],
    waste: [mk('spades', 2)],
    foundations: [[], [], [], []],
    tableau: [
      [mk('spades', 1)],
      [mk('hearts', 1)],
      [mk('spades', 3)], // unsafe while red Aces/2s aren't stacked (oppMin = 0, rank 3 > 0 + 2)
      [],
      [],
      [],
      [],
    ],
  };
  const tapFrom = { zone: 'tableau' as const, index: 0, cardIndex: 0 };
  const tapTo = findSmartMoveForLocation(cascadeStart, tapFrom)!;
  expect(shouldArmAutoFoundationCascade(tapFrom, tapTo), 'tapping Ace arms cascade');
  let cur = executeMove(cascadeStart, tapFrom, tapTo)!;
  const cascadedIds: string[] = [];
  let nextSafe = findSafeAutoFoundationMove(cur);
  while (nextSafe) {
    cascadedIds.push(nextSafe.card.id);
    cur = executeMove(cur, nextSafe.from, nextSafe.to)!;
    nextSafe = findSafeAutoFoundationMove(cur);
  }
  expect(
    cascadedIds.join(',') === 'hearts-1,spades-2',
    `expected hearts-1,spades-2 cascade (got ${cascadedIds.join(',')})`
  );
  expect(
    cur.tableau[2].length === 1 && cur.tableau[2][0].id === 'spades-3',
    'unsafe 3♠ stays on tableau instead of overstacking'
  );
});

runTest('Smart-Tap moves a base King (and its stack) to another open column and cycles across open columns', () => {
  const mk = (suit: Card['suit'], rank: Card['rank'], faceUp = true): Card => ({
    id: `${suit}-${rank}`,
    suit,
    rank,
    color: suit === 'hearts' || suit === 'diamonds' ? 'red' : 'black',
    faceUp,
  });

  // Base King+Queen stack in col 2, open columns at 0, 4, and 6
  const base: GameState = {
    ...dealKlondike({ seed: 12, drawMode: 1, dealType: 'standard' }),
    stock: [],
    waste: [],
    foundations: [[], [], [], []],
    tableau: [
      [],
      [mk('clubs', 7)],
      [mk('spades', 13), mk('hearts', 12)],
      [mk('diamonds', 9)],
      [],
      [mk('clubs', 5)],
      [],
    ],
  };

  // First tap at col 2 moves the whole K+Q stack to the next open column to the right (col 4)
  const dest1 = findSmartMoveForLocation(base, { zone: 'tableau', index: 2, cardIndex: 0 });
  expect(dest1?.zone === 'tableau' && dest1.index === 4, 'base King stack moves from col 2 to col 4');
  const after1 = executeMove(base, { zone: 'tableau', index: 2, cardIndex: 0 }, dest1!)!;
  expect(after1.tableau[2].length === 0 && after1.tableau[4].length === 2, 'full K+Q stack moved to col 4');

  // Second tap cycles forward to col 6
  const dest2 = findSmartMoveForLocation(after1, { zone: 'tableau', index: 4, cardIndex: 0 });
  expect(dest2?.zone === 'tableau' && dest2.index === 6, 'base King stack cycles from col 4 to col 6');
  const after2 = executeMove(after1, { zone: 'tableau', index: 4, cardIndex: 0 }, dest2!)!;

  // Third tap wraps around to col 0
  const dest3 = findSmartMoveForLocation(after2, { zone: 'tableau', index: 6, cardIndex: 0 });
  expect(dest3?.zone === 'tableau' && dest3.index === 0, 'base King stack wraps from col 6 to col 0');

  // Returns null when no other open column exists
  const fullBoard: GameState = {
    ...base,
    tableau: [
      [mk('clubs', 2)],
      [mk('clubs', 7)],
      [mk('spades', 13), mk('hearts', 12)],
      [mk('diamonds', 9)],
      [mk('hearts', 4)],
      [mk('clubs', 5)],
      [mk('diamonds', 6)],
    ],
  };
  expect(
    findSmartMoveForLocation(fullBoard, { zone: 'tableau', index: 2, cardIndex: 0 }) === null,
    'base King returns null when no other empty column exists'
  );

  // Lone base King still prefers Foundation over an empty column if Queen of same suit is on Foundation
  const spadesToQueen = Array.from({ length: 12 }, (_, i) => mk('spades', (i + 1) as Card['rank']));
  const foundationReady: GameState = {
    ...base,
    foundations: [spadesToQueen, [], [], []],
    tableau: [[], [mk('clubs', 7)], [mk('spades', 13)], [mk('diamonds', 9)], [], [mk('clubs', 5)], []],
  };
  const fDest = findSmartMoveForLocation(foundationReady, { zone: 'tableau', index: 2, cardIndex: 0 });
  expect(fDest?.zone === 'foundation' && fDest.index === 0, 'lone base King still prefers Foundation when legal');
});

// Execute all tests
let passed = 0;
for (const s of suites) {
  s.fn();
  passed++;
  console.log(`✔ ${s.name}`);
}
console.log(`\nAll ${passed}/${suites.length} Klondike engine suites passed.`);
