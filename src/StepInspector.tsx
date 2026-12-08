import { useEffect, useRef, useState } from 'react';
import { RegisterValue } from './BinaryMatrix';
import CurvePlot from './CurvePlot';
import HelpTooltip from './HelpTooltip';
import { FIELD_PRIME, GENERATOR, type Point, type PointCalculation, type Radix, type TraceStep } from './secp256k1';

export function displayRadix(value: string): Radix {
  return value === '2' ? 2 : value === '16' ? 16 : 10;
}

export function TraceLog({ bits, cursor }: { bits: string; cursor: number }) {
  const log = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = log.current;
    if (!container) return;
    const row = container.querySelector<HTMLElement>('.trace-current');
    if (!row) {
      container.scrollTop = 0;
      return;
    }

    const { top, bottom } = container.getBoundingClientRect();
    const bounds = row.getBoundingClientRect();
    const headerBottom = container.querySelector('thead')?.getBoundingClientRect().bottom ?? top;
    if (bounds.top < headerBottom || bounds.bottom > bottom) {
      container.scrollTop += (bounds.top + bounds.bottom - headerBottom - bottom) / 2;
    }
  }, [bits, cursor]);

  return (
    <section className="panel trace-panel" aria-labelledby="trace-title">
      <div className="panel-heading">
        <h2 id="trace-title">Execution trace</h2>
        <span className="header-meta">{bits.length * 2} operations</span>
      </div>
      {bits ? (
        <div className="trace-scroll" ref={log} tabIndex={0} role="region" aria-label="Trace by bit">
          <table className="trace-table">
            <thead><tr><th scope="col">Index</th><th scope="col">Bit</th><th scope="col">1st op</th><th scope="col">2nd op</th></tr></thead>
            <tbody>
              {[...bits].map((bit, index) => {
                const doubleStep = index * 2 + 1;
                const current = cursor === doubleStep || cursor === doubleStep + 1;
                return (
                  <tr key={index} className={current ? 'trace-current' : cursor > doubleStep + 1 ? 'trace-done' : undefined}>
                    <th scope="row">{bits.length - 1 - index}</th>
                    <td>{bit}</td>
                    <td aria-current={cursor === doubleStep ? 'step' : undefined}>DOUBLE</td>
                    <td aria-current={cursor === doubleStep + 1 ? 'step' : undefined}>{bit === '1' ? 'ADD G' : 'SKIP'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : <p className="empty-message">Enter a scalar to load its operations.</p>}
    </section>
  );
}

const operations = {
  initial: { name: 'Initialize the accumulator', opcode: 'INIT' },
  double: { name: 'Double the running point', opcode: 'DOUBLE' },
  add: { name: 'Add the generator', opcode: 'ADD G' },
  skip: { name: 'Keep the doubled point', opcode: 'SKIP' },
};

function OperationFormula({ step }: { step: TraceStep | undefined }) {
  return (
    <p className="operation-formula">
      <span className="tone-output">{step ? 'R out' : 'R'}</span> <span className="assignment">←</span>{' '}
      {step ? <span className="tone-input">R in</span> : <span>O</span>}
      {step?.kind === 'double' && <> + <span className="tone-input">R in</span></>}
      {step?.kind === 'add' && <> + <span className="tone-generator">G</span></>}
    </p>
  );
}

type SlopeCalculation = Extract<PointCalculation, { rule: 'tangent' | 'secant' }>;

function previewFieldValue(value: bigint, radix: Radix): string {
  const digits = value.toString(radix).padStart(radix === 2 ? 256 : radix === 16 ? 64 : 1, '0');
  return digits.length > 8 ? digits.slice(0, 8) + '…' : digits;
}

function FieldArithmetic({ calculation, radix }: { calculation: SlopeCalculation; radix: Radix }) {
  const [selected, setSelected] = useState('λ');
  const tangent = calculation.rule === 'tangent';
  const x1 = <span className="tone-input">x₁</span>;
  const y1 = <span className="tone-input">y₁</span>;
  const x2 = <span className={tangent ? 'tone-input' : 'tone-generator'}>x₂</span>;
  const y2 = <span className="tone-generator">y₂</span>;
  const intermediateTone = tangent ? 'input' : 'neutral';

  const terms = [
    {
      symbol: 'a', formula: tangent ? <>3 × <span className="tone-input">x₁²</span></> : <>{y2} − {y1}</>,
      value: calculation.numerator, tone: intermediateTone, label: 'Numerator',
      description: tangent ? 'Tangent slope numerator. Triple the square of x₁.' : 'Slope numerator. Subtract the y-coordinate of R in from the y-coordinate of G.',
    },
    {
      symbol: 'b', formula: tangent ? <>2 × {y1}</> : <>{x2} − {x1}</>,
      value: calculation.denominator, tone: intermediateTone, label: 'Denominator',
      description: tangent ? 'Tangent slope denominator. Twice y₁.' : 'Slope denominator. Subtract the x-coordinate of R in from the x-coordinate of G.',
    },
    {
      symbol: 'b⁻¹', formula: 'inverse(b)', value: calculation.reciprocal, tone: intermediateTone, label: 'Modular inverse',
      description: 'Inverse of b modulo p. Multiplying by it divides by b.',
    },
    {
      symbol: 'λ', formula: 'a × b⁻¹', value: calculation.slope, tone: 'active', label: 'Slope',
      description: tangent ? 'Slope of the tangent at the running point.' : 'Slope of the line through the two input points.',
    },
    {
      symbol: 'x₃', formula: <><span className="tone-active">λ²</span> − {x1} − {x2}</>,
      value: calculation.result.x, tone: 'output', label: 'Output x',
      description: 'x-coordinate of the resulting point.',
    },
    {
      symbol: 'y₃', formula: <><span className="tone-active">λ</span>({x1} − <span className="tone-output">x₃</span>) − {y1}</>,
      value: calculation.result.y, tone: 'output', label: 'Output y',
      description: 'y-coordinate of the resulting point.',
    },
  ];
  const term = terms.find(({ symbol }) => symbol === selected) ?? terms[3];

  return (
    <div className="field-trace">
      <div className="subheading">
        <h4>Field arithmetic</h4>
        <span>mod p</span>
      </div>
      <p className="field-note">
        {tangent
          ? <>Use the tangent at <span className="tone-input">R in</span> to find λ.</>
          : <>Use the slope between <span className="tone-input">R in</span> and <span className="tone-generator">G</span> to find λ.</>}
      </p>
      <div className="field-rows" role="group" aria-label="Arithmetic terms">
        {terms.map(({ symbol, formula, value, tone, description }) => (
          <HelpTooltip key={symbol} description={description} align="end">
            {(id) => (
              <button
                type="button"
                className={`field-row tone-${tone}`}
                aria-pressed={symbol === selected}
                aria-describedby={id}
                onClick={() => setSelected(symbol)}
              >
                <strong>{symbol}</strong>
                <span className="field-formula">= {formula}</span>
                <code className="field-preview">{previewFieldValue(value, radix)}</code>
              </button>
            )}
          </HelpTooltip>
        ))}
      </div>
      <div className={`field-value tone-${term.tone}`}>
        <h4>{term.label} <span>·</span> {term.symbol}</h4>
        <RegisterValue value={term.value} radix={radix} />
      </div>
    </div>
  );
}

function OperationDetails({ step, radix }: { step: TraceStep | undefined; radix: Radix }) {
  if (!step) return (
    <ol className="operation-loop">
      <li>Read the scalar from its most significant bit.</li>
      <li><span className="tone-input">Double R</span> once for each bit.</li>
      <li>Add <span className="tone-generator">G</span> for a <span className="tone-active">1</span> bit. Keep R for a <span className="tone-active">0</span> bit.</li>
    </ol>
  );

  if (step.kind === 'skip') return <p className="operation-note">The current bit is 0. Carry the doubled point forward.</p>;
  const { calculation } = step;
  if (calculation.rule === 'identity') return <p className="operation-note">O is the identity for point addition. {step.kind === 'double' ? 'O + O = O.' : 'O + G = G.'}</p>;
  if (calculation.rule === 'vertical') return <p className="operation-note">Opposite points sum to O, the point at infinity.</p>;
  return <FieldArithmetic calculation={calculation} radix={radix} />;
}

export function CurrentOperation({ step, bits, radix }: { step: TraceStep | undefined; bits: string; radix: Radix }) {
  const operation = operations[step?.kind ?? 'initial'];

  return (
    <section className="panel operation-panel" aria-labelledby="operation-title">
      <div className="panel-heading">
        <h2 id="operation-title">Current operation</h2>
        <span className="opcode">{operation.opcode}</span>
      </div>
      <div>
        <div className="operation-context">
          {step ? <>k[{bits.length - 1 - step.bitIndex}] = <strong>{bits[step.bitIndex]}</strong></> : 'O = point at infinity'}
        </div>
        <h3>{operation.name}</h3>
        <OperationFormula step={step} />
        <OperationDetails step={step} radix={radix} />
      </div>
    </section>
  );
}

function Register({ symbol, name, tone, point, radix, tag }: {
  symbol: string;
  name: string;
  tone: 'input' | 'generator' | 'output';
  point: Point;
  radix: Radix;
  tag?: string;
}) {
  return (
    <div className={`point-register tone-${tone}`}>
      <h3><code>{symbol}</code><span>{name}</span>{tag && <small>{tag}</small>}</h3>
      {point ? (
        <dl className="coordinates">
          <div><dt>x</dt><dd><RegisterValue value={point.x} radix={radix} /></dd></div>
          <div><dt>y</dt><dd><RegisterValue value={point.y} radix={radix} /></dd></div>
        </dl>
      ) : <p className="register-infinity"><code>O</code> Point at infinity</p>}
    </div>
  );
}

export function PointRegisters({ step, radix, onRadixChange }: {
  step: TraceStep | undefined;
  radix: Radix;
  onRadixChange: (radix: Radix) => void;
}) {
  return (
    <section className="panel registers-panel" aria-labelledby="registers-title">
      <div className="panel-heading">
        <h2 id="registers-title">Point registers</h2>
        <select aria-label="Coordinate format" value={radix} onChange={(event) => onRadixChange(displayRadix(event.target.value))}>
          <option value="2">Binary</option>
          <option value="16">Hex</option>
          <option value="10">Decimal</option>
        </select>
      </div>
      {step && <Register symbol="R in" name="Accumulator before" tone="input" point={step.before} radix={radix} />}
      <Register symbol={step ? 'R out' : 'R'} name={step ? 'Accumulator after' : 'Accumulator'} tone="output" point={step?.after ?? null} radix={radix} />
      <Register symbol="G" name="Generator" tone="generator" point={GENERATOR} radix={radix} tag={step?.kind === 'add' ? 'Operand' : 'Constant'} />
      <div className="register-legend">
        <span className="tone-input"><i />Input</span>
        <span className="tone-generator"><i />Generator</span>
        <span className="tone-output"><i />Result</span>
      </div>
      <details className="field-prime">
        <summary>Field modulus p</summary>
        <RegisterValue value={FIELD_PRIME} radix={radix} />
      </details>
      <CurvePlot step={step} />
    </section>
  );
}
