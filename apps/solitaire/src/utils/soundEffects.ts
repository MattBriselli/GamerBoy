import { Platform } from 'react-native';

export type CardSoundId =
  | 'slide'
  | 'flip'
  | 'foundation'
  | 'invalid'
  | 'deal'
  | 'victory';

interface MinimalAudioPlayer {
  volume: number;
  play: () => void;
  seekTo: (
    seconds: number,
    toleranceMillisBefore?: number,
    toleranceMillisAfter?: number
  ) => Promise<void> | void;
  remove?: () => void;
}

interface ExpoAudioModule {
  createAudioPlayer: (
    source: number,
    options?: {
      keepAudioSessionActive?: boolean;
      allowsExternalPlayback?: boolean;
    }
  ) => MinimalAudioPlayer;
  setAudioModeAsync: (mode: {
    playsInSilentMode?: boolean;
    interruptionMode?: 'mixWithOthers' | 'doNotMix' | 'duckOthers' | 'doNotMixPersistent';
    allowsRecording?: boolean;
    shouldPlayInBackground?: boolean;
    allowsBackgroundRecording?: boolean;
  }) => Promise<void>;
}

const SOUND_SOURCES: Record<CardSoundId, number> = {
  slide: require('../../assets/sounds/card-slide.wav') as number,
  flip: require('../../assets/sounds/card-flip.wav') as number,
  foundation: require('../../assets/sounds/card-foundation.wav') as number,
  invalid: require('../../assets/sounds/card-invalid.wav') as number,
  deal: require('../../assets/sounds/deal-riffle.wav') as number,
  victory: require('../../assets/sounds/victory-chime.wav') as number,
};

const SOUND_VOLUMES: Record<CardSoundId, number> = {
  slide: 0.42,
  flip: 0.45,
  foundation: 0.48,
  invalid: 0.36,
  deal: 0.44,
  victory: 0.52,
};

let audioModulePromise: Promise<ExpoAudioModule | null> | null = null;
let audioModuleMissing = false;
let audioModeConfigured = false;
const players = new Map<CardSoundId, MinimalAudioPlayer>();
const lastPlayedAt = new Map<CardSoundId, number>();
const playTokens = new Map<CardSoundId, number>();

async function loadAudioModule(): Promise<ExpoAudioModule | null> {
  if (audioModuleMissing || Platform.OS === 'web') return null;
  if (audioModulePromise) return audioModulePromise;

  audioModulePromise = (async () => {
    try {
      const mod = (await import('expo-audio')) as unknown as ExpoAudioModule;
      if (!mod || typeof mod.createAudioPlayer !== 'function') {
        audioModuleMissing = true;
        return null;
      }
      return mod;
    } catch {
      // Native module absent (e.g. older binary via OTA or test runtime)
      audioModuleMissing = true;
      return null;
    }
  })();

  return audioModulePromise;
}

async function ensureAudioModeConfigured(mod: ExpoAudioModule): Promise<void> {
  if (audioModeConfigured || typeof mod.setAudioModeAsync !== 'function') return;
  try {
    await mod.setAudioModeAsync({
      // Respect the iOS Silent Switch / Android silent ringer
      playsInSilentMode: false,
      // Never pause or duck Spotify, Apple Music, Podcasts, or PiP video
      interruptionMode: 'mixWithOthers',
      allowsRecording: false,
      shouldPlayInBackground: false,
      allowsBackgroundRecording: false,
    });
    audioModeConfigured = true;
  } catch {
    // Transient AVAudioSession error (e.g. phone call/Siri handoff): retry on next play
  }
}

function getOrCreatePlayer(
  mod: ExpoAudioModule,
  id: CardSoundId
): MinimalAudioPlayer | null {
  const existing = players.get(id);
  if (existing) return existing;
  try {
    const player = mod.createAudioPlayer(SOUND_SOURCES[id], {
      keepAudioSessionActive: true,
      allowsExternalPlayback: false,
    });
    player.volume = SOUND_VOLUMES[id];
    players.set(id, player);
    return player;
  } catch {
    return null;
  }
}

/**
 * Configures the iOS/Android ambient mixWithOthers audio session immediately
 * (even if sound effects are muted, so AdMob/app never switches iOS into .soloAmbient)
 * and preloads the tiny card players when sound effects are enabled.
 */
export function warmCardSounds(enabled: boolean): void {
  if (Platform.OS === 'web' || audioModuleMissing) return;
  void (async () => {
    const mod = await loadAudioModule();
    if (!mod) return;
    await ensureAudioModeConfigured(mod);
    if (!enabled) return;
    for (const id of Object.keys(SOUND_SOURCES) as CardSoundId[]) {
      getOrCreatePlayer(mod, id);
    }
  })();
}

/**
 * Releases preloaded native audio players when the user turns sound effects off.
 */
export function releaseCardSounds(): void {
  for (const player of players.values()) {
    try {
      player.remove?.();
    } catch {
      // Non-fatal
    }
  }
  players.clear();
  playTokens.clear();
}

/**
 * Plays a crisp, tactile card sound effect while respecting silent mode,
 * user sound preference, and background audio from other apps.
 */
export function playCardSound(id: CardSoundId, enabled: boolean): void {
  if (!enabled || Platform.OS === 'web' || audioModuleMissing) return;

  // Throttle rapid repeats (e.g. fast auto-complete cascade) to prevent audio stutter
  const now = Date.now();
  const minGapMs = id === 'foundation' || id === 'slide' ? 48 : 80;
  const prev = lastPlayedAt.get(id) ?? 0;
  if (now - prev < minGapMs) return;
  lastPlayedAt.set(id, now);

  const token = (playTokens.get(id) ?? 0) + 1;
  playTokens.set(id, token);

  void (async () => {
    const mod = await loadAudioModule();
    if (!mod) return;
    await ensureAudioModeConfigured(mod);
    if (playTokens.get(id) !== token) return;

    try {
      const player = getOrCreatePlayer(mod, id);
      if (!player) return;
      // Zero tolerance prevents iOS AVPlayer from staying at EOF on short (<100ms) clips
      await Promise.resolve(player.seekTo(0, 0, 0));
      if (playTokens.get(id) !== token) return;
      player.play();
    } catch {
      // Non-fatal audio playback failure
    }
  })();
}
