import type { DecimalValue } from "./math.ts";

export type ThemeName = "classic" | "industrial";

export interface UnlockState {
  prestige: boolean;
  relics: boolean;
  factories: boolean;
}

export interface GameState {
  coins: DecimalValue;
  lifetimeCoins: DecimalValue;
  lifetimeBestCoins: DecimalValue;
  workers: number;
  factories: number;
  upgradeLevel: number;
  milestones: number;
  prestigePoints: DecimalValue;
  relics: DecimalValue;
  lastSavedAt: number;
  theme: ThemeName;
  themeAutoSwitched: boolean;
  unlocked: UnlockState;
}

export interface OfflineReward {
  seconds: number;
  efficiency: number;
  coins: DecimalValue;
}

export interface PurchaseResult {
  state: GameState;
  purchased: boolean;
}
