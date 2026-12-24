import AsyncStorage from '@react-native-async-storage/async-storage';

export async function loadJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return fallback;
    const parsed: unknown = JSON.parse(raw);
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      Array.isArray(parsed) ||
      !fallback ||
      typeof fallback !== 'object' ||
      Array.isArray(fallback)
    ) {
      return fallback;
    }
    const merged: Record<string, unknown> = {
      ...(fallback as Record<string, unknown>),
    };
    const parsedObj = parsed as Record<string, unknown>;
    for (const k of Object.keys(parsedObj)) {
      const incoming = parsedObj[k];
      const base = merged[k];
      // Prevent null/undefined or mismatched-array corruption from crashing callers
      if (incoming === undefined) continue;
      if (base !== null && base !== undefined && incoming === null) continue;
      if (Array.isArray(base) && !Array.isArray(incoming)) continue;
      merged[k] = incoming;
    }
    return merged as T;
  } catch {
    return fallback;
  }
}

export async function loadRawJson<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function saveJson<T>(key: string, value: T | null): Promise<void> {
  try {
    if (value === null) {
      await AsyncStorage.removeItem(key);
      return;
    }
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage write errors
  }
}
