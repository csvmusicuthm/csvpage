import React from 'react';
import {FONT_FAMILY} from '../fonts';

interface PhoneFrameProps {
  screenWidth: number;
  screenHeight: number;
  /** Height of iOS status-bar top spacer above the screenshot (default 48px) */
  statusBarHeight?: number;
  statusBarBg?: string;
  /** Diagonal specular sheen position; visible when within 0..1. */
  glintProgress?: number;
  children: React.ReactNode;
}

const BEZEL = 13;
const EDGE_LAYERS = 18;

export const PhoneFrame: React.FC<PhoneFrameProps> = ({
  screenWidth,
  screenHeight,
  statusBarHeight = 48,
  statusBarBg = '#f4f6f7',
  glintProgress = -1,
  children,
}) => {
  const outerW = screenWidth + BEZEL * 2;
  const outerH = screenHeight + BEZEL * 2;
  const outerRadius = 56;
  const innerRadius = 44;
  const showGlint = glintProgress >= 0 && glintProgress <= 1;
  const glintLeft = -45 + glintProgress * 190;

  return (
    <div
      style={{
        position: 'relative',
        width: outerW,
        height: outerH,
        transformStyle: 'preserve-3d',
      }}
    >
      {/* Layered titanium side-edge thickness */}
      {Array.from({length: EDGE_LAYERS}).map((_, i) => {
        const shade = 74 - i * 3;
        return (
          <div
            key={i}
            style={{
              position: 'absolute',
              inset: 0,
              borderRadius: outerRadius,
              backgroundColor: `rgb(${shade}, ${shade + 6}, ${shade + 2})`,
              transform: `translateZ(${-(i + 1) * 1}px)`,
            }}
          />
        );
      })}

      {/* Front face */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          padding: BEZEL,
          borderRadius: outerRadius,
          background: 'linear-gradient(145deg, #3a4540 0%, #121816 52%, #2a3430 100%)',
          boxShadow: 'inset 0 0 0 2px rgba(255, 255, 255, 0.2)',
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            width: screenWidth,
            height: screenHeight,
            borderRadius: innerRadius,
            overflow: 'hidden',
            position: 'relative',
            backgroundColor: statusBarBg,
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          {/* iOS status-bar spacer above the screenshot */}
          <div
            style={{
              height: statusBarHeight,
              width: '100%',
              backgroundColor: statusBarBg,
              position: 'relative',
              flexShrink: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0 28px',
              boxSizing: 'border-box',
              zIndex: 20,
            }}
          >
            <span
              style={{
                fontFamily: FONT_FAMILY,
                fontSize: 15,
                fontWeight: 700,
                color: '#16181a',
                letterSpacing: '-0.02em',
              }}
            >
              9:41
            </span>

            <div
              style={{
                position: 'absolute',
                top: 11,
                left: '50%',
                transform: 'translateX(-50%)',
                width: 106,
                height: 26,
                borderRadius: 999,
                backgroundColor: '#0c0f0e',
              }}
            />

            <div style={{display: 'flex', alignItems: 'center', gap: 6}}>
              <div style={{display: 'flex', alignItems: 'flex-end', gap: 2, height: 11}}>
                <span style={{width: 3, height: 4, borderRadius: 1, backgroundColor: '#16181a'}} />
                <span style={{width: 3, height: 6, borderRadius: 1, backgroundColor: '#16181a'}} />
                <span style={{width: 3, height: 9, borderRadius: 1, backgroundColor: '#16181a'}} />
                <span style={{width: 3, height: 11, borderRadius: 1, backgroundColor: '#16181a'}} />
              </div>
              <div
                style={{
                  width: 22,
                  height: 11,
                  borderRadius: 3.5,
                  border: '1.5px solid #16181a',
                  padding: 1.5,
                  boxSizing: 'border-box',
                }}
              >
                <div
                  style={{width: '100%', height: '100%', borderRadius: 1.5, backgroundColor: '#16181a'}}
                />
              </div>
            </div>
          </div>

          <div
            style={{
              flex: 1,
              width: '100%',
              position: 'relative',
              overflow: 'hidden',
              backgroundColor: statusBarBg,
            }}
          >
            {children}
          </div>

          {/* Static glass sheen */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              background:
                'linear-gradient(125deg, rgba(255,255,255,0.12) 0%, rgba(255,255,255,0.02) 28%, rgba(255,255,255,0) 48%)',
              zIndex: 25,
            }}
          />

          {/* Animated diagonal specular sheen */}
          {showGlint ? (
            <div
              style={{
                position: 'absolute',
                top: -100,
                bottom: -100,
                left: `${glintLeft}%`,
                width: '34%',
                transform: 'skewX(-22deg)',
                background:
                  'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.42) 50%, rgba(255,255,255,0) 100%)',
                pointerEvents: 'none',
                zIndex: 30,
              }}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
};
