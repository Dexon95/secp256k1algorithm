import { type KeyboardEvent, useRef } from 'react';
import HelpTooltip from './HelpTooltip';
import { formatField, type Radix } from './secp256k1';

const FIELD_BITS = 256;
const ROW_BITS = 32;
const BYTE_BITS = 8;
const ROW_OFFSETS = Array.from({ length: FIELD_BITS / ROW_BITS }, (_, index) => index * ROW_BITS);
const BYTE_OFFSETS = Array.from({ length: ROW_BITS / BYTE_BITS }, (_, index) => index * BYTE_BITS);

export function RegisterValue({ value, radix }: { value: bigint; radix: Radix }) {
  if (radix !== 2) return <code className="numeric-value">{formatField(value, radix)}</code>;

  const bits = value.toString(2).padStart(FIELD_BITS, '0');
  return (
    <code className="register-matrix">
      {ROW_OFFSETS.map((row) => (
        <span className="register-line" key={row}>
          {BYTE_OFFSETS.map((byte) => (
            <span key={byte}>{bits.slice(row + byte, row + byte + BYTE_BITS)}</span>
          ))}
        </span>
      ))}
    </code>
  );
}

export function ScalarMatrix({ bits, activeBit, onSelectBit }: {
  bits: string;
  activeBit: number | undefined;
  onSelectBit: (index: number) => void;
}) {
  const matrix = useRef<HTMLDivElement>(null);
  const padding = FIELD_BITS - bits.length;
  const field = bits.padStart(FIELD_BITS, bits ? '0' : '·');

  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const nextIndex = {
      ArrowLeft: index - 1,
      ArrowRight: index + 1,
      ArrowUp: index - ROW_BITS,
      ArrowDown: index + ROW_BITS,
      Home: 0,
      End: bits.length - 1,
    }[event.key];
    if (nextIndex === undefined) return;
    event.preventDefault();
    if (nextIndex < 0 || nextIndex >= bits.length) return;

    onSelectBit(nextIndex);
    matrix.current?.querySelector<HTMLButtonElement>(`[data-bit="${nextIndex}"]`)?.focus();
  }

  return (
    <section className="panel scalar-panel" aria-labelledby="scalar-matrix-title">
      <div className="panel-heading">
        <h2 id="scalar-matrix-title">Scalar matrix</h2>
        <span className="header-meta">k <span aria-hidden="true">/</span> 256 bits</span>
      </div>
      <div>
        <div className="matrix-direction">
          <HelpTooltip description="Most significant bit. It has the highest place value.">
            {(id) => <abbr className="matrix-term" tabIndex={0} aria-describedby={id}>MSB</abbr>}
          </HelpTooltip>
          <span className="matrix-direction-line" aria-hidden="true" />
          <HelpTooltip description="Least significant bit. It has the lowest place value." align="end">
            {(id) => <abbr className="matrix-term" tabIndex={0} aria-describedby={id}>LSB</abbr>}
          </HelpTooltip>
        </div>
        <div className="scalar-matrix" ref={matrix} role="group" aria-label="Scalar bits, most significant first">
          {ROW_OFFSETS.map((row) => {
            const activeOffset = activeBit === undefined ? -1 : padding + activeBit;
            return (
              <div key={row} className={'scalar-line' + (activeOffset >= row && activeOffset < row + ROW_BITS ? ' current-line' : '')}>
                <span className="scalar-offset" aria-hidden="true">{FIELD_BITS - 1 - row}</span>
                {BYTE_OFFSETS.map((byte) => (
                  <span className="scalar-byte" key={byte}>
                    {[...field.slice(row + byte, row + byte + BYTE_BITS)].map((bit, column) => {
                      const offset = row + byte + column;
                      const index = offset - padding;
                      if (index < 0) return <span key={column} className="padding-bit" aria-hidden="true">{bit}</span>;

                      const current = index === activeBit;
                      const read = activeBit !== undefined && index < activeBit;
                      return (
                        <button
                          key={column}
                          type="button"
                          className={current ? 'current-bit' : read ? 'read-bit' : 'unread-bit'}
                          aria-label={`Inspect bit ${FIELD_BITS - 1 - offset}, value ${bit}`}
                          aria-current={current ? 'step' : undefined}
                          tabIndex={index === (activeBit ?? 0) ? 0 : -1}
                          data-bit={index}
                          onClick={() => onSelectBit(index)}
                          onKeyDown={(event) => moveFocus(event, index)}
                        >
                          {bit}
                        </button>
                      );
                    })}
                  </span>
                ))}
              </div>
            );
          })}
        </div>
        <div className="matrix-footer">
          <span>{bits ? `${bits.length} significant ${bits.length === 1 ? 'bit' : 'bits'}` : 'Awaiting scalar'}</span>
          <span className="matrix-active-key"><i aria-hidden="true" /> Active bit</span>
        </div>
      </div>
    </section>
  );
}
