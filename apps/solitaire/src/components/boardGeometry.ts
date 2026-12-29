import { Card, GameSnapshot } from '../engine/types';

export interface BoardMetrics {
  boardWidth: number;
  cardWidth: number;
  cardHeight: number;
  colGap: number;
  topPadding: number;
  sectionGap: number;
  tableauTop: number;
  availableTableauHeight: number;
  wasteGap: number;
  wasteBaseX: number;
  wasteFanStep: number;
  slotRadius: number;
  leftHanded: boolean;
  stockCol: number;
  wasteCol: number;
  wasteFanDir: 1 | -1;
  foundationCol: (fIdx: number) => number;
  colX: (col: number) => number;
}

export interface CardBoardPose {
  x: number;
  y: number;
  faceUp: boolean;
  zone: 'stock' | 'waste' | 'foundation' | 'tableau';
  pileIndex: number;
  zOrder: number;
}

export function computeBoardMetrics(
  width: number,
  height: number,
  leftHanded: boolean = false
): BoardMetrics {
  const horizontalPad = 10;
  const usableWidth = Math.min(540, Math.max(300, width)) - horizontalPad * 2;
  const colGap = usableWidth > 440 ? 8 : 5;
  const cardWidth = Math.floor((usableWidth - colGap * 6) / 7);
  const cardHeight = Math.round(cardWidth * 1.42);
  const topPadding = 8;
  const sectionGap = Math.max(12, Math.round(cardHeight * 0.18));
  const tableauTop = topPadding + cardHeight + sectionGap;
  const availableTableauHeight = Math.max(
    cardHeight,
    height - tableauTop - 10
  );
  const wasteFanStep = Math.round(cardWidth * 0.28);
  // Center the 3-card Draw-3 waste fan cleanly inside the 2-column span between Stock and
  // Foundations so Stock and the active Waste card have generous separation (~18-26px) to
  // prevent fat-fingering Stock when tapping Waste.
  const wasteSpan = cardWidth * 2 + colGap * 3;
  const maxWasteFanWidth = cardWidth + wasteFanStep * 2;
  const wasteGap = Math.max(colGap, Math.floor((wasteSpan - maxWasteFanWidth) / 2));
  const slotRadius = Math.max(6, Math.round(cardWidth * 0.12));
  const colX = (col: number) => col * (cardWidth + colGap);
  const stockCol = leftHanded ? 6 : 0;
  const wasteCol = leftHanded ? 5 : 1;
  const wasteFanDir: 1 | -1 = leftHanded ? -1 : 1;
  const stockX = colX(stockCol);
  const wasteBaseX = leftHanded
    ? stockX - wasteGap - cardWidth
    : stockX + cardWidth + wasteGap;
  const foundationCol = (fIdx: number) => (leftHanded ? fIdx : 3 + fIdx);

  return {
    boardWidth: cardWidth * 7 + colGap * 6,
    cardWidth,
    cardHeight,
    colGap,
    topPadding,
    sectionGap,
    tableauTop,
    availableTableauHeight,
    wasteGap,
    wasteBaseX,
    wasteFanStep,
    slotRadius,
    leftHanded,
    stockCol,
    wasteCol,
    wasteFanDir,
    foundationCol,
    colX,
  };
}

export function computeColumnOffsets(pile: Card[], m: BoardMetrics): number[] {
  if (pile.length <= 1) return [0];

  const defaultDown = Math.max(8, Math.round(m.cardHeight * 0.14));
  const defaultUp = Math.max(20, Math.round(m.cardHeight * 0.31));

  let downCount = 0;
  let upCount = 0;
  for (let i = 0; i < pile.length - 1; i++) {
    if (pile[i].faceUp) upCount++;
    else downCount++;
  }

  const needed = downCount * defaultDown + upCount * defaultUp + m.cardHeight;
  let scale = 1;
  if (needed > m.availableTableauHeight && needed > m.cardHeight) {
    scale = (m.availableTableauHeight - m.cardHeight) / (needed - m.cardHeight);
  }

  let stepDown = Math.max(5, Math.floor(defaultDown * scale));
  let stepUp = Math.max(14, Math.floor(defaultUp * scale));

  // If hard floors still exceed available vertical space (e.g., 19-card stack on short viewports),
  // compress proportionally so the bottom playable card never slides behind BottomToolbar
  const maxStackTravel = Math.max(0, m.availableTableauHeight - m.cardHeight);
  const flooredTravel = downCount * stepDown + upCount * stepUp;
  if (flooredTravel > maxStackTravel && flooredTravel > 0) {
    const tightScale = maxStackTravel / flooredTravel;
    stepDown = Math.max(2, Math.floor(stepDown * tightScale));
    stepUp = Math.max(7, Math.floor(stepUp * tightScale));
  }

  const offsets: number[] = [0];
  let acc = 0;
  for (let i = 0; i < pile.length - 1; i++) {
    acc += pile[i].faceUp ? stepUp : stepDown;
    offsets.push(acc);
  }
  return offsets;
}

/**
 * Computes the exact resting (x, y) board coordinate for every card in a GameSnapshot.
 */
export function computeAllCardPoses(
  state: GameSnapshot,
  drawMode: 1 | 3,
  m: BoardMetrics
): Map<string, CardBoardPose> {
  const poses = new Map<string, CardBoardPose>();

  // 1. Stock (col 0 right-handed, col 6 left-handed)
  const stockX = m.colX(m.stockCol);
  state.stock.forEach((card, idx) => {
    poses.set(card.id, {
      x: stockX,
      y: m.topPadding,
      faceUp: card.faceUp,
      zone: 'stock',
      pileIndex: 0,
      zOrder: idx,
    });
  });

  // 2. Waste (col 1 fanning right, or col 5 fanning left)
  const visibleCount =
    drawMode === 3
      ? Math.min(3, state.waste.length)
      : Math.min(1, state.waste.length);
  const firstVisibleIdx = state.waste.length - visibleCount;

  state.waste.forEach((card, idx) => {
    const fanSlot = idx < firstVisibleIdx ? 0 : idx - firstVisibleIdx;
    poses.set(card.id, {
      x: m.wasteBaseX + fanSlot * m.wasteFanStep * m.wasteFanDir,
      y: m.topPadding,
      faceUp: card.faceUp,
      zone: 'waste',
      pileIndex: 0,
      zOrder: 10 + idx,
    });
  });

  // 3. Foundations (cols 3..6 right-handed, cols 0..3 left-handed)
  state.foundations.forEach((pile, fIdx) => {
    const fx = m.colX(m.foundationCol(fIdx));
    pile.forEach((card, idx) => {
      poses.set(card.id, {
        x: fx,
        y: m.topPadding,
        faceUp: card.faceUp,
        zone: 'foundation',
        pileIndex: fIdx,
        zOrder: 40 + idx,
      });
    });
  });

  // 4. Tableau (cols 0..6)
  state.tableau.forEach((pile, colIdx) => {
    const tx = m.colX(colIdx);
    const offsets = computeColumnOffsets(pile, m);
    pile.forEach((card, cIdx) => {
      poses.set(card.id, {
        x: tx,
        y: m.tableauTop + (offsets[cIdx] ?? 0),
        faceUp: card.faceUp,
        zone: 'tableau',
        pileIndex: colIdx,
        zOrder: 100 + cIdx,
      });
    });
  });

  return poses;
}
