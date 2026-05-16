import { FACTORY_UNLOCK_THRESHOLD } from "./config.ts";
import { decimal, maxDecimal, safeDecimal, safeInteger, safeNumber, zero } from "./math.ts";
import type { GameState, ThemeName, UnlockState } from "./types.ts";
import { achievedMilestones } from "./formulas.ts";

type PartialGameState = Partial<Omit<GameState, "unlocked">> & {
  unlocked?: Partial<UnlockState>;
};

function safeTheme(value: unknown): ThemeName {
  return value === "industrial" ? "industrial" : "classic";
}

export function createInitialState(now = Date.now()): GameState {
  return {
    coins: zero(),
    lifetimeCoins: zero(),
    lifetimeBestCoins: zero(),
    workers: 1,
    factories: 0,
    upgradeLevel: 1,
    milestones: 0,
    prestigePoints: zero(),
    relics: zero(),
    lastSavedAt: now,
    theme: "classic",
    themeAutoSwitched: false,
    unlocked: {
      prestige: false,
      relics: false,
      factories: false
    }
  };
}

export function coerceGameState(state: PartialGameState, now = Date.now()): GameState {
  const lifetimeCoins = maxDecimal(safeDecimal(state.lifetimeCoins), 0);
  const lifetimeBestCoins = maxDecimal(safeDecimal(state.lifetimeBestCoins), lifetimeCoins);
  const lastSavedAt = safeNumber(state.lastSavedAt, now);

  return {
    coins: maxDecimal(safeDecimal(state.coins), 0),
    lifetimeCoins,
    lifetimeBestCoins,
    workers: safeInteger(state.workers, 1),
    factories: safeInteger(state.factories),
    upgradeLevel: safeInteger(state.upgradeLevel, 1, 1),
    milestones: safeInteger(state.milestones),
    prestigePoints: maxDecimal(safeDecimal(state.prestigePoints), 0),
    relics: maxDecimal(safeDecimal(state.relics), 0),
    lastSavedAt,
    theme: safeTheme(state.theme),
    themeAutoSwitched: Boolean(state.themeAutoSwitched),
    unlocked: {
      prestige: Boolean(state.unlocked?.prestige),
      relics: Boolean(state.unlocked?.relics),
      factories: Boolean(state.unlocked?.factories)
    }
  };
}

export function cloneState(state: GameState): GameState {
  const safe = coerceGameState(state);
  return {
    ...safe,
    coins: decimal(safe.coins),
    lifetimeCoins: decimal(safe.lifetimeCoins),
    lifetimeBestCoins: decimal(safe.lifetimeBestCoins),
    factories: safe.factories,
    prestigePoints: decimal(safe.prestigePoints),
    relics: decimal(safe.relics),
    unlocked: { ...safe.unlocked }
  };
}

export function refreshProgression(state: PartialGameState): GameState {
  const safe = coerceGameState(state);
  const lifetimeBestCoins = maxDecimal(safe.lifetimeBestCoins, safe.lifetimeCoins);
  const milestones = Math.max(safe.milestones, achievedMilestones(lifetimeBestCoins));
  const factoriesUnlocked = safe.unlocked.factories || lifetimeBestCoins.gte(FACTORY_UNLOCK_THRESHOLD);
  const shouldAutoSwitchTheme = factoriesUnlocked && !safe.themeAutoSwitched;
  return {
    ...safe,
    lifetimeBestCoins,
    milestones,
    theme: shouldAutoSwitchTheme ? "industrial" : safe.theme,
    themeAutoSwitched: safe.themeAutoSwitched || shouldAutoSwitchTheme,
    unlocked: {
      prestige: safe.unlocked.prestige || lifetimeBestCoins.gte("1e5") || milestones >= 1,
      relics: safe.unlocked.relics || safe.prestigePoints.gte(25),
      factories: factoriesUnlocked
    }
  };
}

export function mergePreservedProgress(next: GameState, previous: GameState): GameState {
  const safeNext = coerceGameState(next);
  const safePrevious = coerceGameState(previous);
  return {
    ...safeNext,
    milestones: Math.max(safeNext.milestones, safePrevious.milestones),
    lifetimeBestCoins: maxDecimal(safeNext.lifetimeBestCoins, safePrevious.lifetimeBestCoins),
    prestigePoints: maxDecimal(safeNext.prestigePoints, safePrevious.prestigePoints),
    relics: maxDecimal(safeNext.relics, safePrevious.relics),
    unlocked: {
      prestige: safeNext.unlocked.prestige || safePrevious.unlocked.prestige,
      relics: safeNext.unlocked.relics || safePrevious.unlocked.relics,
      factories: safeNext.unlocked.factories || safePrevious.unlocked.factories
    }
  };
}
