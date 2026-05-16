import { MILESTONE_THRESHOLDS } from "../game/config.ts";
import { maxDecimal, safeDecimal, safeInteger, safeNumber, toDecimalString } from "../game/math.ts";
import type { GameState, OfflineReward, ThemeName, UnlockState } from "../game/types.ts";
import { createInitialState, refreshProgression } from "../game/state.ts";
import { simulateOfflineProgress } from "../game/actions.ts";

export const SAVE_KEY = "antilog-save";
export const SAVE_BACKUP_KEY = "antilog-save-backup";
const LEGACY_SAVE_KEY = "antilog-idle-save-v1";
export const SAVE_VERSION = 2;

interface SaveRecord {
  [key: string]: unknown;
}

export interface SerializedGameState {
  saveVersion: number;
  economy: {
    coins: string;
    lifetimeCoins: string;
    workers: number;
    upgradeLevel: number;
  };
  prestige: {
    points: string;
    relics: string;
    jumpTiers: number;
  };
  unlocks: UnlockState;
  factories: {
    count: number;
  };
  stats: {
    lifetimeBestCoins: string;
    lastSavedAt: number;
  };
  settings: {
    theme: ThemeName;
    themeAutoSwitched: boolean;
  };
}

function asRecord(value: unknown): SaveRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as SaveRecord) : {};
}

function safeTheme(value: unknown): ThemeName {
  return value === "industrial" ? "industrial" : "classic";
}

function textToBase64(text: string): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(text, "utf8").toString("base64");
  }

  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

function base64ToText(value: string): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(value, "base64").toString("utf8");
  }

  const binary = atob(value);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function parseSaveText(saveText: string): unknown {
  const trimmed = saveText.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    return JSON.parse(base64ToText(trimmed));
  }
}

function encodeSave(save: SerializedGameState): string {
  return textToBase64(JSON.stringify(save));
}

function versionOf(save: SaveRecord): number {
  return safeInteger(save.saveVersion ?? save.version, 1, 1);
}

function buildGroupedSave(source: {
  saveVersion?: unknown;
  coins?: unknown;
  lifetimeCoins?: unknown;
  lifetimeBestCoins?: unknown;
  workers?: unknown;
  upgradeLevel?: unknown;
  jumpTiers?: unknown;
  prestigePoints?: unknown;
  relics?: unknown;
  lastSavedAt?: unknown;
  theme?: unknown;
  themeAutoSwitched?: unknown;
  unlocks?: Partial<UnlockState>;
  factories?: unknown;
}): SerializedGameState {
  const unlocks = source.unlocks ?? {};
  const factoriesUnlocked = Boolean(unlocks.factories);

  return {
    saveVersion: SAVE_VERSION,
    economy: {
      coins: toDecimalString(safeDecimal(source.coins)),
      lifetimeCoins: toDecimalString(safeDecimal(source.lifetimeCoins)),
      workers: safeInteger(source.workers, 1),
      upgradeLevel: safeInteger(source.upgradeLevel, 1, 1)
    },
    prestige: {
      points: toDecimalString(safeDecimal(source.prestigePoints)),
      relics: toDecimalString(safeDecimal(source.relics)),
      jumpTiers: safeInteger(source.jumpTiers)
    },
    unlocks: {
      prestige: Boolean(unlocks.prestige),
      relics: Boolean(unlocks.relics),
      factories: factoriesUnlocked
    },
    factories: {
      count: factoriesUnlocked ? safeInteger(source.factories) : 0
    },
    stats: {
      lifetimeBestCoins: toDecimalString(safeDecimal(source.lifetimeBestCoins ?? source.lifetimeCoins)),
      lastSavedAt: safeNumber(source.lastSavedAt, Date.now())
    },
    settings: {
      theme: safeTheme(source.theme),
      themeAutoSwitched: Boolean(source.themeAutoSwitched)
    }
  };
}

function migrateLegacySave(save: SaveRecord): SerializedGameState {
  const unlocks = asRecord(save.unlocked);
  return buildGroupedSave({
    saveVersion: save.version,
    coins: save.coins,
    lifetimeCoins: save.lifetimeCoins,
    lifetimeBestCoins: save.lifetimeBestCoins,
    workers: save.workers,
    factories: save.factories ?? 0,
    upgradeLevel: save.upgradeLevel,
    jumpTiers: save.milestones ?? save.jumpTiers,
    prestigePoints: save.prestigePoints,
    relics: save.relics,
    lastSavedAt: save.lastSavedAt,
    theme: save.theme,
    themeAutoSwitched: save.themeAutoSwitched,
    unlocks: {
      prestige: Boolean(unlocks.prestige),
      relics: Boolean(unlocks.relics),
      factories: Boolean(unlocks.factories)
    }
  });
}

export function migrateSaveData(input: unknown): SerializedGameState {
  const save = asRecord(input);
  const saveVersion = versionOf(save);
  if (saveVersion > SAVE_VERSION) {
    throw new Error(`Unsupported save version: ${saveVersion}`);
  }

  if (saveVersion < SAVE_VERSION || !save.economy) {
    return migrateLegacySave(save);
  }

  const economy = asRecord(save.economy);
  const prestige = asRecord(save.prestige);
  const unlocks = asRecord(save.unlocks);
  const factories = asRecord(save.factories);
  const stats = asRecord(save.stats);
  const settings = asRecord(save.settings);

  return buildGroupedSave({
    saveVersion: save.saveVersion,
    coins: economy.coins,
    lifetimeCoins: economy.lifetimeCoins,
    lifetimeBestCoins: stats.lifetimeBestCoins,
    workers: economy.workers,
    upgradeLevel: economy.upgradeLevel,
    jumpTiers: prestige.jumpTiers ?? prestige.milestones ?? save.milestones,
    prestigePoints: prestige.points ?? prestige.prestigePoints,
    relics: prestige.relics,
    lastSavedAt: stats.lastSavedAt,
    theme: settings.theme,
    themeAutoSwitched: settings.themeAutoSwitched,
    unlocks: {
      prestige: Boolean(unlocks.prestige),
      relics: Boolean(unlocks.relics),
      factories: Boolean(unlocks.factories)
    },
    factories: factories.count
  });
}

export function serializeGameState(state: GameState): SerializedGameState {
  const safe = refreshProgression(state);
  return buildGroupedSave({
    saveVersion: SAVE_VERSION,
    coins: safe.coins,
    lifetimeCoins: safe.lifetimeCoins,
    lifetimeBestCoins: safe.lifetimeBestCoins,
    workers: safe.workers,
    factories: safe.factories,
    upgradeLevel: safe.upgradeLevel,
    jumpTiers: safe.milestones,
    prestigePoints: safe.prestigePoints,
    relics: safe.relics,
    lastSavedAt: safe.lastSavedAt,
    theme: safe.theme,
    themeAutoSwitched: safe.themeAutoSwitched,
    unlocks: safe.unlocked
  });
}

export function exportGameState(state: GameState): string {
  return encodeSave(serializeGameState(state));
}

export function importGameState(saveText: string): GameState {
  return deserializeGameState(parseSaveText(saveText));
}

export function deserializeGameState(saveData: unknown): GameState {
  const save = migrateSaveData(saveData);
  const legacyMilestoneBest =
    save.prestige.jumpTiers > 0 ? MILESTONE_THRESHOLDS[Math.min(save.prestige.jumpTiers, MILESTONE_THRESHOLDS.length) - 1] : safeDecimal(0);
  const lifetimeCoins = safeDecimal(save.economy.lifetimeCoins);
  const lifetimeBestCoins = maxDecimal(safeDecimal(save.stats.lifetimeBestCoins ?? save.economy.lifetimeCoins), legacyMilestoneBest);

  return refreshProgression({
    coins: safeDecimal(save.economy.coins),
    lifetimeCoins,
    lifetimeBestCoins,
    workers: safeInteger(save.economy.workers, 1),
    factories: save.unlocks.factories ? safeInteger(save.factories.count) : 0,
    upgradeLevel: safeInteger(save.economy.upgradeLevel, 1, 1),
    milestones: safeInteger(save.prestige.jumpTiers),
    prestigePoints: safeDecimal(save.prestige.points),
    relics: safeDecimal(save.prestige.relics),
    lastSavedAt: safeNumber(save.stats.lastSavedAt, Date.now()),
    theme: safeTheme(save.settings.theme),
    themeAutoSwitched: Boolean(save.settings.themeAutoSwitched),
    unlocked: {
      prestige: Boolean(save.unlocks.prestige),
      relics: Boolean(save.unlocks.relics),
      factories: Boolean(save.unlocks.factories)
    }
  });
}

export function saveGameState(state: GameState, storage: Storage = localStorage): void {
  const previousSave = storage.getItem(SAVE_KEY) ?? storage.getItem(LEGACY_SAVE_KEY);
  if (previousSave) {
    storage.setItem(SAVE_BACKUP_KEY, previousSave);
  }
  storage.setItem(SAVE_KEY, exportGameState(state));
}

function loadFromRaw(raw: string, now: number): { state: GameState; offline: OfflineReward | null } {
  const restored = deserializeGameState(parseSaveText(raw));
  const simulated = simulateOfflineProgress(restored, now);
  return {
    state: simulated.state,
    offline: simulated.reward.seconds > 0 ? simulated.reward : null
  };
}

export function loadGameState(storage: Storage = localStorage, now = Date.now()): { state: GameState; offline: OfflineReward | null } {
  const raw = storage.getItem(SAVE_KEY) ?? storage.getItem(LEGACY_SAVE_KEY);
  if (!raw) {
    return { state: createInitialState(now), offline: null };
  }

  try {
    return loadFromRaw(raw, now);
  } catch {
    const backup = storage.getItem(SAVE_BACKUP_KEY);
    if (backup) {
      try {
        return loadFromRaw(backup, now);
      } catch {
        return { state: createInitialState(now), offline: null };
      }
    }
    return { state: createInitialState(now), offline: null };
  }
}

export function clearGameState(storage: Storage = localStorage): void {
  storage.removeItem(SAVE_KEY);
  storage.removeItem(SAVE_BACKUP_KEY);
  storage.removeItem(LEGACY_SAVE_KEY);
}
