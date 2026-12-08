import { useEffect, useRef } from 'react';
import { type TraceStep } from './secp256k1';

interface RealPoint {
  x: number;
  y: number;
}

type Illustration = 'initial' | 'double' | 'add' | 'double-infinity' | 'add-infinity' | 'vertical' | 'skip';

const xMin = -2.25;
const xMax = 3.2;
const yMax = 5;
const inset = 12;

const explanations: Record<Illustration, string> = {
  initial: 'The accumulator starts at the point at infinity.',
  double: 'Follow the tangent to the third intersection, then reflect it across the x-axis.',
  add: 'Draw a secant through the two points, then reflect the third intersection across the x-axis.',
  'double-infinity': 'Doubling the point at infinity leaves it at infinity.',
  'add-infinity': 'Adding the generator to the point at infinity returns the generator.',
  vertical: 'Opposite points lie on a vertical line and add to the point at infinity.',
  skip: 'The zero bit keeps the doubled point.',
};

function illustrationFor(step: TraceStep | undefined): Illustration {
  if (!step) return 'initial';
  if (step.kind === 'skip') return 'skip';
  if (step.calculation.rule === 'identity') return step.kind === 'double' ? 'double-infinity' : 'add-infinity';
  if (step.calculation.rule === 'vertical') return 'vertical';
  return step.calculation.rule === 'tangent' ? 'double' : 'add';
}

const pointAt = (x: number): RealPoint => ({ x, y: Math.sqrt(x ** 3 + 7) });

function drawGeometry(canvas: HTMLCanvasElement, illustration: Illustration) {
  const { clientWidth: width, clientHeight: height } = canvas;
  if (width <= 2 * inset || height <= 2 * inset) return;

  const density = window.devicePixelRatio;
  const pixelWidth = Math.round(width * density);
  const pixelHeight = Math.round(height * density);
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;

  const context = canvas.getContext('2d');
  if (!context) return;
  const ctx = context;
  const projectX = (x: number) => inset + (x - xMin) / (xMax - xMin) * (width - 2 * inset);
  const projectY = (y: number) => height / 2 - y / yMax * (height / 2 - inset);

  const styles = getComputedStyle(canvas);
  const input = styles.getPropertyValue('--blue').trim();
  const generator = styles.getPropertyValue('--green').trim();
  const result = styles.getPropertyValue('--result').trim();
  const construction = styles.getPropertyValue('--amber').trim();
  const muted = styles.getPropertyValue('--muted').trim();
  const axis = styles.getPropertyValue('--plot-axis').trim();
  const grid = styles.getPropertyValue('--plot-grid').trim();

  ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.font = `${width >= 550 ? 12 : 10}px "IBM Plex Mono", monospace`;

  function segment(from: RealPoint, to: RealPoint, color: string, dash: number[] = []) {
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.setLineDash(dash);
    ctx.moveTo(projectX(from.x), projectY(from.y));
    ctx.lineTo(projectX(to.x), projectY(to.y));
    ctx.stroke();
    ctx.setLineDash([]);
  }

  for (let x = -2; x <= 3; x++) {
    segment({ x, y: -yMax }, { x, y: yMax }, x === 0 ? axis : grid);
  }
  for (let y = -4; y <= 4; y++) {
    segment({ x: xMin, y }, { x: xMax, y }, y === 0 ? axis : grid);
  }
  ctx.fillStyle = muted;
  ctx.fillText('x', width - 10, projectY(0) - 4);
  ctx.fillText('y', projectX(0) + 4, inset);

  ctx.beginPath();
  ctx.strokeStyle = styles.getPropertyValue('--accent').trim();
  ctx.lineWidth = 1.5;
  // Parameterize by y so both branches join at the point where y = 0.
  for (let pixel = inset; pixel <= height - inset; pixel++) {
    const y = (height / 2 - pixel) / (height / 2 - inset) * yMax;
    const x = projectX(Math.cbrt(y ** 2 - 7));
    if (pixel === inset) ctx.moveTo(x, pixel);
    else ctx.lineTo(x, pixel);
  }
  ctx.stroke();

  function marker(point: RealPoint, label: string, color: string, ring = color) {
    const x = projectX(point.x);
    const y = projectY(point.y);
    ctx.beginPath();
    ctx.arc(x, y, 3.25, 0, 2 * Math.PI);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = ring;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillText(label, x + 7, y - 5);
  }

  if (illustration === 'initial' || illustration === 'double-infinity') return;
  if (illustration === 'add-infinity') {
    marker(pointAt(0.9), 'G = R out', generator, result);
    return;
  }
  if (illustration === 'skip') {
    marker(pointAt(0.9), 'R in = R out', input, result);
    return;
  }
  if (illustration === 'vertical') {
    const first = pointAt(0.9);
    const opposite = { x: first.x, y: -first.y };
    segment({ x: first.x, y: -yMax }, { x: first.x, y: yMax }, construction, [4, 3]);
    marker(first, 'R in', input);
    marker(opposite, 'G', generator);
    return;
  }

  const doubling = illustration === 'double';
  const first = pointAt(doubling ? 0.9 : -1.45);
  const second = doubling ? first : pointAt(1.45);
  const slope = doubling
    ? 3 * first.x ** 2 / (2 * first.y)
    : (second.y - first.y) / (second.x - first.x);
  const resultX = slope ** 2 - first.x - second.x;
  const third = { x: resultX, y: first.y + slope * (resultX - first.x) };
  const reflected = { x: resultX, y: -third.y };

  const lineXMin = Math.max(xMin, first.x + (-yMax - first.y) / slope);
  const lineXMax = Math.min(xMax, first.x + (yMax - first.y) / slope);
  segment(
    { x: lineXMin, y: first.y + slope * (lineXMin - first.x) },
    { x: lineXMax, y: first.y + slope * (lineXMax - first.x) },
    construction, [4, 3],
  );
  segment(third, reflected, muted, [2, 3]);
  marker(third, '−R out', muted);
  marker(first, 'R in', input);
  if (!doubling) marker(second, 'G', generator);
  marker(reflected, 'R out', result);
}

export default function CurveGeometry({ step }: { step: TraceStep | undefined }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const illustration = illustrationFor(step);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;

    const redraw = () => drawGeometry(element, illustration);
    redraw();

    const observer = new ResizeObserver(redraw);
    observer.observe(element);
    return () => observer.disconnect();
  }, [illustration]);

  return (
    <figure className="curve-figure">
      <div className="curve-canvas-frame">
        <canvas className="curve-canvas" ref={canvas} aria-hidden="true" />
      </div>
      <figcaption>
        <strong>Real-number illustration · y² = x³ + 7</strong>
        <span>{explanations[illustration]}</span>
      </figcaption>
    </figure>
  );
}
