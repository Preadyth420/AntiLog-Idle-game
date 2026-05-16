import {
  BASE_OFFLINE_EFFICIENCY,
  BASE_WORKER_POWER,
  FACTORY_BASE_COST,
  FACTORY_BASE_WORKER_COST,
  FACTORY_COST_GROWTH,
  FACTORY_WORKER_COST_GROWTH,
  MILESTONE_THRESHOLDS,
  PRESTIGE_REQUIREMENT,
  PRODUCTION_SOFTCAP,
  PRODUCTION_SOFTCAP_ROOT
} from "./config.ts";
import { decimal, maxDecimal, safeDecimal, safeInteger, safeNumber, type DecimalSource, type DecimalValue, one, zero } from "./math.ts";
import type { GameState } from "./types.ts";

export interface PrestigeFloorProgress {
  currentFloor: DecimalValue;
  nextFloor: DecimalValue;
  currentThreshold: DecimalValue;
  nextThreshold: DecimalValue;
  remaining: DecimalValue;
  progress: number;
}

export function workerPower(upgradeLevel: number): DecimalValue {
  return BASE_WORKER_POWER.mul(decimal(safeInteger(upgradeLevel, 1, 1)).pow(1.25));
}

export function workerCost(workers: number): DecimalValue {
  return decimal(10).mul(decimal(1.17).pow(safeInteger(workers)));
}

export function upgradeCost(upgradeLevel: number): DecimalValue {
  const level = safeInteger(upgradeLevel, 1, 1);
  return decimal(100).mul(decimal(level).pow(2.2)).mul(decimal(1.08).pow(level));
}

export function factoryCost(factories: number | undefined): DecimalValue {
  return FACTORY_BASE_COST.mul(decimal(FACTORY_COST_GROWTH).pow(safeInteger(factories)));
}

export function factoryWorkerCost(factories: number | undefined): number {
  return FACTORY_BASE_WORKER_COST + safeInteger(factories) * FACTORY_WORKER_COST_GROWTH;
}

export function prestigeGain(lifetimeCoins: DecimalSource): DecimalValue {
  const lifetime = maxDecimal(safeDecimal(lifetimeCoins), 0);
  if (lifetime.lt(PRESTIGE_REQUIREMENT)) {
    return zero();
  }
  return safeDecimal(lifetime.div(PRESTIGE_REQUIREMENT).pow(0.5).floor());
}

export function prestigeFloorThreshold(floor: DecimalSource): DecimalValue {
  const prestigeFloor = maxDecimal(safeDecimal(floor), 0);
  if (prestigeFloor.lte(0)) {
    return zero();
  }
  return PRESTIGE_REQUIREMENT.mul(prestigeFloor.pow(2));
}

export function prestigeFloorProgress(lifetimeCoins: DecimalSource): PrestigeFloorProgress {
  const lifetime = maxDecimal(safeDecimal(lifetimeCoins), 0);
  const currentFloor = prestigeGain(lifetime);
  const nextFloor = currentFloor.plus(1);
  const currentThreshold = prestigeFloorThreshold(currentFloor);
  const nextThreshold = prestigeFloorThreshold(nextFloor);
  const span = nextThreshold.minus(currentThreshold);
  const earned = lifetime.minus(currentThreshold);
  const progress = Math.max(0, Math.min(1, safeNumber(earned.div(span).toNumber())));

  return {
    currentFloor,
    nextFloor,
    currentThreshold,
    nextThreshold,
    remaining: nextThreshold.minus(lifetime).max(0),
    progress
  };
}

export function prestigeBonus(prestigePoints: DecimalSource): DecimalValue {
  return one().plus(maxDecimal(safeDecimal(prestigePoints), 0).pow(0.8));
}

export function milestoneMultiplier(milestones: number): DecimalValue {
  return decimal(2).pow(safeInteger(milestones));
}

export function relicBonus(relics: DecimalSource): DecimalValue {
  return one().plus(maxDecimal(safeDecimal(relics), 0).pow(0.6));
}

export function factoryMultiplier(factories: number | undefined): DecimalValue {
  const count = safeInteger(factories);
  return count <= 1023 ? decimal(2 ** count) : decimal(2).pow(count);
}

export function globalMultiplier(state: GameState): DecimalValue {
  const factoryCount = state.unlocked?.factories ? state.factories : 0;
  return safeDecimal(
    prestigeBonus(state.prestigePoints)
      .mul(milestoneMultiplier(state.milestones))
      .mul(relicBonus(state.relics))
      .mul(factoryMultiplier(factoryCount)),
    1
  );
}

export function rawCoinsPerSecond(state: GameState): DecimalValue {
  return safeDecimal(decimal(safeInteger(state.workers)).mul(workerPower(state.upgradeLevel)).mul(globalMultiplier(state)));
}

export function baseWorkerOutput(state: GameState): DecimalValue {
  return safeDecimal(decimal(safeInteger(state.workers)).mul(workerPower(state.upgradeLevel)));
}

export function softcap(value: DecimalSource, cap: DecimalSource, root: number): DecimalValue {
  const x = maxDecimal(safeDecimal(value), 0);
  const limit = maxDecimal(safeDecimal(cap), 1);
  const softcapRoot = safeNumber(root, 1);
  if (x.lte(limit)) {
    return x;
  }
  return safeDecimal(limit.mul(x.div(limit).pow(softcapRoot)), limit);
}

export function coinsPerSecond(state: GameState): DecimalValue {
  return safeDecimal(softcap(rawCoinsPerSecond(state), PRODUCTION_SOFTCAP, PRODUCTION_SOFTCAP_ROOT));
}

export function achievedMilestones(lifetimeCoins: DecimalSource): number {
  const lifetime = maxDecimal(safeDecimal(lifetimeCoins), 0);
  return MILESTONE_THRESHOLDS.reduce((count, threshold) => (lifetime.gte(threshold) ? count + 1 : count), 0);
}

export function offlineEfficiency(milestones: number): number {
  return Math.min(0.75, BASE_OFFLINE_EFFICIENCY + safeInteger(milestones) * 0.04);
}
