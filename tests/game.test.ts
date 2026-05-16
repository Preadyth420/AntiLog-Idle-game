import assert from "node:assert/strict";
import test from "node:test";
import { buyFactory, buyUpgrade, buyWorker, grantCoinsForTest, performPrestige, setTheme, simulateOfflineProgress, tick } from "../src/game/actions.ts";
import { MAX_OFFLINE_SECONDS, PRESTIGE_REQUIREMENT } from "../src/game/config.ts";
import {
  achievedMilestones,
  baseWorkerOutput,
  coinsPerSecond,
  factoryCost,
  factoryMultiplier,
  factoryWorkerCost,
  prestigeFloorProgress,
  prestigeFloorThreshold,
  prestigeBonus,
  prestigeGain,
  rawCoinsPerSecond,
  softcap,
  upgradeCost,
  workerCost,
  workerPower
} from "../src/game/formulas.ts";
import { formatCompactGoal, formatNumber, formatPercent, formatProductionDelta } from "../src/game/format.ts";
import { decimal } from "../src/game/math.ts";
import { createInitialState } from "../src/game/state.ts";
import {
  deserializeGameState,
  exportGameState,
  importGameState,
  loadGameState,
  migrateSaveData,
  saveGameState,
  SAVE_BACKUP_KEY,
  SAVE_KEY,
  SAVE_VERSION,
  serializeGameState
} from "../src/storage/save.ts";

class MemoryStorage implements Storage {
  private values = new Map<string, string>();

  get length() {
    return this.values.size;
  }

  clear() {
    this.values.clear();
  }

  getItem(key: string) {
    return this.values.get(key) ?? null;
  }

  key(index: number) {
    return [...this.values.keys()][index] ?? null;
  }

  removeItem(key: string) {
    this.values.delete(key);
  }

  setItem(key: string, value: string) {
    this.values.set(key, value);
  }
}

test("generator formulas match the design sheet", () => {
  assert.equal(workerPower(1).toString(), "1");
  assert.ok(workerCost(0).eq(10));
  assert.ok(workerCost(1).eq(11.7));
  assert.ok(upgradeCost(1).eq(108));
});

test("softcap returns raw values below cap and root-scaled values above cap", () => {
  assert.ok(softcap(50, 100, 0.5).eq(50));
  assert.ok(softcap(400, 100, 0.5).eq(200));
});

test("tick grants passive coins and lifetime coins", () => {
  const state = createInitialState(1000);
  const next = tick(state, 10);
  assert.ok(next.coins.gt(state.coins));
  assert.ok(next.lifetimeCoins.gt(state.lifetimeCoins));
});

test("buying workers and upgrades spends coins and increments levels", () => {
  const funded = grantCoinsForTest(createInitialState(), "1000");
  const workerBuy = buyWorker(funded);
  const upgradeBuy = buyUpgrade(workerBuy.state);
  assert.equal(workerBuy.purchased, true);
  assert.equal(workerBuy.state.workers, 2);
  assert.equal(upgradeBuy.purchased, true);
  assert.equal(upgradeBuy.state.upgradeLevel, 2);
});

test("factories unlock at 1T best lifetime and amplify output", () => {
  const unlocked = grantCoinsForTest(createInitialState(), "1e12");
  assert.equal(unlocked.unlocked.factories, true);
  assert.equal(unlocked.theme, "industrial");
  assert.ok(factoryCost(0).eq("1e12"));
  assert.equal(factoryWorkerCost(0), 25);
  assert.ok(factoryMultiplier(3).eq(8));

  const factoryReady = { ...unlocked, workers: 100 };
  const before = coinsPerSecond(factoryReady);
  const result = buyFactory(factoryReady);
  assert.equal(result.purchased, true);
  assert.equal(result.state.factories, 1);
  assert.equal(result.state.workers, 75);
  assert.ok(coinsPerSecond(result.state).gt(before));
});

test("factory formulas are safe for old live states without factory fields", () => {
  const legacyState = createInitialState() as any;
  delete legacyState.factories;
  delete legacyState.unlocked.factories;

  assert.ok(factoryCost(legacyState.factories).eq("1e12"));
  assert.equal(factoryWorkerCost(legacyState.factories), 25);
  assert.ok(factoryMultiplier(legacyState.factories).eq(1));
  assert.ok(coinsPerSecond(legacyState).gt(0));
  assert.ok(baseWorkerOutput(legacyState).gt(0));
});

test("locked factories do not affect production", () => {
  const state = { ...createInitialState(), factories: 5, unlocked: { prestige: false, relics: false, factories: false } };
  assert.ok(rawCoinsPerSecond(state).eq(baseWorkerOutput(state)));
});

test("industrial theme is selectable only after factories unlock", () => {
  const early = createInitialState();
  assert.equal(setTheme(early, "industrial").theme, "classic");

  const unlocked = grantCoinsForTest(early, "1e12");
  const classic = setTheme(unlocked, "classic");
  const industrial = setTheme(classic, "industrial");
  assert.equal(classic.theme, "classic");
  assert.equal(industrial.theme, "industrial");
});

test("prestige gain and bonus follow the PDF formulas", () => {
  assert.ok(prestigeGain(PRESTIGE_REQUIREMENT).eq(1));
  assert.ok(prestigeGain(decimal("1e10")).eq(100));
  assert.ok(prestigeBonus(0).eq(1));
  assert.ok(prestigeBonus(100).gt(1));
});

test("prestige resets generators while preserving milestones", () => {
  const state = grantCoinsForTest(createInitialState(), "1e12");
  const result = performPrestige(state);
  assert.equal(result.purchased, true);
  assert.equal(result.state.workers, 1);
  assert.equal(result.state.upgradeLevel, 1);
  assert.ok(result.state.lifetimeBestCoins.eq(state.lifetimeBestCoins));
  assert.ok(result.state.prestigePoints.gt(0));
  assert.equal(result.state.milestones, achievedMilestones("1e12"));
});

test("offline progress grants reduced production and advances last save time", () => {
  const state = createInitialState(1000);
  const result = simulateOfflineProgress(state, 61_000);
  assert.equal(result.reward.seconds, 60);
  assert.equal(result.reward.efficiency, 0.35);
  assert.ok(result.reward.coins.gt(0));
  assert.equal(result.state.lastSavedAt, 61_000);
});

test("offline progress is capped to the safety window", () => {
  const state = createInitialState(0);
  const result = simulateOfflineProgress(state, (MAX_OFFLINE_SECONDS + 999_999) * 1000);
  assert.equal(result.reward.seconds, MAX_OFFLINE_SECONDS);
  assert.ok(result.reward.coins.gt(0));
});

test("save serialization stores big numbers as strings and restores Decimal values", () => {
  const state = grantCoinsForTest(createInitialState(), "1e48");
  const serialized = serializeGameState(state);
  const restored = deserializeGameState(serialized);
  assert.equal(serialized.saveVersion, SAVE_VERSION);
  assert.equal(typeof serialized.economy.coins, "string");
  assert.equal(typeof serialized.stats.lifetimeBestCoins, "string");
  assert.equal(typeof serialized.factories.count, "number");
  assert.ok(restored.coins.eq(state.coins));
  assert.ok(restored.lifetimeBestCoins.eq(state.lifetimeBestCoins));
  assert.equal(restored.theme, state.theme);
  assert.ok(coinsPerSecond(restored).gt(0));
});

test("legacy saves rebuild best lifetime from preserved jump tiers", () => {
  const restored = deserializeGameState({
    version: 1,
    coins: "0",
    lifetimeCoins: "0",
    workers: 1,
    upgradeLevel: 1,
    milestones: 3,
    prestigePoints: "0",
    relics: "0",
    lastSavedAt: 1000,
    unlocked: {
      prestige: true,
      relics: false
    }
  });
  assert.ok(restored.lifetimeBestCoins.eq("1e12"));
  assert.equal(restored.milestones, 3);
  assert.equal(restored.factories, 0);
});

test("older and partial saves migrate with safe defaults", () => {
  const migrated = migrateSaveData({
    version: 1,
    coins: "NaN",
    lifetimeCoins: "Infinity",
    unlocked: {}
  });
  const restored = deserializeGameState(migrated);

  assert.equal(migrated.saveVersion, SAVE_VERSION);
  assert.equal(restored.factories, 0);
  assert.equal(restored.milestones, 0);
  assert.equal(restored.prestigePoints.toString(), "0");
  assert.ok(coinsPerSecond(restored).gte(0));
});

test("save export and import round trip through base64 JSON text", () => {
  const state = grantCoinsForTest(createInitialState(), "1e24");
  const exported = exportGameState(state);
  const decoded = Buffer.from(exported, "base64").toString("utf8");
  const imported = importGameState(exported);
  const importedJson = importGameState(JSON.stringify(serializeGameState(state)));

  assert.equal(JSON.parse(decoded).saveVersion, SAVE_VERSION);
  assert.ok(imported.coins.eq(state.coins));
  assert.ok(importedJson.coins.eq(state.coins));
  assert.equal(imported.workers, state.workers);
});

test("saving keeps one rolling backup in local storage", () => {
  const storage = new MemoryStorage();
  const first = grantCoinsForTest(createInitialState(5000), "1000");
  const second = grantCoinsForTest(first, "1000");

  saveGameState(first, storage);
  const firstRaw = storage.getItem(SAVE_KEY);
  saveGameState(second, storage);

  assert.equal(storage.getItem(SAVE_BACKUP_KEY), firstRaw);
  assert.ok(loadGameState(storage, 5000).state.coins.eq(second.coins));
});

test("load falls back to backup if the main save is corrupt", () => {
  const storage = new MemoryStorage();
  const backup = grantCoinsForTest(createInitialState(5000), "12345");
  storage.setItem(SAVE_KEY, "not a save");
  storage.setItem(SAVE_BACKUP_KEY, exportGameState(backup));

  assert.ok(loadGameState(storage, 5000).state.coins.eq(backup.coins));
});

test("prestige floor progress targets the next integer gain", () => {
  assert.ok(prestigeFloorThreshold(3).eq(decimal("9e6")));
  const progress = prestigeFloorProgress("2e6");
  assert.ok(progress.currentFloor.eq(1));
  assert.ok(progress.nextFloor.eq(2));
  assert.ok(progress.nextThreshold.eq(decimal("4e6")));
  assert.ok(Math.abs(progress.progress - 1 / 3) < 0.000001);
});

test("number formatting handles engineering and scientific notation", () => {
  assert.equal(formatNumber("1e6"), "1.00 M");
  assert.equal(formatNumber("1e12"), "1.00 T");
  assert.equal(formatNumber("1e48"), "1.000e48");
  assert.equal(formatNumber("1e500"), "1.000e500");
  assert.equal(formatCompactGoal("1e48"), "1e48");
  assert.equal(formatCompactGoal("1e96"), "1e96");
});

test("number formatting displays errors for NaN and Infinity", () => {
  assert.equal(formatNumber(Number.NaN as any), "ERROR");
  assert.equal(formatPercent(Number.POSITIVE_INFINITY as any), "ERROR");
  assert.equal(formatProductionDelta(10, Number.NaN as any), "ERROR");
});

test("production preview formatting shows per-second and percent gains", () => {
  assert.equal(formatProductionDelta(10, 15), "+5/sec (+50%)");
  assert.equal(formatProductionDelta(0, 5), "+5/sec");
  assert.equal(formatPercent(1250), "1.25 K%");
});
