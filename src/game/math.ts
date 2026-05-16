import DecimalCtor from "../vendor/break_eternity.esm.js";

export type DecimalSource = DecimalValue | number | string;
export type DecimalValue = any;

export const Decimal = DecimalCtor;

export function decimal(value: DecimalSource = 0): DecimalValue {
  return value instanceof Decimal ? value : new Decimal(value);
}

export function safeNumber(value: unknown, fallback = 0): number {
  const amount = typeof value === "number" ? value : Number(value);
  return Number.isFinite(amount) ? amount : fallback;
}

export function safeInteger(value: unknown, fallback = 0, minimum = 0): number {
  return Math.max(minimum, Math.floor(safeNumber(value, fallback)));
}

export function isSafeDecimal(value: unknown): boolean {
  if (value === null || value === undefined) {
    return false;
  }

  try {
    const amount = decimal(value as DecimalSource);
    return Number.isFinite(amount.sign) && Number.isFinite(amount.layer) && Number.isFinite(amount.mag);
  } catch {
    return false;
  }
}

export function safeDecimal(value: unknown, fallback: DecimalSource = 0): DecimalValue {
  return isSafeDecimal(value) ? decimal(value as DecimalSource) : decimal(fallback);
}

export function zero(): DecimalValue {
  return decimal(0);
}

export function one(): DecimalValue {
  return decimal(1);
}

export function maxDecimal(left: DecimalSource, right: DecimalSource): DecimalValue {
  const a = safeDecimal(left);
  const b = safeDecimal(right);
  return a.gte(b) ? a : b;
}

export function minDecimal(left: DecimalSource, right: DecimalSource): DecimalValue {
  const a = safeDecimal(left);
  const b = safeDecimal(right);
  return a.lte(b) ? a : b;
}

export function toDecimalString(value: DecimalSource): string {
  return safeDecimal(value).toString();
}

export function isPositive(value: DecimalSource): boolean {
  return safeDecimal(value).gt(0);
}
