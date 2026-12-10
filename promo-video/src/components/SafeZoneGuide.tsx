import React from 'react';
import {AbsoluteFill} from 'remotion';
import {FONT_FAMILY} from '../fonts';
import {IG_GRID, SAFE, SAFE_BOX, VIDEO_WIDTH} from '../config';

interface SafeZoneGuideProps {
  show: boolean;
}

export const SafeZoneGuide: React.FC<SafeZoneGuideProps> = ({show}) => {
  if (!show) {
    return null;
  }

  return (
    <AbsoluteFill
      style={{
        pointerEvents: 'none',
        zIndex: 999,
        fontFamily: FONT_FAMILY,
      }}
    >
      {/* 3:4 IG Profile Grid Crop (y: 240–1680) */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: IG_GRID.top,
          width: VIDEO_WIDTH,
          height: IG_GRID.height,
          borderTop: '3px dashed rgba(217, 119, 6, 0.85)',
          borderBottom: '3px dashed rgba(217, 119, 6, 0.85)',
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            position: 'absolute',
            right: 18,
            top: 8,
            backgroundColor: 'rgba(217, 119, 6, 0.9)',
            color: '#fff',
            fontSize: 18,
            fontWeight: 700,
            padding: '4px 10px',
            borderRadius: 6,
          }}
        >
          3:4 IG Grid Crop (y: {IG_GRID.top}–{IG_GRID.bottom})
        </div>
      </div>

      {/* Reels Safe Zone Box (80, 270, 950, 1248) */}
      <div
        style={{
          position: 'absolute',
          left: SAFE.left,
          top: SAFE.top,
          width: SAFE_BOX.width,
          height: SAFE_BOX.height,
          border: '3px dashed rgba(29, 110, 140, 0.92)',
          backgroundColor: 'rgba(29, 110, 140, 0.04)',
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: 10,
            top: 10,
            backgroundColor: 'rgba(29, 110, 140, 0.92)',
            color: '#fff',
            fontSize: 18,
            fontWeight: 700,
            padding: '4px 10px',
            borderRadius: 6,
          }}
        >
          SAFE ({SAFE_BOX.width}×{SAFE_BOX.height} · center {SAFE_BOX.centerX}, {SAFE_BOX.centerY})
        </div>

        {/* Center crosshair inside SAFE */}
        <div
          style={{
            position: 'absolute',
            left: '50%',
            top: 0,
            bottom: 0,
            width: 1,
            borderLeft: '2px dotted rgba(29, 110, 140, 0.45)',
          }}
        />
        <div
          style={{
            position: 'absolute',
            top: '50%',
            left: 0,
            right: 0,
            height: 1,
            borderTop: '2px dotted rgba(29, 110, 140, 0.45)',
          }}
        />
      </div>
    </AbsoluteFill>
  );
};
