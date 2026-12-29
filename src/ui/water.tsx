/**
 * The rowing course behind the workout timer: water, buoy lines and a single
 * scull seen from above. It only animates with CSS transforms, so it costs the
 * phone next to nothing during a 45-minute session.
 */
import type { CSSProperties } from 'react';

export type Effort = 'hard' | 'easy' | 'still';

/** Seconds for the water to move one wave pattern, per effort. */
const FLOW_SEC: Record<Effort, number> = { hard: 5, easy: 9, still: 40 };

export function Water({ effort, paused }: { effort: Effort; paused: boolean }) {
  return (
    <div className={`water water--${effort}${paused ? ' is-paused' : ''}`} style={{ '--flow': `${FLOW_SEC[effort]}s` } as CSSProperties} aria-hidden="true">
      <div className="water__waves" />
      <div className="water__buoys water__buoys--left" />
      <div className="water__buoys water__buoys--right" />
    </div>
  );
}

function Oar({ side }: { side: 1 | -1 }) {
  return (
    <g transform={`translate(${side * 6} 0) scale(${side} 1)`}>
      <g className="scull__oar">
        <path d="M0 0L66 0" stroke="#e9c792" strokeWidth="4.5" />
        <path d="M62-6L88-5V6L62 5Z" fill="#f4b81f" />
      </g>
    </g>
  );
}

/** The boat. `strokeSec` is the length of one stroke; without it the oars rest. */
export function Scull({ strokeSec, paused }: { strokeSec?: number; paused: boolean }) {
  return (
    <svg
      className={`scull${strokeSec ? ' scull--rowing' : ''}${paused ? ' is-paused' : ''}`}
      style={strokeSec ? ({ '--stroke': `${strokeSec}s` } as CSSProperties) : undefined}
      viewBox="-100 -112 200 224"
      aria-hidden="true"
    >
      <g className="scull__hull">
        <Oar side={-1} />
        <Oar side={1} />
        <path d="M0-108Q12-44 11 0T0 108Q-12 44-11 0T0-108Z" fill="#fff3d8" />
        <path d="M0-108Q6-80 8-60H-8Q-6-80 0-108Z" fill="#e8402a" />
        <rect x="-8" y="-28" width="16" height="58" rx="8" fill="#7d2f1c" />
        <g className="scull__rower">
          <path d="M-6 2L-8-14M6 2L8-14" stroke="#f1c59b" strokeWidth="5" strokeLinecap="round" />
          <circle r="10" fill="#f1c59b" />
          <path d="M-10-1a10 10 0 0 1 20 0Z" fill="#f4b81f" />
        </g>
      </g>
    </svg>
  );
}

/** The boathouse doors, which swing out of the way when a workout starts. */
export function BoathouseDoors() {
  return (
    <div className="doors" aria-hidden="true">
      <span className="doors__leaf doors__leaf--left" />
      <span className="doors__leaf doors__leaf--right" />
    </div>
  );
}
