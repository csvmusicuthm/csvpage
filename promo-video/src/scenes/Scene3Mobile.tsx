import React from 'react';
import {AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {ASSET_FILES, AssetFilename} from '../assets';
import {AssetOrPlaceholder} from '../components/AssetOrPlaceholder';
import {Backdrop} from '../components/Backdrop';
import {Device3D} from '../components/Device3D';
import {PhoneFrame} from '../components/PhoneFrame';
import {MOTION, SAFE, SAFE_BOX, THEME} from '../config';
import {FONT_FAMILY, FONT_FAMILY_ZH} from '../fonts';

interface Scene3MobileProps {
  blurOrderQr: boolean;
}

interface MobileBeat {
  id: 'product' | 'checkout' | 'order';
  filename: AssetFilename;
  zh: string;
  en: string;
}

/** Frames 270–570 (300f): three 100-frame beats with a 3D flip-kick on every swap. */
const BEATS: MobileBeat[] = [
  {
    id: 'product',
    filename: ASSET_FILES.mobileProduct,
    zh: '\u968f\u65f6\u4e0b\u5355',
    en: 'ORDER IN SECONDS',
  },
  {
    id: 'checkout',
    filename: ASSET_FILES.mobileCheckout,
    zh: '\u5feb\u901f\u586b\u5355',
    en: 'FAST CHECKOUT',
  },
  {
    id: 'order',
    filename: ASSET_FILES.mobileOrder,
    zh: '\u51ed\u7801\u81ea\u53d6',
    en: 'PICKUP CODE',
  },
];

const BEAT_LEN = 100;
const STATUS_BAR = 48;
const SCREEN_W = 500;
const IMG_H = Math.round((SCREEN_W * 1688) / 780);
const SCREEN_H = STATUS_BAR + IMG_H;
const DEVICE_W = SCREEN_W + 26;
const DEVICE_H = SCREEN_H + 26;

export const Scene3Mobile: React.FC<Scene3MobileProps> = ({blurOrderQr}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();

  const beatIndex = Math.min(2, Math.floor(frame / BEAT_LEN));
  const beatFrame = frame - beatIndex * BEAT_LEN;
  const beat = BEATS[beatIndex];

  const kick = spring({frame: beatFrame, fps, config: MOTION.punchSpring});
  const spin = spring({frame, fps, config: {damping: 20, stiffness: 200, mass: 0.9}});

  const dir = beatIndex % 2 === 1 ? 1 : -1;
  const baseY = -12 + Math.sin(frame / 34) * 8;

  // Beat 0: aggressive side-profile spin-in (45 -> -12). Later beats: flip-kick swing.
  const rotY =
    beatIndex === 0
      ? baseY + 57 * (1 - spin)
      : baseY + dir * 62 * (1 - kick);
  const rotX = 6 + Math.sin(frame / 41) * 3 + (beatIndex === 0 ? 0 : 12 * (1 - kick));
  const rotZ = (beatIndex === 0 ? 0 : dir * 4 * (1 - kick)) + Math.sin(frame / 50) * 1.2;
  const z = beatIndex === 0 ? 0 : -140 * (1 - kick);

  const scale = interpolate(frame, [0, 300], [0.97, 1.06], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const driftX = Math.sin(frame / 31) * 14;
  const driftY = Math.sin(frame / 23) * 8;

  // Sheen sweeps with the angle, so it travels whenever the phone rotates
  const glint = (50 - rotY) / 80 * 1.2 - 0.1;

  return (
    <AbsoluteFill>
      <Backdrop mode="green" lightShift={rotY / 45} />

      <div
        style={{
          position: 'absolute',
          left: SAFE.left,
          top: SAFE.top + 4,
          width: SAFE_BOX.width,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          gap: 2,
          zIndex: 40,
          transform: `scale(${interpolate(kick, [0, 1], [1.18, 1])})`,
          opacity: interpolate(kick, [0, 0.3, 1], [0, 1, 1]),
        }}
      >
        <div
          style={{
            fontFamily: FONT_FAMILY_ZH,
            fontSize: 100,
            fontWeight: 700,
            color: THEME.cream,
            letterSpacing: '-0.02em',
            lineHeight: 1.05,
          }}
        >
          {beat.zh}
        </div>
        <div
          style={{
            fontFamily: FONT_FAMILY,
            fontSize: 52,
            fontWeight: 700,
            color: THEME.cream,
            letterSpacing: '-0.02em',
            lineHeight: 1.1,
          }}
        >
          {beat.en}
          <span style={{color: THEME.gold}}>.</span>
        </div>
      </div>

      <div style={{position: 'absolute', left: (1080 - DEVICE_W) / 2 - 25, top: SAFE.top + 200}}>
        <Device3D
          width={DEVICE_W}
          height={DEVICE_H}
          rotateX={rotX}
          rotateY={rotY}
          rotateZ={rotZ}
          scale={scale}
          x={driftX}
          y={driftY}
          z={z}
        >
          <PhoneFrame
            screenWidth={SCREEN_W}
            screenHeight={SCREEN_H}
            statusBarHeight={STATUS_BAR}
            statusBarBg="#f4f6f7"
            glintProgress={glint}
          >
            <div style={{position: 'relative', width: '100%', height: '100%'}}>
              <AssetOrPlaceholder
                filename={beat.filename}
                label={beat.en}
                variant="mobile"
                imgStyle={{width: '100%', height: 'auto', display: 'block'}}
              />

              {/* Targeted blur only over the order-number strip */}
              {beat.id === 'order' && blurOrderQr ? (
                <div
                  style={{
                    position: 'absolute',
                    left: '3%',
                    width: '58%',
                    top: '9%',
                    height: '4%',
                    borderRadius: 10,
                    backdropFilter: 'blur(12px)',
                    WebkitBackdropFilter: 'blur(12px)',
                  }}
                />
              ) : null}
            </div>
          </PhoneFrame>

          {/* Dummy pickup code badge popping forward in Z-space, visible immediately */}
          {beat.id === 'order' ? (
            <div
              style={{
                position: 'absolute',
                left: '50%',
                top: 206,
                width: 560,
                padding: '20px 28px',
                borderRadius: 26,
                backgroundColor: THEME.cream,
                border: `3px solid ${THEME.gold}`,
                boxShadow: '0 34px 60px rgba(0, 0, 0, 0.55), 0 8px 18px rgba(0, 0, 0, 0.35)',
                boxSizing: 'border-box',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                transform: 'translate(-50%, 0) translateZ(60px)',
              }}
            >
              <div
                style={{
                  fontFamily: FONT_FAMILY_ZH,
                  fontSize: 26,
                  fontWeight: 700,
                  color: THEME.muted,
                  lineHeight: 1.25,
                }}
              >
                {'\u53d6\u8d27\u7801'}
                <br />
                <span style={{fontFamily: FONT_FAMILY, fontSize: 18, letterSpacing: '0.08em'}}>
                  PICKUP CODE
                </span>
              </div>
              <div
                style={{
                  fontFamily: FONT_FAMILY,
                  fontSize: 76,
                  fontWeight: 700,
                  color: THEME.green,
                  letterSpacing: '0.1em',
                  lineHeight: 1,
                }}
              >
                123456
              </div>
            </div>
          ) : null}
        </Device3D>
      </div>
    </AbsoluteFill>
  );
};
