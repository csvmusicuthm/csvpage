import React from 'react';
import {AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {ASSET_FILES} from '../assets';
import {AssetOrPlaceholder} from '../components/AssetOrPlaceholder';
import {Backdrop} from '../components/Backdrop';
import {BrowserFrame} from '../components/BrowserFrame';
import {Device3D} from '../components/Device3D';
import {MOTION, SAFE, SAFE_BOX, THEME} from '../config';
import {FONT_FAMILY, FONT_FAMILY_ZH} from '../fonts';

/**
 * Frames 0–90: hard slam of "全新上线 · NOW LIVE" while a macro-zoomed, steeply angled
 * browser slices diagonally across the lower two-thirds.
 */
export const Scene1Hook: React.FC = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();

  const slam = spring({frame, fps, config: MOTION.punchSpring});
  const pop = spring({frame: Math.max(0, frame - 10), fps, config: MOTION.snappySpring});

  const t = interpolate(frame, [10, 90], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const rotY = interpolate(t, [0, 1], [-32, -22]);
  const rotX = interpolate(t, [0, 1], [18, 11]);
  const rotZ = interpolate(t, [0, 1], [-8, -3]);
  const scale = interpolate(t, [0, 1], [1.45, 1.58]);
  // Diagonal slice: lower-left -> upper-right
  const x = interpolate(t, [0, 1], [-330, 170]);
  const y = interpolate(t, [0, 1], [170, -60]) + interpolate(pop, [0, 1], [260, 0]);

  const whip = interpolate(frame, [80, 90], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: MOTION.whipIn,
  });

  const glint = interpolate(frame, [12, 70], [-0.1, 1.1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <AbsoluteFill
      style={{
        transform: `scale(${interpolate(whip, [0, 1], [1, 1.25])})`,
        filter: `blur(${whip * 10}px)`,
      }}
    >
      <Backdrop mode="green" lightShift={rotY / 32} />

      <div
        style={{
          position: 'absolute',
          left: (1080 - 900) / 2,
          top: 640,
          opacity: interpolate(frame, [10, 13], [0, 1], {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
          }),
        }}
      >
        <Device3D
          width={900}
          height={754}
          rotateX={rotX}
          rotateY={rotY}
          rotateZ={rotZ}
          scale={scale}
          x={x}
          y={y}
        >
          <BrowserFrame width={900} viewportHeight={700} glintProgress={glint} darkSurface>
            <AssetOrPlaceholder
              filename={ASSET_FILES.desktopHome}
              label="Storefront"
              variant="desktop"
              imgStyle={{width: '100%', height: 'auto', display: 'block'}}
            />
          </BrowserFrame>
        </Device3D>
      </div>

      <div
        style={{
          position: 'absolute',
          left: SAFE.left,
          top: SAFE.top + 10,
          width: SAFE_BOX.width,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          gap: 4,
          transform: `scale(${interpolate(slam, [0, 1], [1.45, 1])})`,
          opacity: interpolate(slam, [0, 0.25, 1], [0, 1, 1]),
          textShadow: '0 8px 36px rgba(0, 0, 0, 0.7)',
        }}
      >
        <div
          style={{
            fontFamily: FONT_FAMILY_ZH,
            fontSize: 110,
            fontWeight: 700,
            color: THEME.cream,
            letterSpacing: '-0.02em',
            lineHeight: 1.05,
          }}
        >
          {'\u5168\u65b0\u4e0a\u7ebf'}
        </div>
        <div
          style={{
            fontFamily: FONT_FAMILY,
            fontSize: 100,
            fontWeight: 700,
            color: THEME.cream,
            letterSpacing: '-0.045em',
            lineHeight: 1,
          }}
        >
          NOW LIVE<span style={{color: THEME.gold}}>.</span>
        </div>
      </div>
    </AbsoluteFill>
  );
};
