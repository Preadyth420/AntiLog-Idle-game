import { decimal } from "./math.ts";

export const BASE_WORKER_POWER = decimal(1);
export const PRESTIGE_REQUIREMENT = decimal("1e6");
export const PRODUCTION_SOFTCAP = decimal("1e120");
export const PRODUCTION_SOFTCAP_ROOT = 0.9;
export const BASE_OFFLINE_EFFICIENCY = 0.35;
export const MAX_OFFLINE_SECONDS = 60 * 60 * 8;
export const AUTOSAVE_MS = 60_000;
export const FACTORY_UNLOCK_THRESHOLD = decimal("1e12");
export const FACTORY_BASE_COST = decimal("1e12");
export const FACTORY_COST_GROWTH = 8;
export const FACTORY_BASE_WORKER_COST = 25;
export const FACTORY_WORKER_COST_GROWTH = 15;

export const MILESTONE_THRESHOLDS = [
  decimal("1e3"),
  decimal("1e6"),
  decimal("1e12"),
  decimal("1e24"),
  decimal("1e48"),
  decimal("1e96"),
  decimal("1e192")
];
