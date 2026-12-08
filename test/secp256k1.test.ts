import { createECDH } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  addPoints, encodePublicKey, FIELD_PRIME, GENERATOR, mod, ORDER, parseScalar, randomScalarHex, traceMultiplication,
} from '../src/secp256k1';

describe('scalar input', () => {
  it('accepts the same integer in each base and preserves full precision', () => {
    expect(parseScalar(' 0013 ', 10)).toEqual({ scalar: 13n });
    expect(parseScalar('0X000D', 16)).toEqual({ scalar: 13n });
    expect(parseScalar('0b1101', 2)).toEqual({ scalar: 13n });
    expect(parseScalar((ORDER - 1n).toString(10), 10)).toEqual({ scalar: ORDER - 1n });
  });

  it('rejects empty, malformed, zero and out-of-range scalars', () => {
    for (const [value, base] of [
      ['', 10], ['-1', 10], ['1.5', 10], ['1e2', 10], ['102', 2], ['0x', 16],
      ['0b11', 10], ['0000', 16], [ORDER.toString(16), 16], ['1'.repeat(300), 2],
    ] as const) {
      expect(parseScalar(value, base)).toHaveProperty('error');
    }
    expect(() => traceMultiplication(0n)).toThrow(RangeError);
    expect(() => traceMultiplication(ORDER)).toThrow(RangeError);
  });

  it('resamples invalid random scalars and preserves all 32 bytes as hex', () => {
    const valid = new Uint8Array(32);
    valid.set([0x12, 0x34], 30);
    const samples = [new Uint8Array(32), Buffer.from(ORDER.toString(16), 'hex'), valid];
    const random = vi.spyOn(globalThis.crypto, 'getRandomValues').mockImplementation((target) => {
      const sample = samples.shift();
      if (!(target instanceof Uint8Array) || !sample) throw new Error('Unexpected random sample request');
      expect(target.length).toBe(32);
      target.set(sample);
      return target;
    });

    try {
      expect(randomScalarHex()).toBe('0'.repeat(60) + '1234');
      expect(random).toHaveBeenCalledTimes(3);
    } finally {
      random.mockRestore();
    }
  });
});

describe('point arithmetic', () => {
  it('handles the identity, inverse points and a tangent', () => {
    const negative = { x: GENERATOR.x, y: FIELD_PRIME - GENERATOR.y };
    expect(addPoints(null, null)).toEqual({ rule: 'identity', result: null });
    expect(addPoints(null, GENERATOR)).toEqual({ rule: 'identity', result: GENERATOR });
    expect(addPoints(GENERATOR, null)).toEqual({ rule: 'identity', result: GENERATOR });
    expect(addPoints(GENERATOR, negative)).toEqual({ rule: 'vertical', result: null });
    const doubled = addPoints(GENERATOR, GENERATOR);
    expect(doubled.rule).toBe('tangent');
    if (doubled.rule !== 'tangent') throw new Error('Expected a tangent calculation');
    expect(mod(doubled.denominator * doubled.reciprocal)).toBe(1n);
    expect(encodePublicKey(doubled.result, true)).toBe(
      '02c6047f9441ed7d6d3045406e95c07cd85c778e4b8cef3ca7abac09b95c709ee5',
    );
  });
});

describe('double-and-add trace', () => {
  it('records both operations for each bit, including zero-bit skips', () => {
    const trace = traceMultiplication(13n);
    expect(trace.bits).toBe('1101');
    expect(trace.steps.map((step) => step.kind)).toEqual(['double', 'add', 'double', 'add', 'double', 'skip', 'double', 'add']);
    expect(trace.steps[0].before).toBeNull();
    expect(trace.steps[1].after).toEqual(GENERATOR);
    for (const [index, step] of trace.steps.entries()) {
      expect(step.bitIndex).toBe(Math.floor(index / 2));
      if (index > 0) expect(step.before).toBe(trace.steps[index - 1].after);
      if (step.kind === 'skip') expect(step.after).toBe(step.before);
      if (step.after) expect(mod(step.after.y ** 2n - step.after.x ** 3n - 7n)).toBe(0n);
    }
    expect(trace.steps.at(-1)?.after).toEqual(trace.result);
  });

  it.each([
    1n, 2n, 13n, 42n, 256n, 0x123456789abcdef0123456789abcdefn, (1n << 255n), ORDER - 1n,
  ])('matches OpenSSL in both SEC 1 formats for scalar %s', (scalar) => {
    const openssl = createECDH('secp256k1');
    openssl.setPrivateKey(scalar.toString(16).padStart(64, '0'), 'hex');
    const { result } = traceMultiplication(scalar);
    expect(encodePublicKey(result, true)).toBe(openssl.getPublicKey('hex', 'compressed'));
    expect(encodePublicKey(result, false)).toBe(openssl.getPublicKey('hex', 'uncompressed'));
  });
});
