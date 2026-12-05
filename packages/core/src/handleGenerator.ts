export const STUDIO_HANDLE_REGEX = /^[A-Z][a-z]{2,14}[A-Z][a-z]{2,14}\d{2}$/;
export const PLAYER_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;

export const HANDLE_ADJECTIVES = [
  'Amber',
  'Azure',
  'Bold',
  'Breezy',
  'Bright',
  'Calm',
  'Clever',
  'Cobalt',
  'Coral',
  'Cosmic',
  'Crimson',
  'Dapper',
  'Emerald',
  'Golden',
  'Ivory',
  'Jade',
  'Jolly',
  'Keen',
  'Lucky',
  'Lunar',
  'Misty',
  'Neon',
  'Noble',
  'Onyx',
  'Plucky',
  'Royal',
  'Ruby',
  'Silver',
  'Solar',
  'Swift',
  'Velvet',
  'Vivid',
] as const;

export const HANDLE_NOUNS = [
  'Ace',
  'Badger',
  'Breeze',
  'Club',
  'Comet',
  'Crown',
  'Dealer',
  'Diamond',
  'Falcon',
  'Felt',
  'Finch',
  'Fox',
  'Gambit',
  'Heart',
  'Hawk',
  'Jack',
  'Joker',
  'King',
  'Knight',
  'Lynx',
  'Monarch',
  'Otter',
  'Owl',
  'Panda',
  'Pip',
  'Queen',
  'Rook',
  'Shuffle',
  'Spade',
  'Spark',
  'Tiger',
  'Wren',
] as const;

/**
 * Generates a friendly, non-offensive GamerBoy Studio Handle
 * in `AdjectiveNoun##` format (e.g. `VelvetAce42`).
 */
export function generateStudioHandle(
  previousHandle?: string,
  rng: () => number = Math.random
): string {
  for (let attempt = 0; attempt < 8; attempt++) {
    const adj = HANDLE_ADJECTIVES[Math.floor(rng() * HANDLE_ADJECTIVES.length)];
    const noun = HANDLE_NOUNS[Math.floor(rng() * HANDLE_NOUNS.length)];
    const num = 10 + Math.floor(rng() * 90);
    const candidate = `${adj}${noun}${num}`;
    if (candidate !== previousHandle) {
      return candidate;
    }
  }
  return `VelvetAce${10 + Math.floor(rng() * 90)}`;
}

export function isValidStudioHandle(handle: string): boolean {
  return STUDIO_HANDLE_REGEX.test(handle);
}

/**
 * Generates a random anonymous player ID (no PII, safe for leaderboards).
 */
export function generatePlayerId(rng: () => number = Math.random): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let out = 'gb_';
  for (let i = 0; i < 20; i++) {
    out += alphabet[Math.floor(rng() * alphabet.length)];
  }
  return out;
}

export function isValidPlayerId(id: string): boolean {
  return PLAYER_ID_REGEX.test(id);
}
