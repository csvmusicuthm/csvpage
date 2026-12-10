import React from 'react';
import {AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {ASSET_FILES} from '../assets';
import {AssetOrPlaceholder} from '../components/AssetOrPlaceholder';
import {Backdrop} from '../components/Backdrop';
import {MOTION, SAFE, SAFE_BOX, STORE_URL, THEME} from '../config';
import {FONT_FAMILY, FONT_FAMILY_ZH} from '../fonts';

/** Frames 720–900 (180f): zoom-out reveal of the logo, CTA, with continuous 1.0 → 1.04 drift. */
export const Scene5Outro: React.FC = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();

  const reveal = spring({frame, fps, config: {damping: 22, stiffness: 150, mass: 1}});
  const logoTilt = spring({frame, fps, config: MOTION.heroSpring});
  const heading = spring({frame: Math.max(0, frame - 10), fps, config: MOTION.snappySpring});
  const url = spring({frame: Math.max(0, frame - 18), fps, config: MOTION.punchSpring});
  const meta = spring({frame: Math.max(0, frame - 28), fps, config: MOTION.heroSpring});

  // Zoom-out reveal, then gentle drift all the way to the final frame
  const zoomOut = interpolate(reveal, [0, 1], [1.4, 1]);
  const drift = interpolate(frame, [0, 180], [1.0, 1.04], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const float = Math.sin(frame / 22) * 5;

  const sheen1 = interpolate(frame, [40, 90], [-160, 180], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: MOTION.fastOutExpo,
  });
  const sheen2 = interpolate(frame, [120, 170], [-160, 180], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: MOTION.fastOutExpo,
  });

  return (
    <AbsoluteFill>
      <Backdrop mode="green" lightShift={Math.sin(frame / 60) * 0.5} />

      <div
        style={{
          position: 'absolute',
          left: SAFE.left,
          top: SAFE.top,
          width: SAFE_BOX.width,
          height: SAFE_BOX.height,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          gap: 30,
          boxSizing: 'border-box',
          transform: `scale(${zoomOut * drift})`,
          perspective: 1400,
        }}
      >
        {/* Large logo, subtle 3D tilt-in */}
        <div
          style={{
            width: 340,
            height: 340,
            borderRadius: 72,
            backgroundColor: THEME.cream,
            padding: 40,
            boxSizing: 'border-box',
            boxShadow: '0 50px 70px rgba(0, 0, 0, 0.5), 0 10px 24px rgba(0, 0, 0, 0.35)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            opacity: interpolate(reveal, [0, 0.25, 1], [0, 1, 1]),
            transform: `translateY(${float}px) rotateX(${interpolate(logoTilt, [0, 1], [38, 0])}deg) rotateY(${interpolate(logoTilt, [0, 1], [-30, 0]) + Math.sin(frame / 40) * 2}deg)`,
          }}
        >
          <AssetOrPlaceholder
            filename={ASSET_FILES.logo}
            label="CSV Logo"
            variant="logo"
            imgStyle={{width: '100%', height: '100%', objectFit: 'contain'}}
          />
        </div>

        <div
          style={{
            fontFamily: FONT_FAMILY_ZH,
            fontSize: 72,
            fontWeight: 700,
            color: THEME.cream,
            letterSpacing: '-0.02em',
            lineHeight: 1.1,
            whiteSpace: 'nowrap',
            opacity: interpolate(heading, [0, 0.3, 1], [0, 1, 1]),
            transform: `translateY(${interpolate(heading, [0, 1], [30, 0])}px)`,
          }}
        >
          立即体验 · VISIT NOW
        </div>

        <div
          style={{
            position: 'relative',
            overflow: 'hidden',
            padding: '22px 54px',
            borderRadius: 999,
            backgroundColor: THEME.gold,
            color: THEME.green,
            fontFamily: FONT_FAMILY,
            fontSize: 60,
            fontWeight: 700,
            letterSpacing: '-0.02em',
            whiteSpace: 'nowrap',
            opacity: interpolate(url, [0, 0.3, 1], [0, 1, 1]),
            transform: `scale(${interpolate(url, [0, 1], [0.84, 1])})`,
          }}
        >
          <span style={{position: 'relative', zIndex: 2}}>{STORE_URL}</span>
          {[sheen1, sheen2].map((s, i) => (
            <div
              key={i}
              style={{
                position: 'absolute',
                top: -40,
                bottom: -40,
                width: 110,
                left: '50%',
                transform: `translateX(${s}%) rotate(18deg)`,
                background:
                  'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.5) 50%, rgba(255,255,255,0) 100%)',
                pointerEvents: 'none',
              }}
            />
          ))}
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 18,
            opacity: interpolate(meta, [0, 0.4, 1], [0, 1, 1]),
            transform: `translateY(${interpolate(meta, [0, 1], [20, 0])}px)`,
          }}
        >
          <div
            style={{
              fontFamily: FONT_FAMILY_ZH,
              fontSize: 40,
              fontWeight: 700,
              color: THEME.cream,
              whiteSpace: 'nowrap',
            }}
          >
            校内自取 · Campus Pickup Only
          </div>
          <div
            style={{
              padding: '10px 28px',
              borderRadius: 999,
              border: '2px solid rgba(246, 242, 234, 0.4)',
              fontFamily: FONT_FAMILY_ZH,
              fontSize: 28,
              fontWeight: 500,
              color: THEME.onGreenMuted,
              whiteSpace: 'nowrap',
            }}
          >
            Link in Bio · 主页链接
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
