import { AchievementStats, evaluateAchievements } from '../src/engine/achievements';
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
  findSmartMoveForLocation,
  rescueShuffleStock,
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

// Execute all tests
let passed = 0;
for (const s of suites) {
  s.fn();
  passed++;
  console.log(`✔ ${s.name}`);
}
console.log(`\nAll ${passed}/${suites.length} Klondike engine suites passed.`);
