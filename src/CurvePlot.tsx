import { Fragment, useState, type CSSProperties, type PointerEvent } from 'react';
import CurveGeometry from './CurveGeometry';
import HelpTooltip from './HelpTooltip';
import { FIELD_PRIME, formatField, GENERATOR, type AffinePoint, type Point, type TraceStep } from './secp256k1';

type PointRole = 'input' | 'generator' | 'output';
interface PointLabel {
  name: string;
  role: PointRole;
}

const roleColors: Record<PointRole, string> = {
  input: 'var(--blue)',
  generator: 'var(--green)',
  output: 'var(--result)',
};

const maxCoordinate = Number(FIELD_PRIME - 1n);

function FieldMarker({ point, pointKey, labels, pointerHovered }: {
  point: AffinePoint;
  pointKey: string;
  labels: PointLabel[];
  pointerHovered: boolean;
}) {
  const x = Number(point.x) / maxCoordinate;
  const y = Number(point.y) / maxCoordinate;
  const label = labels.map(({ name }) => name).join(' = ');
  const fill = roleColors[labels[0].role];
  const ring = labels.length > 1 ? roleColors[labels[labels.length - 1].role] : 'var(--surface)';

  return (
    <span
      className="field-marker"
      data-lower-half={y < 0.5 || undefined}
      data-pointer-hovered={pointerHovered || undefined}
      style={{ left: `${x * 100}%`, bottom: `${y * 100}%` }}
    >
      <HelpTooltip
        align={x > 0.5 ? 'end' : 'start'}
        pointerHovered={pointerHovered}
        description={(
          <>
            <strong>{label}</strong>
            <span className="plot-coordinate">x {formatField(point.x)}</span>
            <span className="plot-coordinate">y {formatField(point.y)}</span>
          </>
        )}
      >
        {(id) => (
          <span
            className="field-marker-target"
            data-point-key={pointKey}
            role="img"
            aria-label={label}
            aria-describedby={id}
            tabIndex={0}
            style={{ '--marker-fill': fill, '--marker-ring': ring } as CSSProperties}
          />
        )}
      </HelpTooltip>
    </span>
  );
}

function ActualCoordinates({ step }: { step: TraceStep | undefined }) {
  const [hoveredPointKey, setHoveredPointKey] = useState<string>();
  const points: (PointLabel & { point: Point })[] = [
    { name: 'G', role: 'generator', point: GENERATOR },
    { name: step ? 'R out' : 'R', role: 'output', point: step?.after ?? null },
  ];
  if (step) points.unshift({ name: 'R in', role: 'input', point: step.before });

  const finite = new Map<string, { point: AffinePoint; labels: PointLabel[] }>();
  const atInfinity: PointLabel[] = [];

  for (const { point, ...label } of points) {
    if (point === null) {
      atInfinity.push(label);
      continue;
    }
    const key = `${point.x}:${point.y}`;
    const existing = finite.get(key);
    if (existing) existing.labels.push(label);
    else finite.set(key, { point, labels: [label] });
  }

  function inspectPointer(event: PointerEvent<HTMLDivElement>) {
    if (event.target instanceof Element && event.target.closest('.help-tooltip')) return;

    // Overlapping targets are selected by distance from the pointer to their centers.
    let nearestKey: string | undefined;
    let nearestDistance = Infinity;
    for (const target of event.currentTarget.querySelectorAll<HTMLElement>('[data-point-key]')) {
      const { left, top, width, height } = target.getBoundingClientRect();
      const distance = Math.hypot(event.clientX - left - width / 2, event.clientY - top - height / 2);
      if (distance <= width / 2 && distance < nearestDistance) {
        nearestKey = target.dataset.pointKey;
        nearestDistance = distance;
      }
    }
    setHoveredPointKey(nearestKey);
  }

  return (
    <figure className="curve-figure">
      <div
        className="field-plot"
        onPointerEnter={inspectPointer}
        onPointerMove={inspectPointer}
        onPointerLeave={() => setHoveredPointKey(undefined)}
      >
        <div className="field-plot-area" role="group" aria-label="Finite-field coordinates from zero to p minus one on both axes">
          <span className="field-axis origin" aria-hidden="true">0</span>
          <span className="field-axis x-end" aria-hidden="true">x · p−1</span>
          <span className="field-axis y-end" aria-hidden="true">y · p−1</span>
          {[...finite.entries()].map(([key, { point, labels }]) => (
            <FieldMarker
              key={labels.map(({ role }) => role).join('-')}
              point={point}
              pointKey={key}
              labels={labels}
              pointerHovered={key === hoveredPointKey}
            />
          ))}
        </div>
      </div>
      <figcaption>
        <strong>Finite-field coordinates</strong>
        <span>Hover or focus a point for its exact hex values.</span>
        {atInfinity.length > 0 && (
          <span>
            At infinity · {atInfinity.map(({ name, role }, index) => (
              <Fragment key={role}>
                {index > 0 && ', '}
                <code className={`tone-${role}`}>{name}</code>
              </Fragment>
            ))}
          </span>
        )}
      </figcaption>
    </figure>
  );
}

export default function CurvePlot({ step }: { step: TraceStep | undefined }) {
  const [view, setView] = useState('geometry');

  return (
    <section className="curve-plot" aria-labelledby="curve-plot-title">
      <div className="panel-heading">
        <h2 id="curve-plot-title">Curve plot</h2>
        <select aria-label="Curve plot view" value={view} onChange={(event) => setView(event.target.value)}>
          <option value="geometry">Curve geometry</option>
          <option value="coordinates">Actual coordinates</option>
        </select>
      </div>
      {view === 'geometry' ? <CurveGeometry step={step} /> : <ActualCoordinates step={step} />}
    </section>
  );
}
