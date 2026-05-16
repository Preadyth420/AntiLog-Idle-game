import { MAX_OFFLINE_SECONDS } from "./config.ts";
import { decimal, isPositive, maxDecimal, safeDecimal, safeNumber, zero } from "./math.ts";
import type { GameState, OfflineReward, PurchaseResult } from "./types.ts";
import { coinsPerSecond, factoryCost, factoryWorkerCost, offlineEfficiency, prestigeGain, upgradeCost, workerCost } from "./formulas.ts";
import { createInitialState, refreshProgression } from "./state.ts";
import type { ThemeName } from "./types.ts";

export function tick(state: GameState, deltaSeconds: number): GameState {
  const safe = refreshProgression(state);
  const safeDelta = safeNumber(deltaSeconds);
  if (safeDelta <= 0) {
    return safe;
  }

  const gain = safeDecimal(coinsPerSecond(safe).mul(safeDelta));
  const lifetimeCoins = safe.lifetimeCoins.plus(gain);
  return refreshProgression({
    ...safe,
    coins: safe.coins.plus(gain),
    lifetimeCoins,
    lifetimeBestCoins: maxDecimal(safe.lifetimeBestCoins, lifetimeCoins)
  });
}

export function buyWorker(state: GameState): PurchaseResult {
  const safe = refreshProgression(state);
  const cost = workerCost(safe.workers);
  if (safe.coins.lt(cost)) {
    return { state: safe, purchased: false };
  }

  return {
    purchased: true,
    state: refreshProgression({
      ...safe,
      coins: safe.coins.minus(cost),
      workers: safe.workers + 1
    })
  };
}

export function buyUpgrade(state: GameState): PurchaseResult {
  const safe = refreshProgression(state);
  const cost = upgradeCost(safe.upgradeLevel);
  if (safe.coins.lt(cost)) {
    return { state: safe, purchased: false };
  }

  return {
    purchased: true,
    state: refreshProgression({
      ...safe,
      coins: safe.coins.minus(cost),
      upgradeLevel: safe.upgradeLevel + 1
    })
  };
}

export function buyFactory(state: GameState): PurchaseResult {
  const safe = refreshProgression(state);
  if (!safe.unlocked.factories) {
    return { state: safe, purchased: false };
  }

  const cost = factoryCost(safe.factories);
  const requiredWorkers = factoryWorkerCost(safe.factories);
  if (safe.coins.lt(cost) || safe.workers < requiredWorkers) {
    return { state: safe, purchased: false };
  }

  return {
    purchased: true,
    state: refreshProgression({
      ...safe,
      coins: safe.coins.minus(cost),
      workers: safe.workers - requiredWorkers,
      factories: safe.factories + 1
    })
  };
}

export function setTheme(state: GameState, theme: ThemeName): GameState {
  const safe = refreshProgression(state);
  if (theme === "industrial" && !safe.unlocked.factories) {
    return safe;
  }

  return {
    ...safe,
    theme,
    themeAutoSwitched: true
  };
}

export function canPrestige(state: GameState): boolean {
  const safe = refreshProgression(state);
  return isPositive(prestigeGain(safe.lifetimeCoins));
}

export function performPrestige(state: GameState, now = Date.now()): PurchaseResult {
  const safe = refreshProgression(state);
  const gain = prestigeGain(safe.lifetimeCoins);
  if (!isPositive(gain)) {
    return { state: safe, purchased: false };
  }

  const relicGain = safe.unlocked.relics ? gain.div(25).floor() : zero();
  const next = createInitialState(now);

  return {
    purchased: true,
    state: refreshProgression({
      ...next,
      lifetimeBestCoins: safe.lifetimeBestCoins,
      milestones: safe.milestones,
      theme: safe.theme,
      themeAutoSwitched: safe.themeAutoSwitched,
      prestigePoints: safe.prestigePoints.plus(gain),
      relics: safe.relics.plus(relicGain),
      unlocked: {
        prestige: true,
        relics: safe.unlocked.relics || safe.prestigePoints.plus(gain).gte(25),
        factories: safe.unlocked.factories
      }
    })
  };
}

export function simulateOfflineProgress(state: GameState, now = Date.now()): { state: GameState; reward: OfflineReward } {
  const safe = refreshProgression(state);
  const safeNow = safeNumber(now, Date.now());
  const seconds = Math.min(MAX_OFFLINE_SECONDS, Math.max(0, Math.floor((safeNow - safe.lastSavedAt) / 1000)));
  const efficiency = safeNumber(offlineEfficiency(safe.milestones), 0);
  const coins = safeDecimal(coinsPerSecond(safe).mul(seconds).mul(efficiency));
  const lifetimeCoins = safe.lifetimeCoins.plus(coins);

  return {
    reward: { seconds, efficiency, coins },
    state: refreshProgression({
      ...safe,
      coins: safe.coins.plus(coins),
      lifetimeCoins,
      lifetimeBestCoins: maxDecimal(safe.lifetimeBestCoins, lifetimeCoins),
      lastSavedAt: safeNow
    })
  };
}

export function setLastSavedAt(state: GameState, now = Date.now()): GameState {
  return {
    ...refreshProgression(state),
    lastSavedAt: safeNumber(now, Date.now())
  };
}

export function grantCoinsForTest(state: GameState, amount: string): GameState {
  const safe = refreshProgression(state);
  const gain = safeDecimal(decimal(amount));
  const lifetimeCoins = safe.lifetimeCoins.plus(gain);
  return refreshProgression({
    ...safe,
    coins: safe.coins.plus(gain),
    lifetimeCoins,
    lifetimeBestCoins: maxDecimal(safe.lifetimeBestCoins, lifetimeCoins)
  });
}
