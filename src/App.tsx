import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import {
  ArrowRight, ArrowUpRight, Check, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight,
  Copy, Pause, Play, SkipBack, SkipForward,
} from 'lucide-react';
import { ScalarMatrix } from './BinaryMatrix';
import { CurrentOperation, displayRadix, PointRegisters, TraceLog } from './StepInspector';
import {
  encodePublicKey, formatField, ORDER, parseScalar, randomScalarHex, traceMultiplication,
  type AffinePoint, type Radix,
} from './secp256k1';

const SEC1 = 'https://www.secg.org/sec1-v2.pdf';
const SEC2 = 'https://www.secg.org/sec2-v2.pdf#page=13';

const jumps = [
  { icon: SkipBack, label: 'First step', offset: -Infinity },
  { icon: ChevronsLeft, label: 'Back 10 steps', offset: -10 },
  { icon: ChevronLeft, label: 'Previous step', offset: -1 },
  { icon: ChevronRight, label: 'Next step', offset: 1 },
  { icon: ChevronsRight, label: 'Forward 10 steps', offset: 10 },
  { icon: SkipForward, label: 'Last step', offset: Infinity },
];

function Playback({
  cursor, total, speed, playing, onSpeedChange, onToggle, onSeek,
}: {
  cursor: number;
  total: number;
  speed: number;
  playing: boolean;
  onSpeedChange: (speed: number) => void;
  onToggle: () => void;
  onSeek: (cursor: number) => void;
}) {
  const ended = total > 0 && cursor === total;
  const playLabel = playing ? 'Pause' : ended ? 'Replay' : 'Play';

  function jumpButton({ icon: Icon, label, offset }: (typeof jumps)[number]) {
    return (
      <button
        key={label}
        type="button"
        className={offset === 1 ? 'icon-button next-button' : 'icon-button'}
        aria-label={label}
        title={label}
        disabled={offset < 0 ? cursor === 0 : cursor === total}
        onClick={() => onSeek(cursor + offset)}
      >
        <Icon size={16} aria-hidden="true" />
      </button>
    );
  }

  return (
    <div className="playback-controls" role="group" aria-label="Playback controls">
      <div className="transport">
        {jumps.slice(0, 4).map(jumpButton)}
        <button className="play-button" type="button" disabled={!total} onClick={onToggle}>
          {playing ? <Pause size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
          {playLabel}
        </button>
        {jumps.slice(4).map(jumpButton)}
      </div>
      <select aria-label="Playback speed" value={speed} onChange={(event) => onSpeedChange(Number(event.target.value))}>
        <option value={0.5}>0.5×</option>
        <option value={1}>1×</option>
        <option value={2}>2×</option>
        <option value={4}>4×</option>
      </select>
    </div>
  );
}

function PublicKeyValue({ encoded, compressed }: { encoded: string; compressed: boolean }) {
  const [copyStatus, setCopyStatus] = useState('');

  async function copyKey() {
    try {
      await navigator.clipboard.writeText(encoded);
      setCopyStatus('Copied');
    } catch {
      setCopyStatus('Copy unavailable. Select the key to copy it manually.');
    }
  }

  return (
    <div className="result-content">
      <div className="result-code">
        <code>{encoded}</code>
        <button type="button" className="icon-button" aria-label="Copy public key" title="Copy public key" onClick={copyKey}>
          {copyStatus === 'Copied' ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
        </button>
      </div>
      <p>
        {compressed
          ? '33 bytes · 02 for even y or 03 for odd y, followed by x'
          : '65 bytes · 04 followed by x and y'}
      </p>
      <span role="status">{copyStatus}</span>
    </div>
  );
}

function PublicKey({ point, finished, onFinish }: {
  point: AffinePoint | undefined; finished: boolean; onFinish: () => void;
}) {
  const [compressed, setCompressed] = useState(true);
  const encoded = point && finished ? encodePublicKey(point, compressed) : undefined;

  return (
    <section className="panel result-panel" aria-labelledby="public-key-heading">
      <div className="panel-heading">
        <h2 id="public-key-heading">Public key <span className="tone-output">Q</span></h2>
        {encoded ? (
          <select
            aria-label="Public key encoding"
            value={compressed ? 'compressed' : 'uncompressed'}
            onChange={(event) => setCompressed(event.target.value === 'compressed')}
          >
            <option value="compressed">Compressed</option>
            <option value="uncompressed">Uncompressed</option>
          </select>
        ) : (
          <button type="button" className="link-button" disabled={!point} onClick={onFinish}>
            Show result <ArrowRight size={14} aria-hidden="true" />
          </button>
        )}
      </div>
      {encoded
        ? <PublicKeyValue key={encoded} encoded={encoded} compressed={compressed} />
        : <p className="empty-message">Available after the final operation.</p>}
    </section>
  );
}

function CurveGuide() {
  return (
    <details id="curve-guide" className="panel curve-guide">
      <summary>Curve guide</summary>
      <div className="guide-content">
        <p><code>y² ≡ x³ + 7 (mod p)</code> defines the curve over the prime field.</p>
        <p><code>n · G = O</code> gives the order of the generator. Valid scalars satisfy <code>1 ≤ k &lt; n</code>.</p>
        <p>Order <code>n = {formatField(ORDER)}</code></p>
        <p><code>h = 1</code> is the cofactor.</p>
        <div className="reference-links">
          <a href={SEC1} target="_blank" rel="noreferrer">SEC 1 encoding <ArrowUpRight size={13} aria-hidden="true" /></a>
          <a href={SEC2} target="_blank" rel="noreferrer">SEC 2 parameters <ArrowUpRight size={13} aria-hidden="true" /></a>
        </div>
      </div>
    </details>
  );
}

export default function App() {
  const [input, setInput] = useState('');
  const [inputRadix, setInputRadix] = useState<Radix>(10);
  const [pointRadix, setPointRadix] = useState<Radix>(2);
  const [cursor, setCursor] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);

  const parsed = useMemo(() => parseScalar(input, inputRadix), [input, inputRadix]);
  const trace = useMemo(() => parsed.scalar === undefined ? undefined : traceMultiplication(parsed.scalar), [parsed.scalar]);
  const bits = trace?.bits ?? '';
  const total = trace?.steps.length ?? 0;
  // Give the disabled slider a nonzero maximum so React can track the reset to zero.
  const sliderMax = Math.max(1, total);
  const step = trace?.steps[cursor - 1];
  const finished = total > 0 && cursor === total;
  const progress = total ? cursor / total * 100 : 0;
  const error = input.trim() ? parsed.error : undefined;

  useEffect(() => {
    if (!playing || cursor >= total) return;
    const timer = window.setTimeout(() => {
      if (cursor + 1 === total) setPlaying(false);
      setCursor(cursor + 1);
    }, 720 / speed);
    return () => window.clearTimeout(timer);
  }, [cursor, playing, speed, total]);

  function moveTo(index: number) {
    setPlaying(false);
    setCursor(Math.max(0, Math.min(total, index)));
  }

  function updateInput(value: string) {
    setInput(value);
    moveTo(0);
  }

  function loadRandomExample() {
    const hex = randomScalarHex();
    setInputRadix(16);
    updateInput(hex);
  }

  function changeInputRadix(radix: Radix) {
    setInputRadix(radix);
    if (parsed.scalar !== undefined) {
      setInput(parsed.scalar.toString(radix));
    } else {
      moveTo(0);
    }
  }

  function togglePlayback() {
    if (finished) setCursor(0);
    setPlaying(!playing);
  }

  return (
    <>
      <a className="skip-link" href="#visualizer">Skip to trace</a>
      <header className="top-bar">
        <div className="container">
          <div className="command-bar">
            <div className="scalar-entry">
              <select
                aria-label="Scalar input base"
                value={inputRadix}
                onChange={(event) => changeInputRadix(displayRadix(event.target.value))}
              >
                <option value="10">Decimal</option>
                <option value="16">Hex</option>
                <option value="2">Binary</option>
              </select>
              <input
                id="scalar-input"
                type="text"
                inputMode={inputRadix === 16 ? 'text' : 'numeric'}
                autoComplete="off"
                spellCheck={false}
                value={input}
                placeholder="Enter a scalar"
                aria-label="Scalar input k"
                aria-invalid={Boolean(error)}
                aria-describedby={error ? 'scalar-error' : undefined}
                onChange={(event) => updateInput(event.target.value)}
              />
            </div>
            <Playback cursor={cursor} total={total} speed={speed} playing={playing}
              onSpeedChange={setSpeed} onToggle={togglePlayback} onSeek={moveTo} />
            <output className="step-counter" htmlFor="trace-position">Step <strong>{cursor}</strong><span> / {total}</span></output>
          </div>

          <div className="title-bar">
            <h1>secp256k1</h1>
            <code>Q = k · G</code>
            <a href={SEC2} target="_blank" rel="noreferrer">SEC 2 <ArrowUpRight size={12} aria-hidden="true" /></a>
          </div>

          <div className="bar-secondary">
            <div className="examples" role="group" aria-label="Example scalar">
              <span>Example</span>
              <button type="button" onClick={loadRandomExample}>Random 32-byte</button>
            </div>
            <input
              id="trace-position"
              className="trace-position"
              type="range"
              style={{ '--trace-fill': `${progress}%` } as CSSProperties}
              min={0}
              max={sliderMax}
              value={cursor}
              disabled={!trace}
              aria-label="Playback position"
              aria-valuetext={`Step ${cursor} of ${total}`}
              onChange={(event) => moveTo(Number(event.target.value))}
            />
          </div>
          {error && <p id="scalar-error" className="scalar-error" role="status">{error}</p>}
        </div>
      </header>

      <main id="visualizer" className="container workspace">
        <div className="workbench">
          <div className="scalar-column">
            <ScalarMatrix bits={bits} activeBit={step?.bitIndex} onSelectBit={(index) => moveTo(index * 2 + 1)} />
            <TraceLog bits={bits} cursor={cursor} />
          </div>
          <div className="operation-column">
            <CurrentOperation step={step} bits={bits} radix={pointRadix} />
            <PublicKey point={trace?.result} finished={finished} onFinish={() => moveTo(total)} />
          </div>
          <PointRegisters step={step} radix={pointRadix} onRadixChange={setPointRadix} />
        </div>
        <footer className="workspace-footer">
          <CurveGuide />
          <p className="inspiration-credit">
            Inspired by <a href="https://sha256algorithm.com/" target="_blank" rel="noreferrer">https://sha256algorithm.com/</a>
          </p>
        </footer>
      </main>
    </>
  );
}
