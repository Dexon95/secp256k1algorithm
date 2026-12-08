export interface AffinePoint {
  readonly x: bigint;
  readonly y: bigint;
}

export type Point = AffinePoint | null; // null represents the point at infinity.
export type Radix = 2 | 10 | 16;

export const FIELD_PRIME =
  0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2fn;
export const ORDER =
  0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
export const GENERATOR: AffinePoint = {
  x: 0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n, // Generator point coordinates from SEC2.
  y: 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n, // Generator point coordinates from SEC2.
};

type ScalarInput =
  | { scalar: bigint; error?: never }
  | { scalar?: never; error: string };

const inputFormats = {
  2: { pattern: /^(?:0b)?([01]+)$/i, prefix: "0b", name: "binary" },
  10: { pattern: /^([0-9]+)$/, prefix: "", name: "decimal" },
  16: { pattern: /^(?:0x)?([0-9a-f]+)$/i, prefix: "0x", name: "hexadecimal" },
};

export function parseScalar(input: string, radix: Radix): ScalarInput {
  const value = input.trim();
  if (value === "") return { error: "Enter a scalar to begin." };

  const format = inputFormats[radix];
  const match = format.pattern.exec(value);
  if (!match) return { error: `Enter a positive ${format.name} integer.` };

  const digits = match[1].replace(/^0+/, "");
  const rangeError = "Enter a scalar between 1 and n − 1.";
  if (!digits || digits.length > ORDER.toString(radix).length)
    return { error: rangeError };

  const scalar = BigInt(format.prefix + digits);
  return scalar < ORDER ? { scalar } : { error: rangeError };
}

export function randomScalarHex(): string {
  const bytes = new Uint8Array(32);
  while (true) {
    globalThis.crypto.getRandomValues(bytes);
    const hex = Array.from(bytes, (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
    // Reject out-of-range samples to keep the distribution uniform.
    if (parseScalar(hex, 16).scalar !== undefined) return hex;
  }
}

export function mod(value: bigint): bigint {
  const remainder = value % FIELD_PRIME;
  return remainder < 0n ? remainder + FIELD_PRIME : remainder;
}

function inverse(value: bigint): bigint {
  // Extended Euclidean algorithm, tracking the coefficient of the input.
  let previous = FIELD_PRIME;
  let current = mod(value);
  let previousCoefficient = 0n;
  let coefficient = 1n;

  while (current !== 0n) {
    const quotient = previous / current;
    [previous, current] = [current, previous - quotient * current];
    [previousCoefficient, coefficient] = [
      coefficient,
      previousCoefficient - quotient * coefficient,
    ];
  }

  if (previous !== 1n)
    throw new RangeError("The denominator has no field inverse.");
  return mod(previousCoefficient);
}

export type PointCalculation =
  | { readonly rule: "identity"; readonly result: Point }
  | { readonly rule: "vertical"; readonly result: null }
  | {
      readonly rule: "tangent" | "secant";
      readonly numerator: bigint;
      readonly denominator: bigint;
      readonly reciprocal: bigint;
      readonly slope: bigint;
      readonly result: AffinePoint;
    };

export function addPoints(left: Point, right: Point): PointCalculation {
  if (left === null || right === null)
    return { rule: "identity", result: left ?? right };

  const sameX = left.x === right.x;
  if (sameX && mod(left.y + right.y) === 0n)
    return { rule: "vertical", result: null };

  const numerator = mod(sameX ? 3n * left.x ** 2n : right.y - left.y);
  const denominator = mod(sameX ? 2n * left.y : right.x - left.x);
  const reciprocal = inverse(denominator);
  const slope = mod(numerator * reciprocal);
  const x = mod(slope ** 2n - left.x - right.x);
  const y = mod(slope * (left.x - x) - left.y);

  return {
    rule: sameX ? "tangent" : "secant",
    numerator,
    denominator,
    reciprocal,
    slope,
    result: { x, y },
  };
}

interface StepState {
  readonly bitIndex: number;
  readonly before: Point;
  readonly after: Point;
}

export type TraceStep = StepState &
  (
    | {
        readonly kind: "double" | "add";
        readonly calculation: PointCalculation;
      }
    | { readonly kind: "skip" }
  );

export interface MultiplicationTrace {
  readonly bits: string;
  readonly steps: readonly TraceStep[];
  readonly result: AffinePoint;
}

export function traceMultiplication(scalar: bigint): MultiplicationTrace {
  if (scalar < 1n || scalar >= ORDER)
    throw new RangeError("The scalar must be between 1 and n − 1.");

  const bits = scalar.toString(2);
  const steps: TraceStep[] = [];
  let point: Point = null;

  for (const [bitIndex, bit] of [...bits].entries()) {
    const doubled = addPoints(point, point);
    steps.push({
      kind: "double",
      bitIndex,
      before: point,
      after: doubled.result,
      calculation: doubled,
    });
    point = doubled.result;

    if (bit === "0") {
      steps.push({ kind: "skip", bitIndex, before: point, after: point });
      continue;
    }

    const added = addPoints(point, GENERATOR);
    steps.push({
      kind: "add",
      bitIndex,
      before: point,
      after: added.result,
      calculation: added,
    });
    point = added.result;
  }

  if (point === null)
    throw new Error("A valid scalar cannot produce the point at infinity.");
  return { bits, steps, result: point };
}

export function formatField(value: bigint, radix: Radix = 16): string {
  return radix === 16
    ? "0x" + value.toString(16).padStart(64, "0")
    : value.toString(radix);
}

export function encodePublicKey(
  point: AffinePoint,
  compressed: boolean,
): string {
  const x = point.x.toString(16).padStart(64, "0");
  if (compressed) return (point.y % 2n === 0n ? "02" : "03") + x;
  return "04" + x + point.y.toString(16).padStart(64, "0");
}
