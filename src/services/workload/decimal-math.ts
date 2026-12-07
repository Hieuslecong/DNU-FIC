/**
 * Exact fixed-point Decimal arithmetic using scaled BigInt (4 fractional decimal places)
 * to eliminate IEEE-754 floating-point drift (e.g. 0.1 + 0.2 === 0.3).
 */
const INTERNAL_DECIMALS = 4;
const INTERNAL_SCALE = BigInt(10_000); // 10^4
const DEC_TWO = BigInt(2);
const DEC_TEN = BigInt(10);

export type DecimalValue = bigint;

export const DEC_ZERO: DecimalValue = BigInt(0);
export const DEC_ONE: DecimalValue = INTERNAL_SCALE;

export function toDec(input: number | string | bigint | null | undefined): DecimalValue {
  if (input === null || input === undefined) return DEC_ZERO;
  if (typeof input === "bigint") return input;

  const raw = typeof input === "number" ? input.toString() : input.trim();
  if (!raw) return DEC_ZERO;
  if (!/^-?\d+(\.\d+)?$/.test(raw)) {
    throw new Error(`Invalid decimal literal: "${raw}"`);
  }

  const neg = raw.startsWith("-");
  const unsigned = neg ? raw.slice(1) : raw;
  const [intPart, fracRaw = ""] = unsigned.split(".");
  const paddedFrac = (fracRaw + "0000").slice(0, INTERNAL_DECIMALS);
  let scaled = BigInt(intPart) * INTERNAL_SCALE + BigInt(paddedFrac);

  // Round half-up if >4 fractional digits
  if (fracRaw.length > INTERNAL_DECIMALS && Number(fracRaw[INTERNAL_DECIMALS]) >= 5) {
    scaled += BigInt(1);
  }

  return neg ? -scaled : scaled;
}

export function addDec(a: DecimalValue, b: DecimalValue): DecimalValue {
  return a + b;
}

export function subDec(a: DecimalValue, b: DecimalValue): DecimalValue {
  return a - b;
}

export function mulDec(a: DecimalValue, b: DecimalValue): DecimalValue {
  const prod = a * b;
  const half = INTERNAL_SCALE / DEC_TWO;
  if (prod >= DEC_ZERO) {
    return (prod + half) / INTERNAL_SCALE;
  }
  return (prod - half) / INTERNAL_SCALE;
}

export function divDec(a: DecimalValue, b: DecimalValue): DecimalValue {
  if (b === DEC_ZERO) throw new Error("Division by zero in Decimal arithmetic.");
  const scaledNum = a * INTERNAL_SCALE;
  const absB = b < DEC_ZERO ? -b : b;
  const half = absB / DEC_TWO;
  if ((scaledNum >= DEC_ZERO && b > DEC_ZERO) || (scaledNum < DEC_ZERO && b < DEC_ZERO)) {
    return (scaledNum + (scaledNum >= DEC_ZERO ? half : -half)) / b;
  }
  return (scaledNum - (scaledNum >= DEC_ZERO ? half : -half)) / b;
}

export function maxDec(a: DecimalValue, b: DecimalValue): DecimalValue {
  return a >= b ? a : b;
}

export function minDec(a: DecimalValue, b: DecimalValue): DecimalValue {
  return a <= b ? a : b;
}

export function roundDec(val: DecimalValue, decimals = 2): DecimalValue {
  const d = Math.max(0, Math.min(INTERNAL_DECIMALS, Math.trunc(decimals)));
  const factor = DEC_TEN ** BigInt(INTERNAL_DECIMALS - d);
  if (factor === BigInt(1)) return val;
  const half = factor / DEC_TWO;
  const roundedUnits = val >= DEC_ZERO ? (val + half) / factor : (val - half) / factor;
  return roundedUnits * factor;
}

export function decToString(val: DecimalValue, decimals = 2): string {
  const rounded = roundDec(val, decimals);
  const neg = rounded < DEC_ZERO;
  const abs = neg ? -rounded : rounded;
  const intPart = abs / INTERNAL_SCALE;
  const fracPart = String(abs % INTERNAL_SCALE).padStart(INTERNAL_DECIMALS, "0").slice(0, decimals);
  if (decimals <= 0) return `${neg ? "-" : ""}${intPart}`;
  return `${neg ? "-" : ""}${intPart}.${fracPart}`;
}

export function decToNumber(val: DecimalValue, decimals = 2): number {
  return Number(decToString(val, decimals));
}
