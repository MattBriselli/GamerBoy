import { createSoundEngine } from '@gamerboy/core';

export type CardSoundId =
  | 'slide'
  | 'flip'
  | 'foundation'
  | 'invalid'
  | 'deal'
  | 'victory';

const cardSoundEngine = createSoundEngine<CardSoundId>({
  slide: {
    source: require('../../assets/sounds/card-slide.wav') as number,
    volume: 0.42,
    minGapMs: 48,
  },
  flip: {
    source: require('../../assets/sounds/card-flip.wav') as number,
    volume: 0.45,
    minGapMs: 80,
  },
  foundation: {
    source: require('../../assets/sounds/card-foundation.wav') as number,
    volume: 0.48,
    minGapMs: 48,
  },
  invalid: {
    source: require('../../assets/sounds/card-invalid.wav') as number,
    volume: 0.36,
    minGapMs: 80,
  },
  deal: {
    source: require('../../assets/sounds/deal-riffle.wav') as number,
    volume: 0.44,
    minGapMs: 80,
  },
  victory: {
    source: require('../../assets/sounds/victory-chime.wav') as number,
    volume: 0.52,
    minGapMs: 80,
  },
});

export function warmCardSounds(enabled: boolean): void {
  cardSoundEngine.warm(enabled);
}

export function releaseCardSounds(): void {
  cardSoundEngine.release();
}

export function playCardSound(id: CardSoundId, enabled: boolean): void {
  cardSoundEngine.play(id, enabled);
}
