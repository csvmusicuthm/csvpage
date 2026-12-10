import React from 'react';
import {STORE_URL, THEME} from '../config';
import {FONT_FAMILY} from '../fonts';

interface BrowserFrameProps {
  width: number;
  viewportHeight: number;
  /** Diagonal specular sheen position; visible when within 0..1. */
  glintProgress?: number;
  darkSurface?: boolean;
  children: React.ReactNode;
}

const CHROME_HEIGHT = 54;
const EDGE_LAYERS = 14;

export const BrowserFrame: React.FC<BrowserFrameProps> = ({
  width,
  viewportHeight,
  glintProgress = -1,
  darkSurface = false,
  children,
}) => {
  const totalHeight = CHROME_HEIGHT + viewportHeight;
  const showGlint = glintProgress >= 0 && glintProgress <= 1;
  const glintLeft = -40 + glintProgress * 180;

  return (
    <div
      style={{
        position: 'relative',
        width,
        height: totalHeight,
        transformStyle: 'preserve-3d',
      }}
    >
      {/* Layered side-edge thickness (aluminium slab) */}
      {Array.from({length: EDGE_LAYERS}).map((_, i) => {
        const shade = 214 - i * 7;
        return (
          <div
            key={i}
            style={{
              position: 'absolute',
              inset: 0,
              borderRadius: 24,
              backgroundColor: `rgb(${shade}, ${shade - 4}, ${shade - 12})`,
              transform: `translateZ(${-(i + 1) * 1.5}px)`,
            }}
          />
        );
      })}

      {/* Front face */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          borderRadius: 24,
          backgroundColor: '#ffffff',
          border: darkSurface
            ? '1.5px solid rgba(255, 255, 255, 0.28)'
            : '1.5px solid rgba(15, 45, 34, 0.16)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div
          style={{
            height: CHROME_HEIGHT,
            padding: '0 20px',
            background: THEME.cream,
            borderBottom: `1px solid ${THEME.border}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            position: 'relative',
            flexShrink: 0,
          }}
        >
          <div style={{display: 'flex', gap: 9, alignItems: 'center'}}>
            <span style={{width: 13, height: 13, borderRadius: 999, backgroundColor: '#ff5f57'}} />
            <span style={{width: 13, height: 13, borderRadius: 999, backgroundColor: '#febc2e'}} />
            <span style={{width: 13, height: 13, borderRadius: 999, backgroundColor: '#28c840'}} />
          </div>

          <div
            style={{
              position: 'absolute',
              left: '50%',
              transform: 'translateX(-50%)',
              height: 34,
              padding: '0 26px',
              borderRadius: 10,
              backgroundColor: '#ffffff',
              border: `2px solid ${THEME.gold}`,
              display: 'flex',
              alignItems: 'center',
              fontFamily: FONT_FAMILY,
              fontSize: 18,
              fontWeight: 700,
              color: THEME.green,
            }}
          >
            {STORE_URL}
          </div>

          <div style={{width: 56}} />
        </div>

        <div
          style={{
            width: '100%',
            height: viewportHeight,
            position: 'relative',
            overflow: 'hidden',
            backgroundColor: '#f4f6f7',
          }}
        >
          {children}
        </div>

        {/* Animated diagonal specular glass sheen across the whole face */}
        {showGlint ? (
          <div
            style={{
              position: 'absolute',
              top: -100,
              bottom: -100,
              left: `${glintLeft}%`,
              width: '28%',
              transform: 'skewX(-24deg)',
              background:
                'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.40) 50%, rgba(255,255,255,0) 100%)',
              pointerEvents: 'none',
              zIndex: 30,
            }}
          />
        ) : null}
      </div>
    </div>
  );
};
