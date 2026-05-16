import { decimal, isSafeDecimal, safeDecimal, safeNumber, type DecimalSource } from "./math.ts";

const ENGINEERING_SUFFIXES = ["", "K", "M", "B", "T", "Qa", "Qi", "Sx", "Sp", "Oc", "No", "Dc"];

export function formatNumber(value: DecimalSource): string {
  if (!isSafeDecimal(value)) {
    return "ERROR";
  }

  const amount = safeDecimal(value);

  if (amount.lt(1000)) {
    const smallValue = amount.toNumber();
    return Number.isFinite(smallValue) ? smallValue.toLocaleString(undefined, { maximumFractionDigits: 2 }) : "ERROR";
  }

  const engineeringExponent = amount.exponent;
  const suffixIndex = Math.floor(engineeringExponent / 3);

  if (suffixIndex > 0 && suffixIndex < ENGINEERING_SUFFIXES.length) {
    const scaled = amount.div(decimal(10).pow(suffixIndex * 3));
    const scaledValue = scaled.toNumber();
    return Number.isFinite(scaledValue) ? `${scaledValue.toFixed(2)} ${ENGINEERING_SUFFIXES[suffixIndex]}` : "ERROR";
  }

  const mantissa = typeof amount.mantissa === "number" ? amount.mantissa : 1;
  const scientificExponent = typeof amount.exponent === "number" ? amount.exponent : amount.toString();
  return `${mantissa.toFixed(3)}e${scientificExponent}`;
}

export function formatProductionDelta(current: DecimalSource, next: DecimalSource): string {
  if (!isSafeDecimal(current) || !isSafeDecimal(next)) {
    return "ERROR";
  }

  const currentAmount = safeDecimal(current);
  const nextAmount = safeDecimal(next);
  const delta = nextAmount.minus(currentAmount);

  if (delta.lte(0)) {
    return `+0/sec (+0%)`;
  }

  if (currentAmount.lte(0)) {
    return `+${formatNumber(delta)}/sec`;
  }

  const percent = delta.div(currentAmount).mul(100);
  return `+${formatNumber(delta)}/sec (+${formatPercent(percent)})`;
}

export function formatPercent(value: DecimalSource): string {
  if (!isSafeDecimal(value)) {
    return "ERROR";
  }

  const amount = safeDecimal(value);

  if (amount.lt(1000)) {
    const percent = amount.toNumber();
    return Number.isFinite(percent) ? `${percent.toLocaleString(undefined, { maximumFractionDigits: 2 })}%` : "ERROR";
  }

  return `${formatNumber(amount)}%`;
}

export function formatCompactGoal(value: DecimalSource): string {
  if (!isSafeDecimal(value)) {
    return "ERROR";
  }

  const amount = safeDecimal(value);
  if (amount.lt("1e33")) {
    return formatNumber(amount);
  }

  const mantissa = typeof amount.mantissa === "number" ? amount.mantissa : 1;
  const exponent = typeof amount.exponent === "number" ? amount.exponent : amount.toString();
  const mantissaLabel = Math.abs(mantissa - 1) < 0.0000001 ? "1" : mantissa.toFixed(1);
  return `${mantissaLabel}e${exponent}`;
}

export function formatSeconds(totalSeconds: number): string {
  const secondsValue = safeNumber(totalSeconds, Number.POSITIVE_INFINITY);
  if (!Number.isFinite(secondsValue)) {
    return "beyond current production";
  }

  const wholeSeconds = Math.max(0, Math.floor(secondsValue));

  if (wholeSeconds < 60) {
    return `${wholeSeconds}s`;
  }
  const hours = Math.floor(wholeSeconds / 3600);
  const minutes = Math.floor((wholeSeconds % 3600) / 60);
  const seconds = wholeSeconds % 60;
  if (hours > 0) {
    return `${hours}h ${minutes}m ${seconds}s`;
  }
  return `${minutes}m ${seconds}s`;
}
