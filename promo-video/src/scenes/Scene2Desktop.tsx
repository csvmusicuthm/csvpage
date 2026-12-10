import React from 'react';
import {AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {ASSET_FILES} from '../assets';
import {AssetOrPlaceholder} from '../components/AssetOrPlaceholder';
import {Backdrop} from '../components/Backdrop';
import {BrowserFrame} from '../components/BrowserFrame';
import {Device3D} from '../components/Device3D';
import {MOTION, SAFE, SAFE_BOX, THEME} from '../config';
import {FONT_FAMILY, FONT_FAMILY_ZH} from '../fonts';

/**
 * Frames 90–270 (180f): camera whips around the browser, pushes in, pans the hero/grid
 * (stopping before the footer) and whip-zooms out into Scene 3.
 */
export const Scene2Desktop: React.FC = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();

  const enter = spring({frame, fps, config: MOTION.snappySpring});
  const titleSpring = spring({frame, fps, config: MOTION.punchSpring});

  const e = interpolate(frame, [0, 170], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic),
  });

  const whip = interpolate(frame, [156, 180], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: MOTION.whipIn,
  });

  const rotY = interpolate(e, [0, 1], [-26, 14]) + whip * 26;
  const rotX = interpolate(e, [0, 1], [16, 4]) + whip * 6;
  const scale = interpolate(e, [0, 1], [1.05, 1.32]) * (1 + whip * 1.5);
  const x = interpolate(enter, [0, 1], [-420, 0]) + interpolate(e, [0, 1], [-40, 60]) + whip * 140;
  const y = interpolate(enter, [0, 1], [120, 0]) + Math.sin(frame / 20) * 7 - whip * 40;
  const rotZ = interpolate(e, [0, 1], [-3, 1.5]);

  /**
   * Image drawn 1000px wide (cropped 70px each side inside the 860px browser): height 1111px,
   * footer begins at ~77% (~854px). Viewport 660px + max pan 184px = 844px < 854px.
   */
  const scrollY = interpolate(frame, [10, 160], [0, -184], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.quad),
  });

  const glint = interpolate(rotY, [-30, 20], [-0.1, 1.1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <AbsoluteFill style={{filter: `blur(${whip * 16}px)`}}>
      <Backdrop mode="cream" lightShift={rotY / 26} />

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
          transform: `scale(${interpolate(titleSpring, [0, 1], [1.25, 1])})`,
          opacity: interpolate(titleSpring, [0, 0.3, 1], [0, 1, 1]) * (1 - whip),
        }}
      >
        <div
          style={{
            fontFamily: FONT_FAMILY_ZH,
            fontSize: 100,
            fontWeight: 700,
            color: THEME.green,
            letterSpacing: '-0.02em',
            lineHeight: 1.05,
          }}
        >
          {'\u5168\u65b0\u5b98\u7f51'}
        </div>
        <div
          style={{
            fontFamily: FONT_FAMILY,
            fontSize: 56,
            fontWeight: 700,
            color: THEME.green,
            letterSpacing: '-0.03em',
            lineHeight: 1.1,
          }}
        >
          THE NEW WEBSITE<span style={{color: THEME.gold}}>.</span>
        </div>
      </div>

      <div style={{position: 'absolute', left: (1080 - 860) / 2, top: 640}}>
        <Device3D
          width={860}
          height={714}
          rotateX={rotX}
          rotateY={rotY}
          rotateZ={rotZ}
          scale={scale}
          x={x}
          y={y}
          shadowColor="rgba(15, 45, 34, 0.6)"
        >
          <BrowserFrame width={860} viewportHeight={660} glintProgress={glint}>
            <div style={{width: 1000, marginLeft: -70, transform: `translateY(${scrollY}px)`}}>
              <AssetOrPlaceholder
                filename={ASSET_FILES.desktopHome}
                label="Desktop Storefront"
                variant="desktop"
                imgStyle={{width: '100%', height: 'auto', display: 'block'}}
                placeholderStyle={{height: 900}}
              />
            </div>
          </BrowserFrame>
        </Device3D>
      </div>
    </AbsoluteFill>
  );
};
