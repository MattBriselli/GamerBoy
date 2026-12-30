import { cloneCard, createOrderedDeck } from '@gamerboy/card-kit/deck';
import { RANK_LABEL, SUIT_SYMBOL } from '@gamerboy/card-kit/types';
import { randomSeed, shuffleWithSeed } from '@gamerboy/core/prng';
import {
  Card,
  DealType,
  DrawMode,
  GameSnapshot,
  GameState,
  PileLocation,
} from './types';

export { cloneCard, createOrderedDeck };

export function cloneSnapshot(snap: GameSnapshot): GameSnapshot {
  return {
    stock: snap.stock.map(cloneCard),
    waste: snap.waste.map(cloneCard),
    foundations: snap.foundations.map((pile) => pile.map(cloneCard)),
    tableau: snap.tableau.map((pile) => pile.map(cloneCard)),
    score: snap.score,
    moves: snap.moves,
    recycleCount: snap.recycleCount,
  };
}

export interface DealOptions {
  seed: number;
  drawMode: DrawMode;
  dealType: DealType;
  dailyDate?: string;
}

/**
 * Deals a 52-card Klondike Solitaire board from a deterministic seed.
 * Array end (pile[pile.length - 1]) is the TOP card of every pile.
 */
export function dealKlondike({
  seed,
  drawMode,
  dealType,
  dailyDate,
}: DealOptions): GameState {
  const shuffled = shuffleWithSeed(createOrderedDeck(), seed);
  const tableau: Card[][] = Array.from({ length: 7 }, () => []);
  let cursor = 0;

  // Classic Klondike triangle deal: col i gets i+1 cards, top card faceUp
  for (let col = 0; col < 7; col++) {
    for (let row = 0; row <= col; row++) {
      const card = { ...shuffled[cursor++], faceUp: row === col };
      tableau[col].push(card);
    }
  }

  // Remaining 24 cards form the stock (face down)
  const stock = shuffled.slice(cursor).map((c) => ({ ...c, faceUp: false }));

  return {
    seed,
    drawMode,
    dealType,
    dailyDate,
    stock,
    waste: [],
    foundations: [[], [], [], []],
    tableau,
    score: 0,
    moves: 0,
    recycleCount: 0,
    elapsedSeconds: 0,
    isWon: false,
    history: [],
  };
}

const MAX_UNDO_HISTORY = 500;

function findPreferredFoundationIndex(
  card: Card,
  foundations: Card[][],
  prettyStack: boolean = false
): number | null {
  // 1. Prefer matching non-empty foundation (required for rank > 1)
  for (let f = 0; f < 4; f++) {
    if (foundations[f].length > 0 && canMoveToFoundation(card, foundations[f])) {
      return f;
    }
  }
  // 2. When Pretty Stack is enabled, alternate Aces by color (default Red / Black / Red / Black,
  //    or Black / Red / Black / Red if slot 0 already holds a Black Ace from a manual drag or mid-game toggle)
  if (prettyStack && card.rank === 1) {
    const slot0IsBlack = foundations[0].length > 0 && foundations[0][0].color === 'black';
    const useEvenSlots = slot0IsBlack ? card.color === 'black' : card.color === 'red';
    const preferredSlots = useEvenSlots ? [0, 2] : [1, 3];
    for (const f of preferredSlots) {
      if (foundations[f].length === 0 && canMoveToFoundation(card, foundations[f])) {
        return f;
      }
    }
  }
  // 3. Default (and fallback): fill the first empty foundation slot left-to-right
  for (let f = 0; f < 4; f++) {
    if (foundations[f].length === 0 && canMoveToFoundation(card, foundations[f])) {
      return f;
    }
  }
  return null;
}

export function isGameWon(foundations: Card[][]): boolean {
  return foundations.every((pile) => pile.length === 13);
}

export function canMoveToFoundation(card: Card, foundationPile: Card[]): boolean {
  if (foundationPile.length === 0) {
    return card.rank === 1;
  }
  const top = foundationPile[foundationPile.length - 1];
  return top.suit === card.suit && card.rank === top.rank + 1;
}

export function canMoveToTableau(bottomCard: Card, tableauPile: Card[]): boolean {
  if (tableauPile.length === 0) {
    return bottomCard.rank === 13; // Only Kings on empty columns
  }
  const top = tableauPile[tableauPile.length - 1];
  if (!top.faceUp) return false;
  return top.color !== bottomCard.color && bottomCard.rank === top.rank - 1;
}

/**
 * Extracts the card(s) that would move from `from`, or null if invalid/unplayable.
 */
export function getMovingCards(state: GameSnapshot, from: PileLocation): Card[] | null {
  if (from.zone === 'waste') {
    if (state.waste.length === 0) return null;
    return [state.waste[state.waste.length - 1]];
  }
  if (from.zone === 'foundation') {
    const idx = from.index ?? -1;
    const pile = state.foundations[idx];
    if (!pile || pile.length === 0) return null;
    return [pile[pile.length - 1]];
  }
  if (from.zone === 'tableau') {
    const col = from.index ?? -1;
    const pile = state.tableau[col];
    if (!pile || pile.length === 0) return null;
    const startIdx = from.cardIndex ?? pile.length - 1;
    if (startIdx < 0 || startIdx >= pile.length) return null;
    const slice = pile.slice(startIdx);
    if (!slice[0].faceUp) return null;
    // Verify valid alternating descending stack
    for (let i = 1; i < slice.length; i++) {
      if (
        !slice[i].faceUp ||
        slice[i].color === slice[i - 1].color ||
        slice[i].rank !== slice[i - 1].rank - 1
      ) {
        return null;
      }
    }
    return slice;
  }
  return null;
}

export function isValidMove(
  state: GameSnapshot,
  from: PileLocation,
  to: PileLocation
): boolean {
  if (from.zone === to.zone && from.index === to.index) return false;
  const moving = getMovingCards(state, from);
  if (!moving || moving.length === 0) return false;

  if (to.zone === 'foundation') {
    if (moving.length !== 1) return false;
    const idx = to.index ?? -1;
    const targetPile = state.foundations[idx];
    if (!targetPile) return false;
    return canMoveToFoundation(moving[0], targetPile);
  }

  if (to.zone === 'tableau') {
    const col = to.index ?? -1;
    const targetPile = state.tableau[col];
    if (!targetPile) return false;
    return canMoveToTableau(moving[0], targetPile);
  }

  return false;
}

/**
 * Draws 1 or 3 cards from Stock to Waste, or recycles Waste back to Stock.
 */
export function drawOrRecycleStock(state: GameState): GameState {
  if (state.isWon) return state;
  if (state.stock.length === 0 && state.waste.length === 0) return state;

  const prevSnapshot = cloneSnapshot(state);
  const next = cloneSnapshot(state);

  if (next.stock.length > 0) {
    const count = Math.min(state.drawMode, next.stock.length);
    for (let i = 0; i < count; i++) {
      const card = next.stock.pop()!;
      card.faceUp = true;
      next.waste.push(card);
    }
    next.moves += 1;
  } else {
    // Recycle waste back into stock in reverse so original order is preserved
    while (next.waste.length > 0) {
      const card = next.waste.pop()!;
      card.faceUp = false;
      next.stock.push(card);
    }
    next.recycleCount += 1;
    next.moves += 1;
    // Standard Klondike recycle penalty
    if (state.drawMode === 1 && next.recycleCount >= 1) {
      next.score = Math.max(0, next.score - 20);
    } else if (state.drawMode === 3 && next.recycleCount >= 3) {
      next.score = Math.max(0, next.score - 20);
    }
  }

  return {
    ...state,
    ...next,
    history: [...state.history.slice(-(MAX_UNDO_HISTORY - 1)), prevSnapshot],
  };
}

/**
 * Executes a validated move from `from` to `to`, updating score, flipping newly exposed
 * tableau cards, and appending the prior state to `history` for Unlimited Undo.
 */
export function executeMove(
  state: GameState,
  from: PileLocation,
  to: PileLocation
): GameState | null {
  if (state.isWon) return null;
  if (!isValidMove(state, from, to)) return null;

  const prevSnapshot = cloneSnapshot(state);
  const next = cloneSnapshot(state);

  let moving: Card[] = [];

  if (from.zone === 'waste') {
    moving = [next.waste.pop()!];
  } else if (from.zone === 'foundation') {
    moving = [next.foundations[from.index!].pop()!];
  } else if (from.zone === 'tableau') {
    const pile = next.tableau[from.index!];
    const startIdx = from.cardIndex ?? pile.length - 1;
    moving = pile.splice(startIdx);
    // Flip newly exposed card if face-down
    if (pile.length > 0 && !pile[pile.length - 1].faceUp) {
      pile[pile.length - 1].faceUp = true;
      next.score += 5;
    }
  }

  // Relocating a base King (or base King-led stack) from one empty/open column to
  // another empty column, or moving a solo Ace between open foundation slots, is purely
  // cosmetic reorganization and should not cost a move.
  const isFreeKingRelocation =
    from.zone === 'tableau' &&
    to.zone === 'tableau' &&
    from.index !== undefined &&
    to.index !== undefined &&
    from.index !== to.index &&
    (from.cardIndex ?? state.tableau[from.index].length - 1) === 0 &&
    state.tableau[to.index].length === 0 &&
    moving[0].rank === 13;

  const isFreeAceRelocation =
    from.zone === 'foundation' &&
    to.zone === 'foundation' &&
    from.index !== undefined &&
    to.index !== undefined &&
    from.index !== to.index &&
    state.foundations[from.index].length === 1 &&
    state.foundations[to.index].length === 0 &&
    moving[0].rank === 1;

  if (to.zone === 'foundation') {
    next.foundations[to.index!].push(moving[0]);
    if (from.zone === 'waste' || from.zone === 'tableau') {
      next.score += 10;
    }
  } else if (to.zone === 'tableau') {
    next.tableau[to.index!].push(...moving);
    if (from.zone === 'waste') {
      next.score += 5;
    } else if (from.zone === 'foundation') {
      next.score = Math.max(0, next.score - 15);
    }
  }

  if (!isFreeKingRelocation && !isFreeAceRelocation) {
    next.moves += 1;
  }
  const won = isGameWon(next.foundations);

  return {
    ...state,
    ...next,
    isWon: won,
    history: [...state.history.slice(-(MAX_UNDO_HISTORY - 1)), prevSnapshot],
  };
}

/**
 * Unlimited Undo: restores the most recent snapshot while keeping elapsed timer.
 */
export function undoMove(state: GameState): GameState {
  if (state.history.length === 0) return state;
  const history = state.history.slice(0, -1);
  const previous = cloneSnapshot(state.history[state.history.length - 1]);

  return {
    ...state,
    ...previous,
    isWon: isGameWon(previous.foundations),
    history,
  };
}

/**
 * Smart Tap-to-Move: finds the best legal destination when a player taps a card or stack.
 * Priority:
 *  1. Foundation (if single card from waste or tableau)
 *  2. Non-empty Tableau column
 *  3. Empty Tableau column (for Kings — including base Kings, moving as far left as possible)
 */
export function findSmartMoveForLocation(
  state: GameSnapshot,
  from: PileLocation,
  prettyStack: boolean = false
): PileLocation | null {
  const moving = getMovingCards(state, from);
  if (!moving || moving.length === 0) return null;

  // 1. Try Foundation if moving a single card from waste or tableau
  if (moving.length === 1 && from.zone !== 'foundation') {
    const fIdx = findPreferredFoundationIndex(moving[0], state.foundations, prettyStack);
    if (fIdx !== null) {
      return { zone: 'foundation', index: fIdx };
    }
  }

  // 2. Try non-empty Tableau columns
  for (let col = 0; col < 7; col++) {
    if (from.zone === 'tableau' && from.index === col) continue;
    if (state.tableau[col].length > 0 && canMoveToTableau(moving[0], state.tableau[col])) {
      return { zone: 'tableau', index: col };
    }
  }

  // 3. Try empty Tableau column (for Kings) — always place as far left as possible
  // (excluding the King's current column).
  for (let col = 0; col < 7; col++) {
    if (from.zone === 'tableau' && from.index === col) continue;
    if (state.tableau[col].length === 0 && canMoveToTableau(moving[0], state.tableau[col])) {
      return { zone: 'tableau', index: col };
    }
  }

  return null;
}

export interface HintSuggestion {
  from?: PileLocation;
  to?: PileLocation;
  description: string;
}

/**
 * Simulates one full pass through remaining Stock + Waste (respecting Draw 1 / Draw 3
 * cadence) and returns all cards that can appear on top of Waste during a full cycle.
 */
function getReachableWasteCards(state: GameSnapshot, drawMode: DrawMode): Card[] {
  const reachable: Card[] = [];
  const seenIds = new Set<string>();

  const record = (card: Card | undefined) => {
    if (card && !seenIds.has(card.id)) {
      seenIds.add(card.id);
      reachable.push(card);
    }
  };

  let stock = state.stock.map(cloneCard);
  let waste = state.waste.map(cloneCard);
  record(waste[waste.length - 1]);

  if (stock.length === 0 && waste.length === 0) {
    return reachable;
  }

  // Up to 2 passes (rest of current pass + one recycled full pass)
  const maxSteps = stock.length + waste.length + 4;
  let recycles = 0;

  for (let step = 0; step < maxSteps; step++) {
    if (stock.length > 0) {
      const count = Math.min(drawMode, stock.length);
      for (let i = 0; i < count; i++) {
        const c = stock.pop()!;
        c.faceUp = true;
        waste.push(c);
      }
      record(waste[waste.length - 1]);
    } else if (waste.length > 0) {
      recycles += 1;
      if (recycles > 1) break;
      const recycled: Card[] = [];
      while (waste.length > 0) {
        const c = waste.pop()!;
        c.faceUp = false;
        recycled.push(c);
      }
      stock = recycled;
      waste = [];
    } else {
      break;
    }
  }

  return reachable;
}

function canAnyCardMoveToBoard(state: GameSnapshot, cards: Card[]): boolean {
  for (const card of cards) {
    if (findPreferredFoundationIndex(card, state.foundations) !== null) {
      return true;
    }
    for (let col = 0; col < 7; col++) {
      if (canMoveToTableau(card, state.tableau[col])) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Finds a constructive Foundation -> Tableau pull (only when a distinct consumer card
 * can immediately land on the pulled card to reveal a face-down card, free a column
 * for a waiting King, expose a Foundation play, or pull a card from reachable Waste).
 */
function findConstructiveFoundationPull(
  state: GameState,
  reachableWaste: Card[],
  hasWaitingKing: boolean
): { from: PileLocation; to: PileLocation; card: Card; targetCol: number } | null {
  const hasEmptyCol = state.tableau.some((p) => p.length === 0);

  for (let f = 0; f < 4; f++) {
    const fPile = state.foundations[f];
    if (fPile.length === 0) continue;
    const fCard = fPile[fPile.length - 1];
    // Pulling an Ace or 2 rarely unlocks a constructive lower-rank consumer
    if (fCard.rank <= 2) continue;

    for (let targetCol = 0; targetCol < 7; targetCol++) {
      if (!canMoveToTableau(fCard, state.tableau[targetCol])) continue;

      const wantedRank = fCard.rank - 1;
      const isConsumer = (c: Card) =>
        c.color !== fCard.color && c.rank === wantedRank;

      // Consumer reachable in Waste?
      if (reachableWaste.some(isConsumer)) {
        return {
          from: { zone: 'foundation', index: f },
          to: { zone: 'tableau', index: targetCol },
          card: fCard,
          targetCol,
        };
      }

      // Consumer on another Tableau column that reveals face-down, frees column for King, or frees a foundation play?
      for (let col = 0; col < 7; col++) {
        if (col === targetCol) continue;
        const pile = state.tableau[col];
        const firstFaceUpIdx = pile.findIndex((c) => c.faceUp);
        if (firstFaceUpIdx === -1) continue;

        const lead = pile[firstFaceUpIdx];
        const revealsFaceDown = firstFaceUpIdx > 0;
        const freesColForKing =
          !hasEmptyCol && firstFaceUpIdx === 0 && lead.rank !== 13 && hasWaitingKing;

        if ((revealsFaceDown || freesColForKing) && isConsumer(lead)) {
          return {
            from: { zone: 'foundation', index: f },
            to: { zone: 'tableau', index: targetCol },
            card: fCard,
            targetCol,
          };
        }

        // Partial tableau split exposing a Foundation-playable card
        for (let cIdx = Math.max(1, firstFaceUpIdx + 1); cIdx < pile.length; cIdx++) {
          if (!isConsumer(pile[cIdx])) continue;
          const exposed = pile[cIdx - 1];
          if (exposed.faceUp && findPreferredFoundationIndex(exposed, state.foundations) !== null) {
            return {
              from: { zone: 'foundation', index: f },
              to: { zone: 'tableau', index: targetCol },
              card: fCard,
              targetCol,
            };
          }
        }
      }
    }
  }

  return null;
}

const MAX_DEADLOCK_STATES = 320;

interface SearchNode {
  stock: Card[];
  waste: Card[];
  foundations: Card[][];
  tableau: Card[][];
}

interface BfsQueueItem {
  node: SearchNode;
  firstMove?: HintSuggestion;
}

function cloneSearchNode(node: SearchNode): SearchNode {
  return {
    stock: [...node.stock],
    waste: [...node.waste],
    foundations: node.foundations.map((p) => [...p]),
    tableau: node.tableau.map((p) => [...p]),
  };
}

function isSearchBoardCleared(node: SearchNode): boolean {
  return (
    node.stock.length === 0 &&
    node.waste.length === 0 &&
    node.tableau.every((p) => p.length === 0)
  );
}

/**
 * Canonical state key for visible-only deadlock BFS.
 * Sorts foundation tops and tableau columns so cosmetic column/slot permutations
 * (like moving a base King between empty columns) collapse to the same state.
 */
function canonicalSearchKey(node: SearchNode): string {
  const fKey = node.foundations
    .map((p) => (p.length > 0 ? p[p.length - 1].id : '_'))
    .sort()
    .join(',');
  const tKey = node.tableau
    .map((p) => p.map((c) => (c.faceUp ? c.id : '?')).join('.'))
    .sort()
    .join('|');
  const sKey = node.stock.map((c) => c.id).join('.');
  const wKey = node.waste.map((c) => c.id).join('.');
  return `${fKey}#${tKey}#${sKey}#${wKey}`;
}

/**
 * Fast O(1) check: does ANY immediate single tableau move reveal a face-down card right now?
 */
function hasImmediateFaceDownReveal(node: SearchNode): boolean {
  for (let col = 0; col < 7; col++) {
    const pile = node.tableau[col];
    const firstFaceUpIdx = pile.findIndex((c) => c.faceUp);
    if (firstFaceUpIdx <= 0) continue;

    // Single face-up top card -> Foundation reveals face-down card underneath
    if (firstFaceUpIdx === pile.length - 1) {
      if (findPreferredFoundationIndex(pile[firstFaceUpIdx], node.foundations) !== null) {
        return true;
      }
    }

    // Full face-up run -> another Tableau column reveals face-down card underneath
    const lead = pile[firstFaceUpIdx];
    for (let targetCol = 0; targetCol < 7; targetCol++) {
      if (targetCol === col) continue;
      if (canMoveToTableau(lead, node.tableau[targetCol])) {
        return true;
      }
    }
  }
  return false;
}

interface ConstructiveAnalysis {
  alive: boolean;
  firstMove?: HintSuggestion;
}

function analyzeConstructiveMoves(
  state: GameState,
  prettyStack: boolean = false
): ConstructiveAnalysis {
  if (state.isWon) return { alive: false };

  const root: SearchNode = {
    stock: state.stock,
    waste: state.waste,
    foundations: state.foundations,
    tableau: state.tableau,
  };

  if (isSearchBoardCleared(root)) return { alive: true };
  if (hasImmediateFaceDownReveal(root)) return { alive: true };

  const visited = new Set<string>([canonicalSearchKey(root)]);
  const queue: BfsQueueItem[] = [{ node: root }];
  let head = 0;

  const tryEnqueue = (
    next: SearchNode,
    firstMove?: HintSuggestion
  ): ConstructiveAnalysis | null => {
    if (isSearchBoardCleared(next)) return { alive: true, firstMove };
    const key = canonicalSearchKey(next);
    if (visited.has(key)) return null;
    visited.add(key);
    queue.push({ node: next, firstMove });
    return null;
  };

  while (head < queue.length) {
    if (visited.size >= MAX_DEADLOCK_STATES) {
      // Budget reached without proving deadlock -> conservatively assume alive
      return { alive: true };
    }

    const { node: cur, firstMove } = queue[head++];

    // 1. Tableau -> Tableau (full face-up run or partial split)
    for (let col = 0; col < 7; col++) {
      const pile = cur.tableau[col];
      if (pile.length === 0) continue;

      for (let startIdx = 0; startIdx < pile.length; startIdx++) {
        const lead = pile[startIdx];
        if (!lead.faceUp) continue;

        const revealsFaceDown = startIdx > 0 && !pile[startIdx - 1].faceUp;
        let usedEmptyTarget = false;

        for (let targetCol = 0; targetCol < 7; targetCol++) {
          if (targetCol === col) continue;
          const targetPile = cur.tableau[targetCol];
          if (!canMoveToTableau(lead, targetPile)) continue;

          // Skip cosmetic base-King -> empty-column shuffle (never unlocks anything)
          if (startIdx === 0 && targetPile.length === 0) continue;
          // Multiple empty columns are equivalent under canonical key
          if (targetPile.length === 0) {
            if (usedEmptyTarget) continue;
            usedEmptyTarget = true;
          }

          const stepMove: HintSuggestion | undefined =
            firstMove ?? {
              from: { zone: 'tableau', index: col, cardIndex: startIdx },
              to: { zone: 'tableau', index: targetCol },
              description: `Move ${RANK_LABEL[lead.rank]}${SUIT_SYMBOL[lead.suit]} to Column ${targetCol + 1}`,
            };

          if (revealsFaceDown) {
            return { alive: true, firstMove: stepMove };
          }

          const next = cloneSearchNode(cur);
          const moved = next.tableau[col].splice(startIdx);
          next.tableau[targetCol].push(...moved);
          const found = tryEnqueue(next, stepMove);
          if (found) return found;
        }
      }
    }

    // 2. Tableau top -> Foundation
    for (let col = 0; col < 7; col++) {
      const pile = cur.tableau[col];
      if (pile.length === 0) continue;
      const top = pile[pile.length - 1];
      if (!top.faceUp) continue;
      const fIdx = findPreferredFoundationIndex(top, cur.foundations, prettyStack);
      if (fIdx === null) continue;

      const stepMove: HintSuggestion | undefined =
        firstMove ?? {
          from: { zone: 'tableau', index: col, cardIndex: pile.length - 1 },
          to: { zone: 'foundation', index: fIdx },
          description: `Move ${RANK_LABEL[top.rank]}${SUIT_SYMBOL[top.suit]} to Foundation`,
        };

      if (pile.length >= 2 && !pile[pile.length - 2].faceUp) {
        return { alive: true, firstMove: stepMove };
      }

      const next = cloneSearchNode(cur);
      const popped = next.tableau[col].pop()!;
      next.foundations[fIdx].push(popped);
      const found = tryEnqueue(next, stepMove);
      if (found) return found;
    }

    // 3. Waste top -> Foundation and Tableau
    if (cur.waste.length > 0) {
      const topWaste = cur.waste[cur.waste.length - 1];

      const fIdx = findPreferredFoundationIndex(topWaste, cur.foundations, prettyStack);
      if (fIdx !== null) {
        const stepMove: HintSuggestion | undefined =
          firstMove ?? {
            from: { zone: 'waste' },
            to: { zone: 'foundation', index: fIdx },
            description: `Move ${RANK_LABEL[topWaste.rank]}${SUIT_SYMBOL[topWaste.suit]} from Waste to Foundation`,
          };
        const next = cloneSearchNode(cur);
        next.foundations[fIdx].push(next.waste.pop()!);
        const found = tryEnqueue(next, stepMove);
        if (found) return found;
      }

      let usedEmptyTarget = false;
      for (let targetCol = 0; targetCol < 7; targetCol++) {
        const targetPile = cur.tableau[targetCol];
        if (!canMoveToTableau(topWaste, targetPile)) continue;
        if (targetPile.length === 0) {
          if (usedEmptyTarget) continue;
          usedEmptyTarget = true;
        }
        const stepMove: HintSuggestion | undefined =
          firstMove ?? {
            from: { zone: 'waste' },
            to: { zone: 'tableau', index: targetCol },
            description: `Play ${RANK_LABEL[topWaste.rank]}${SUIT_SYMBOL[topWaste.suit]} from Waste to Column ${targetCol + 1}`,
          };
        const next = cloneSearchNode(cur);
        next.tableau[targetCol].push(next.waste.pop()!);
        const found = tryEnqueue(next, stepMove);
        if (found) return found;
      }
    }

    // 4. Stock draw or Waste recycle (exact Draw 1 / Draw 3 parity)
    if (cur.stock.length > 0 || cur.waste.length > 0) {
      const isDraw = cur.stock.length > 0;
      const stepMove: HintSuggestion | undefined =
        firstMove ?? {
          from: { zone: 'stock' },
          description: isDraw
            ? 'Tap the Stock deck to draw more cards'
            : 'Tap the empty Stock slot to recycle the Waste pile',
        };
      const next = cloneSearchNode(cur);
      if (isDraw) {
        const count = Math.min(state.drawMode, next.stock.length);
        for (let i = 0; i < count; i++) {
          const c = next.stock.pop()!;
          next.waste.push({ ...c, faceUp: true });
        }
      } else {
        while (next.waste.length > 0) {
          const c = next.waste.pop()!;
          next.stock.push({ ...c, faceUp: false });
        }
      }
      const found = tryEnqueue(next, stepMove);
      if (found) return found;
    }

    // 5. Foundation -> Tableau pull (only rank >= 3 can ever host a lower-rank consumer)
    for (let f = 0; f < 4; f++) {
      const fPile = cur.foundations[f];
      if (fPile.length === 0) continue;
      const top = fPile[fPile.length - 1];
      if (top.rank <= 2) continue;

      let usedEmptyTarget = false;
      for (let targetCol = 0; targetCol < 7; targetCol++) {
        const targetPile = cur.tableau[targetCol];
        if (!canMoveToTableau(top, targetPile)) continue;
        if (targetPile.length === 0) {
          if (usedEmptyTarget) continue;
          usedEmptyTarget = true;
        }
        const stepMove: HintSuggestion | undefined =
          firstMove ?? {
            from: { zone: 'foundation', index: f },
            to: { zone: 'tableau', index: targetCol },
            description: `Pull ${RANK_LABEL[top.rank]}${SUIT_SYMBOL[top.suit]} from Foundation to Column ${targetCol + 1}`,
          };
        const next = cloneSearchNode(cur);
        next.tableau[targetCol].push(next.foundations[f].pop()!);
        const found = tryEnqueue(next, stepMove);
        if (found) return found;
      }
    }
  }

  return { alive: false };
}

/**
 * Checks whether at least one viable line exists using ONLY visible information
 * (never peeking at face-down cards).
 *
 * Uses an O(1) fast path for immediate hidden-card reveals, falling back to a bounded
 * visible-only BFS (up to 320 unique canonical states). Returns `true` the instant any
 * reachable line either reveals a face-down card or clears the board, or if the search
 * budget is reached (guaranteeing zero false positives). Returns `false` early as soon
 * as all remaining legal moves—including fraught dead-end waste/foundation plays—are
 * proven to terminate without ever revealing a hidden card or winning.
 */
export function hasConstructiveMoves(state: GameState): boolean {
  return analyzeConstructiveMoves(state).alive;
}

/**
 * Finds a constructive hint for the player (avoids lateral shuffling between
 * identical-rank parents unless it uncovers a face-down card, frees an empty column
 * for a King, or exposes a Foundation play). Returns null if the deal is deadlocked.
 */
export function findHint(
  state: GameState,
  prettyStack: boolean = false
): HintSuggestion | null {
  if (state.isWon) return null;
  const analysis = analyzeConstructiveMoves(state, prettyStack);
  if (!analysis.alive) return null;

  // 1. Top of Waste -> Foundation
  if (state.waste.length > 0) {
    const wasteCard = state.waste[state.waste.length - 1];
    const fIdx = findPreferredFoundationIndex(wasteCard, state.foundations, prettyStack);
    if (fIdx !== null) {
      return {
        from: { zone: 'waste' },
        to: { zone: 'foundation', index: fIdx },
        description: `Move ${RANK_LABEL[wasteCard.rank]}${SUIT_SYMBOL[wasteCard.suit]} from Waste to Foundation`,
      };
    }
  }

  // 2. Top of Tableau -> Foundation
  for (let col = 0; col < 7; col++) {
    const pile = state.tableau[col];
    if (pile.length === 0) continue;
    const topCard = pile[pile.length - 1];
    const fIdx = findPreferredFoundationIndex(topCard, state.foundations, prettyStack);
    if (fIdx !== null) {
      return {
        from: { zone: 'tableau', index: col, cardIndex: pile.length - 1 },
        to: { zone: 'foundation', index: fIdx },
        description: `Move ${RANK_LABEL[topCard.rank]}${SUIT_SYMBOL[topCard.suit]} to Foundation`,
      };
    }
  }

  const reachableWaste = getReachableWasteCards(state, state.drawMode);
  const hasWaitingKing =
    reachableWaste.some((c) => c.rank === 13) ||
    state.tableau.some((p) =>
      p.some((c, idx) => c.faceUp && c.rank === 13 && idx > 0)
    );
  const hasEmptyCol = state.tableau.some((p) => p.length === 0);

  // 3a. Tableau stack -> Tableau that reveals a face-down card (highest priority tableau move)
  for (let col = 0; col < 7; col++) {
    const pile = state.tableau[col];
    const firstFaceUpIdx = pile.findIndex((c) => c.faceUp);
    if (firstFaceUpIdx <= 0) continue;

    const bottomMoving = pile[firstFaceUpIdx];
    for (let targetCol = 0; targetCol < 7; targetCol++) {
      if (targetCol === col) continue;
      if (canMoveToTableau(bottomMoving, state.tableau[targetCol])) {
        return {
          from: { zone: 'tableau', index: col, cardIndex: firstFaceUpIdx },
          to: { zone: 'tableau', index: targetCol },
          description: `Move ${RANK_LABEL[bottomMoving.rank]}${SUIT_SYMBOL[bottomMoving.suit]} to Column ${targetCol + 1}`,
        };
      }
    }
  }

  // 3b. Tableau stack -> Tableau that frees a column for a waiting King (only when no column is already empty)
  if (hasWaitingKing && !hasEmptyCol) {
    for (let col = 0; col < 7; col++) {
      const pile = state.tableau[col];
      if (pile.length === 0 || !pile[0].faceUp || pile[0].rank === 13) continue;
      const bottomMoving = pile[0];
      for (let targetCol = 0; targetCol < 7; targetCol++) {
        if (targetCol === col) continue;
        if (canMoveToTableau(bottomMoving, state.tableau[targetCol])) {
          return {
            from: { zone: 'tableau', index: col, cardIndex: 0 },
            to: { zone: 'tableau', index: targetCol },
            description: `Move ${RANK_LABEL[bottomMoving.rank]}${SUIT_SYMBOL[bottomMoving.suit]} to free Column ${col + 1} for a King`,
          };
        }
      }
    }
  }

  // 4. Waste -> Tableau
  if (state.waste.length > 0) {
    const wasteCard = state.waste[state.waste.length - 1];
    for (let col = 0; col < 7; col++) {
      if (canMoveToTableau(wasteCard, state.tableau[col])) {
        return {
          from: { zone: 'waste' },
          to: { zone: 'tableau', index: col },
          description: `Play ${RANK_LABEL[wasteCard.rank]}${SUIT_SYMBOL[wasteCard.suit]} from Waste to Column ${col + 1}`,
        };
      }
    }
  }

  // 5. Partial Tableau split that exposes a card ready for Foundation
  for (let col = 0; col < 7; col++) {
    const pile = state.tableau[col];
    for (let cIdx = 1; cIdx < pile.length; cIdx++) {
      if (!pile[cIdx].faceUp || !pile[cIdx - 1].faceUp) continue;
      const exposedCard = pile[cIdx - 1];
      if (findPreferredFoundationIndex(exposedCard, state.foundations) === null) {
        continue;
      }
      const movingLead = pile[cIdx];
      for (let targetCol = 0; targetCol < 7; targetCol++) {
        if (targetCol === col) continue;
        if (canMoveToTableau(movingLead, state.tableau[targetCol])) {
          return {
            from: { zone: 'tableau', index: col, cardIndex: cIdx },
            to: { zone: 'tableau', index: targetCol },
            description: `Move ${RANK_LABEL[movingLead.rank]}${SUIT_SYMBOL[movingLead.suit]} to free ${RANK_LABEL[exposedCard.rank]}${SUIT_SYMBOL[exposedCard.suit]}`,
          };
        }
      }
    }
  }

  // 6. Stock draw / recycle — ONLY if cycling actually reaches a playable card
  if (canAnyCardMoveToBoard(state, reachableWaste)) {
    if (state.stock.length > 0) {
      return {
        from: { zone: 'stock' },
        description: 'Tap the Stock deck to draw more cards',
      };
    }
    if (state.waste.length > 0) {
      return {
        from: { zone: 'stock' },
        description: 'Tap the empty Stock slot to recycle the Waste pile',
      };
    }
  }

  // 7. Lowest-priority constructive rescue: pull a Foundation card back to Tableau
  const foundationPull = findConstructiveFoundationPull(
    state,
    reachableWaste,
    hasWaitingKing
  );
  if (foundationPull) {
    return {
      from: foundationPull.from,
      to: foundationPull.to,
      description: `Pull ${RANK_LABEL[foundationPull.card.rank]}${SUIT_SYMBOL[foundationPull.card.suit]} from Foundation to Column ${foundationPull.targetCol + 1}`,
    };
  }

  // 8. Multi-step constructive fallback from BFS so Hint and deadlock detection never disagree
  if (analysis.firstMove) {
    return analysis.firstMove;
  }

  return null;
}

/**
 * Mathematically exact Safe Auto-Foundation predicate (Klondike / Horne's rule):
 * Returns true iff `card` is legally playable to its Foundation AND sending it there
 * can NEVER overstack or block a winning line:
 *  1. Aces & 2s (rank <= 2): always safe (nothing stacks on an Ace; only opposite-color
 *     Aces can stack on a 2, and Aces can always go straight to Foundation).
 *  2. rank <= oppMin + 1: both opposite-color (rank - 1) cards are already on Foundation,
 *     so no remaining card can legally sit on `card`.
 *  3. rank <= oppMin + 2 && partnerTop >= rank - 3 (includes rank <= allMin + 2):
 *     both opposite-color (rank - 1) cards can go straight to Foundation, and the same-color
 *     partner (rank - 2) card can also go straight to Foundation with nothing able to sit on it —
 *     so no stack headed by an opposite-color (rank - 1) can ever be trapped needing `card`.
 */
export function isSafeAutoFoundation(
  card: Card,
  foundations: GameSnapshot['foundations']
): boolean {
  if (findPreferredFoundationIndex(card, foundations) === null) {
    return false;
  }
  if (card.rank <= 2) return true;

  const tops: Record<Card['suit'], number> = {
    spades: 0,
    hearts: 0,
    clubs: 0,
    diamonds: 0,
  };
  for (const pile of foundations) {
    if (pile.length > 0) {
      const top = pile[pile.length - 1];
      tops[top.suit] = top.rank;
    }
  }

  const oppMin =
    card.color === 'red'
      ? Math.min(tops.spades, tops.clubs)
      : Math.min(tops.hearts, tops.diamonds);

  if (card.rank <= oppMin + 1) return true;

  const partnerSuit: Card['suit'] =
    card.suit === 'spades'
      ? 'clubs'
      : card.suit === 'clubs'
        ? 'spades'
        : card.suit === 'hearts'
          ? 'diamonds'
          : 'hearts';

  return card.rank <= oppMin + 2 && tops[partnerSuit] >= card.rank - 3;
}

export interface SafeAutoFoundationMove {
  from: PileLocation;
  to: PileLocation;
  card: Card;
}

/**
 * Returns true iff a player-initiated move should arm the safe auto-foundation
 * cascade — specifically, only when the player sends a card from Waste or Tableau
 * to a Foundation ("win pile"). Stock draws, Tableau moves, and pulls from a
 * Foundation do not arm auto-stack so cards never jump off the board unexpectedly.
 */
export function shouldArmAutoFoundationCascade(
  from: PileLocation,
  to: PileLocation
): boolean {
  return to.zone === 'foundation' && from.zone !== 'foundation';
}

/**
 * Finds the next mathematically safe Foundation move from exposed Tableau tops (all modes)
 * or Waste (Draw 1, or Draw 3 only when Waste holds the sole remaining stock/waste card).
 * In Draw 3 with multiple stock/waste cards, auto-removing from Waste shifts mod-3 parity
 * and can deadlock winnable deals, so Waste is intentionally left under player control.
 * Picks lowest rank first (preferring Tableau over Waste on ties to reveal hidden cards).
 */
export function findSafeAutoFoundationMove(
  state: GameState,
  prettyStack: boolean = false
): SafeAutoFoundationMove | null {
  if (state.isWon) return null;

  const candidates: (SafeAutoFoundationMove & { priority: number })[] = [];

  for (let col = 0; col < 7; col++) {
    const pile = state.tableau[col];
    if (pile.length === 0) continue;
    const card = pile[pile.length - 1];
    if (!card.faceUp) continue;
    const fIdx = findPreferredFoundationIndex(card, state.foundations, prettyStack);
    if (fIdx === null) continue;
    if (!isSafeAutoFoundation(card, state.foundations)) continue;
    candidates.push({
      from: { zone: 'tableau', index: col, cardIndex: pile.length - 1 },
      to: { zone: 'foundation', index: fIdx },
      card,
      priority: 0,
    });
  }

  const allowWasteAutoStack =
    state.drawMode === 1 ||
    (state.stock.length === 0 && state.waste.length === 1);

  if (allowWasteAutoStack && state.waste.length > 0) {
    const card = state.waste[state.waste.length - 1];
    if (card.faceUp) {
      const fIdx = findPreferredFoundationIndex(card, state.foundations, prettyStack);
      if (fIdx !== null && isSafeAutoFoundation(card, state.foundations)) {
        candidates.push({
          from: { zone: 'waste' },
          to: { zone: 'foundation', index: fIdx },
          card,
          priority: 1,
        });
      }
    }
  }

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => a.card.rank - b.card.rank || a.priority - b.priority);
  const { from, to, card } = candidates[0];
  return { from, to, card };
}

/**
 * Performs a single greedy step toward Auto-Complete (lowest-rank legal foundation move first,
 * otherwise drawing/recycling stock). Returns null if no greedy step exists.
 */
export function stepAutoComplete(
  state: GameState,
  prettyStack: boolean = false
): GameState | null {
  if (state.isWon) return null;

  // Gather all single-card foundation moves and pick lowest rank first so piles stay balanced
  const candidates: { from: PileLocation; to: PileLocation; rank: number }[] = [];

  if (state.waste.length > 0) {
    const c = state.waste[state.waste.length - 1];
    const fIdx = findPreferredFoundationIndex(c, state.foundations, prettyStack);
    if (fIdx !== null) {
      candidates.push({
        from: { zone: 'waste' },
        to: { zone: 'foundation', index: fIdx },
        rank: c.rank,
      });
    }
  }

  for (let col = 0; col < 7; col++) {
    const pile = state.tableau[col];
    if (pile.length === 0) continue;
    const c = pile[pile.length - 1];
    if (!c.faceUp) continue;
    const fIdx = findPreferredFoundationIndex(c, state.foundations, prettyStack);
    if (fIdx !== null) {
      candidates.push({
        from: { zone: 'tableau', index: col, cardIndex: pile.length - 1 },
        to: { zone: 'foundation', index: fIdx },
        rank: c.rank,
      });
    }
  }

  if (candidates.length > 0) {
    candidates.sort((a, b) => a.rank - b.rank);
    return executeMove(state, candidates[0].from, candidates[0].to);
  }

  if (state.stock.length > 0 || state.waste.length > 0) {
    return drawOrRecycleStock(state);
  }

  return null;
}

/**
 * Checks whether all hidden tableau cards are revealed AND greedy foundation stepping
 * cleanly finishes all 52 cards (prevents offering Auto-Complete if Draw-3 stock is deadlocked).
 */
export function canAutoComplete(state: GameState): boolean {
  if (state.isWon) return false;
  const allTableauRevealed = state.tableau.every((pile) => pile.every((c) => c.faceUp));
  if (!allTableauRevealed) return false;

  // Fast Path: no stock or waste cards left -> mathematically 100% auto-completable
  if (state.stock.length === 0 && state.waste.length === 0) {
    return true;
  }

  // Simulate greedy auto-complete up to 450 steps to confirm stock/waste won't deadlock
  let sim: GameState = {
    ...cloneSnapshot(state),
    seed: state.seed,
    drawMode: state.drawMode,
    dealType: state.dealType,
    elapsedSeconds: state.elapsedSeconds,
    isWon: false,
    history: [],
  };
  let foundationTotal = sim.foundations.reduce((sum, p) => sum + p.length, 0);
  let stepsSinceFoundationProgress = 0;

  for (let step = 0; step < 450; step++) {
    const next = stepAutoComplete({ ...sim, history: [] });
    if (!next) return false;
    if (next.isWon) return true;
    const newTotal = next.foundations.reduce((sum, p) => sum + p.length, 0);
    if (newTotal > foundationTotal) {
      foundationTotal = newTotal;
      stepsSinceFoundationProgress = 0;
    } else {
      stepsSinceFoundationProgress += 1;
      // If we cycled the entire stock+waste without advancing any foundation, stop
      if (stepsSinceFoundationProgress > next.stock.length + next.waste.length + 2) {
        return false;
      }
    }
    sim = { ...next, history: [] };
  }

  return false;
}

/**
 * Rewarded Power-Up: Reshuffles all remaining Stock & Waste cards into a fresh
 * Stock order without losing Tableau/Foundation progress (and pushes a snapshot
 * onto history so it remains undoable).
 */
export function rescueShuffleStock(state: GameState): GameState {
  if (state.isWon) return state;
  const combined = [...state.stock, ...state.waste];
  if (combined.length < 2) return state;

  const prevSnapshot = cloneSnapshot(state);
  const next = cloneSnapshot(state);
  const reshuffled = shuffleWithSeed(
    combined.map((c) => ({ ...c, faceUp: false })),
    randomSeed()
  );

  next.stock = reshuffled;
  next.waste = [];
  next.moves += 1;

  return {
    ...state,
    ...next,
    history: [...state.history.slice(-(MAX_UNDO_HISTORY - 1)), prevSnapshot],
  };
}
