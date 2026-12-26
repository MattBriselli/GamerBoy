import { Platform } from 'react-native';

export interface SoundDefinition {
  source: number;
  volume?: number;
  /** Minimum ms between consecutive triggers of this sound (default 80ms). */
  minGapMs?: number;
}

export interface SoundEngine<TId extends string> {
  /**
   * Configures the iOS/Android ambient mixWithOthers audio session immediately
   * (even when sounds are disabled, so ads/app never switch iOS to .soloAmbient)
   * and preloads players when enabled is true.
   */
  warm: (enabled: boolean) => void;
  /**
   * Plays a sound effect while respecting silent mode, user preference,
   * and background audio from other apps (Spotify, Podcasts, PiP).
   */
  play: (id: TId, enabled: boolean) => void;
  /** Releases all preloaded native audio players (e.g. when sounds are toggled off). */
  release: () => void;
}

interface MinimalAudioPlayer {
  volume: number;
  play: () => void;
  pause?: () => void;
  seekTo: (
    seconds: number,
    toleranceMillisBefore?: number,
    toleranceMillisAfter?: number
  ) => Promise<void> | void;
  remove?: () => void;
  release?: () => void;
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

let audioModulePromise: Promise<ExpoAudioModule | null> | null = null;
let audioModuleMissing = false;
let audioModeConfigured = false;
let audioModePromise: Promise<void> | null = null;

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
  if (audioModePromise) return audioModePromise;

  audioModePromise = (async () => {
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
    } finally {
      audioModePromise = null;
    }
  })();

  return audioModePromise;
}

/**
 * Creates a silent-safe, PiP/background-audio-friendly sound engine backed by `expo-audio`.
 * Safe no-op on web and on older native binaries delivered via OTA without `expo-audio`.
 */
export function createSoundEngine<TId extends string>(
  definitions: Record<TId, SoundDefinition>
): SoundEngine<TId> {
  const players = new Map<TId, MinimalAudioPlayer>();
  const lastPlayedAt = new Map<TId, number>();
  const playTokens = new Map<TId, number>();
  let releaseEpoch = 0;
  let nextPlayToken = 0;

  function getOrCreatePlayer(
    mod: ExpoAudioModule,
    id: TId
  ): MinimalAudioPlayer | null {
    const existing = players.get(id);
    if (existing) return existing;
    const def = definitions[id];
    if (!def) return null;
    try {
      const player = mod.createAudioPlayer(def.source, {
        keepAudioSessionActive: true,
        allowsExternalPlayback: false,
      });
      player.volume = def.volume ?? 0.45;
      players.set(id, player);
      return player;
    } catch {
      return null;
    }
  }

  function warm(enabled: boolean): void {
    if (Platform.OS === 'web' || audioModuleMissing) return;
    const epochAtStart = releaseEpoch;
    void (async () => {
      const mod = await loadAudioModule();
      if (!mod) return;
      await ensureAudioModeConfigured(mod);
      if (!enabled || releaseEpoch !== epochAtStart) return;
      for (const id of Object.keys(definitions) as TId[]) {
        if (releaseEpoch !== epochAtStart) return;
        getOrCreatePlayer(mod, id);
      }
    })();
  }

  function release(): void {
    releaseEpoch += 1;
    for (const player of players.values()) {
      try {
        player.pause?.();
      } catch {
        // Non-fatal
      }
      try {
        player.remove?.();
      } catch {
        // Non-fatal
      }
      try {
        player.release?.();
      } catch {
        // Non-fatal
      }
    }
    players.clear();
  }

  function play(id: TId, enabled: boolean): void {
    if (!enabled || Platform.OS === 'web' || audioModuleMissing) return;
    const def = definitions[id];
    if (!def) return;

    const now = Date.now();
    const minGapMs = def.minGapMs ?? 80;
    const prev = lastPlayedAt.get(id) ?? 0;
    if (now - prev < minGapMs) return;
    lastPlayedAt.set(id, now);

    const epochAtStart = releaseEpoch;
    const token = ++nextPlayToken;
    playTokens.set(id, token);

    void (async () => {
      const mod = await loadAudioModule();
      if (!mod) return;
      await ensureAudioModeConfigured(mod);
      if (releaseEpoch !== epochAtStart || playTokens.get(id) !== token) return;

      try {
        const player = getOrCreatePlayer(mod, id);
        if (!player) return;
        // Zero tolerance prevents iOS AVPlayer from staying at EOF on short (<100ms) clips
        await Promise.resolve(player.seekTo(0, 0, 0));
        if (releaseEpoch !== epochAtStart || playTokens.get(id) !== token) return;
        player.play();
      } catch {
        // Non-fatal audio playback failure
      }
    })();
  }

  return { warm, play, release };
}
