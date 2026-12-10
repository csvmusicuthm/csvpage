import React from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';
import {THEME} from '../config';

interface BackdropProps {
  mode: 'green' | 'cream';
  staticMode?: boolean;
  /** -1..1: shifts the key light with the camera / device rotation. */
  lightShift?: number;
}

const GRAIN =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='220' height='220'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 0.9 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")";

/** Studio backdrop: soft key-light spotlight, edge vignette, floor falloff, drifting film grain. */
export const Backdrop: React.FC<BackdropProps> = ({mode, staticMode = false, lightShift = 0}) => {
  const frame = useCurrentFrame();
  const t = staticMode ? 0 : frame;
  const lx = 50 + lightShift * 14 + Math.sin(t / 70) * 5;
  const ly = 34 + Math.cos(t / 90) * 3;
  const isGreen = mode === 'green';

  const base = isGreen ? THEME.green : THEME.cream;
  const spot = isGreen ? 'rgba(62, 128, 98, 0.62)' : 'rgba(255, 255, 255, 0.95)';
  const edge = isGreen ? 'rgba(2, 10, 7, 0.78)' : 'rgba(168, 148, 108, 0.34)';
  const floor = isGreen ? 'rgba(0, 0, 0, 0.5)' : 'rgba(120, 100, 60, 0.18)';

  return (
    <AbsoluteFill style={{backgroundColor: base, overflow: 'hidden'}}>
      {/* Key spotlight */}
      <div
        style={{
          position: 'absolute',
          inset: -200,
          background: `radial-gradient(900px 1000px at ${lx}% ${ly}%, ${spot} 0%, rgba(0,0,0,0) 72%)`,
        }}
      />
      {/* Subtle warm rim from low right, shifts opposite to the key */}
      <div
        style={{
          position: 'absolute',
          inset: -200,
          background: `radial-gradient(520px 520px at ${88 - lightShift * 10}% 78%, rgba(201, 162, 75, ${isGreen ? 0.16 : 0.2}) 0%, rgba(201,162,75,0) 70%)`,
        }}
      />
      {/* Vignette */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: `radial-gradient(ellipse at 50% 42%, rgba(0,0,0,0) 40%, ${edge} 100%)`,
        }}
      />
      {/* Floor falloff */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: 520,
          background: `linear-gradient(180deg, rgba(0,0,0,0) 0%, ${floor} 100%)`,
        }}
      />
      {/* Film grain */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage: GRAIN,
          backgroundSize: '220px 220px',
          backgroundPosition: `${(t * 37) % 220}px ${(t * 53) % 220}px`,
          opacity: isGreen ? 0.07 : 0.06,
          mixBlendMode: 'overlay',
        }}
      />
    </AbsoluteFill>
  );
};
