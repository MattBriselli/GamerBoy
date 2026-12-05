import {
  generatePlayerId,
  generateStudioHandle,
  isValidPlayerId,
  isValidStudioHandle,
} from './handleGenerator';
import { loadRawJson, saveJson } from './storage';

const IDENTITY_STORAGE_KEY = '@gamerboy_player_identity_v1';

export interface PlayerIdentity {
  playerId: string;
  handle: string;
  createdAt: string;
}

/**
 * Loads the player's local anonymous GamerBoy identity, or creates one
 * on first boot with a generated studio handle (`AdjectiveNoun##`).
 */
export async function loadOrCreatePlayerIdentity(): Promise<PlayerIdentity> {
  const existing = await loadRawJson<PlayerIdentity>(IDENTITY_STORAGE_KEY);
  if (
    existing &&
    typeof existing.playerId === 'string' &&
    typeof existing.handle === 'string' &&
    isValidPlayerId(existing.playerId) &&
    isValidStudioHandle(existing.handle)
  ) {
    return existing;
  }

  const fresh: PlayerIdentity = {
    playerId:
      existing && typeof existing.playerId === 'string' && isValidPlayerId(existing.playerId)
        ? existing.playerId
        : generatePlayerId(),
    handle: generateStudioHandle(),
    createdAt: new Date().toISOString(),
  };

  await saveJson(IDENTITY_STORAGE_KEY, fresh);
  return fresh;
}

/**
 * Rerolls the player's generated studio handle while preserving their
 * anonymous playerId so leaderboard history and champion badges stay intact.
 */
export async function rerollPlayerHandle(
  current?: PlayerIdentity
): Promise<PlayerIdentity> {
  const base = current ?? (await loadOrCreatePlayerIdentity());
  const next: PlayerIdentity = {
    ...base,
    handle: generateStudioHandle(base.handle),
  };
  await saveJson(IDENTITY_STORAGE_KEY, next);
  return next;
}
