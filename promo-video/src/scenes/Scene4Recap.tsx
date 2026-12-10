import React from 'react';
import {
  AbsoluteFill,
  Sequence,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { ASSET_FILES } from '../assets';
import { AssetOrPlaceholder } from '../components/AssetOrPlaceholder';
import { Backdrop } from '../components/Backdrop';
import { BrowserFrame } from '../components/BrowserFrame';
import { Device3D } from '../components/Device3D';
import { PhoneFrame } from '../components/PhoneFrame';
import { MOTION, SAFE, SAFE_BOX, THEME } from '../config';
import { FONT_FAMILY, FONT_FAMILY_ZH } from '../fonts';

const Headline: React.FC<{
  zh: string;
  en: string;
  color: string;
  progress: number;
  zhSize?: number;
}> = ({ zh, en, color, progress, zhSize = 100 }) => (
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
      transform: `scale(${interpolate(progress, [0, 1], [1.22, 1])})`,
      opacity: interpolate(progress, [0, 0.3, 1], [0, 1, 1]),
    }}
  >
    <div
      style={{
        fontFamily: FONT_FAMILY_ZH,
        fontSize: zhSize,
        fontWeight: 700,
        color,
        letterSpacing: '-0.02em',
        lineHeight: 1.05,
      }}
    >
      {zh}
    </div>
    <div
      style={{
        fontFamily: FONT_FAMILY,
        fontSize: 52,
        fontWeight: 700,
        color,
        letterSpacing: '-0.02em',
        lineHeight: 1.1,
      }}
    >
      {en}
      <span style={{ color: THEME.gold }}>.</span>
    </div>
  </div>
);

/** Beat 1 (local 0–75, global 570–645): animated 中 → EN pill switch on deep green. */
const BilingualBeat: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const slam = spring({ frame, fps, config: MOTION.punchSpring });
  const toEn = spring({ frame: Math.max(0, frame - 28), fps, config: MOTION.punchSpring });
  const pos = Math.min(1.08, Math.max(-0.04, toEn)); // slight spring overshoot on the thumb
  const crossfade = Math.min(1, Math.max(0, toEn));
  const enActive = crossfade > 0.5;

  // Kinetic pop of the thumb at the moment of the switch
  const pop = 1 + Math.max(0, Math.sin(Math.min(1, Math.max(0, (frame - 28) / 14)) * Math.PI)) * 0.1;

  const tiltY = interpolate(frame, [0, 75], [-12, 10]);
  const tiltX = 10 + Math.sin(frame / 18) * 2;

  return (
    <AbsoluteFill>
      <Backdrop mode="green" lightShift={tiltY / 12} />
      <Headline zh="中 ⇄ EN" en="BILINGUAL" color={THEME.cream} progress={slam} zhSize={110} />

      <div
        style={{
          position: 'absolute',
          left: SAFE.left,
          top: SAFE.top + 300,
          width: SAFE_BOX.width,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 64,
          perspective: 1400,
        }}
      >
        <div
          style={{
            position: 'relative',
            width: 640,
            height: 150,
            borderRadius: 999,
            backgroundColor: THEME.greenSoft,
            border: '2px solid rgba(246, 242, 234, 0.24)',
            display: 'flex',
            transformStyle: 'preserve-3d',
            transform: `rotateX(${tiltX}deg) rotateY(${tiltY}deg)`,
            boxShadow: '0 40px 60px rgba(0, 0, 0, 0.45)',
          }}
        >
          <div
            style={{
              position: 'absolute',
              top: 10,
              left: 10 + pos * 310,
              width: 310,
              height: 130,
              borderRadius: 999,
              backgroundColor: THEME.gold,
              transform: `translateZ(30px) scale(${pop})`,
              boxShadow: '0 18px 30px rgba(0, 0, 0, 0.4)',
            }}
          />
          <div
            style={{
              flex: 1,
              zIndex: 2,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontFamily: FONT_FAMILY_ZH,
              fontSize: 76,
              fontWeight: 700,
              color: enActive ? THEME.cream : THEME.green,
              transform: 'translateZ(40px)',
            }}
          >
            中
          </div>
          <div
            style={{
              flex: 1,
              zIndex: 2,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontFamily: FONT_FAMILY,
              fontSize: 76,
              fontWeight: 700,
              color: enActive ? THEME.green : THEME.cream,
              transform: 'translateZ(40px)',
            }}
          >
            EN
          </div>
        </div>

        <div style={{ position: 'relative', width: '100%', height: 110 }}>
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontFamily: FONT_FAMILY_ZH,
              fontSize: 64,
              fontWeight: 700,
              color: THEME.cream,
              opacity: 1 - crossfade,
              transform: `translateY(${crossfade * -26}px)`,
            }}
          >
            敦大心语轩音乐坊
          </div>
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontFamily: FONT_FAMILY,
              fontSize: 64,
              fontWeight: 700,
              color: THEME.cream,
              letterSpacing: '-0.02em',
              opacity: crossfade,
              transform: `translateY(${(1 - crossfade) * 26}px)`,
            }}
          >
            CSV Music Club
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

/** Beat 2 (local 0–75, global 645–720): angled browser from the left, tilted phone from the right. */
const DevicesBeat: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const slam = spring({ frame, fps, config: MOTION.punchSpring });
  const browserIn = spring({ frame, fps, config: MOTION.snappySpring });
  const phoneIn = spring({ frame: Math.max(0, frame - 8), fps, config: MOTION.snappySpring });

    const drift = Math.sin(frame / 18);
    const sweep = interpolate(frame, [0, 75], [0, 1], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });

    const phoneW = 250;
    const phoneImgH = Math.round((phoneW * 1688) / 780);
    const phoneScreenH = 48 + phoneImgH;

    const browserRotY = interpolate(browserIn, [0, 1], [34, 18]) - sweep * 6;
    const phoneRotY = interpolate(phoneIn, [0, 1], [-38, -14]) + sweep * 6;

    return(
    <AbsoluteFill>
      <Backdrop mode="cream" lightShift={(sweep - 0.5) * 1.2} />
      <Headline zh="桌面 & 手机" en="DESKTOP & MOBILE" color={THEME.green} progress={slam} zhSize={96} />

      {/* Browser: deeper in Z, sweeping in from the left */}
      <div style={{position: 'absolute', left: 30, top: 700}}>
        <Device3D
          width={740}
          height={534}
          rotateX={8 + drift * 2}
          rotateY={browserRotY}
          rotateZ={-2}
          x={interpolate(browserIn, [0, 1], [-760, 0])}
          y={drift * 6}
          z={-60}
          shadowColor="rgba(15, 45, 34, 0.6)"
          opacity={interpolate(browserIn, [0, 0.2, 1], [0, 1, 1])}
        >
          <BrowserFrame
            width={740}
            viewportHeight={480}
            glintProgress={interpolate(browserRotY, [10, 34], [1.1, -0.1])}
          >
            <AssetOrPlaceholder
              filename={ASSET_FILES.desktopHome}
              label="Desktop"
              variant="desktop"
              imgStyle={{width: '100%', height: 'auto', display: 'block'}}
            />
          </BrowserFrame>
        </Device3D>
      </div>

      {/* Phone: closer in Z, gliding in from the right, reaching the lower third */}
      <div style={{position: 'absolute', left: 640, top: 900}}>
        <Device3D
          width={phoneW + 26}
          height={phoneScreenH + 26}
          rotateX={6 - drift * 2}
          rotateY={phoneRotY}
          rotateZ={3}
          x={interpolate(phoneIn, [0, 1], [680, 0])}
          y={-drift * 9}
          z={150}
          shadowColor="rgba(15, 45, 34, 0.6)"
          opacity={interpolate(phoneIn, [0, 0.2, 1], [0, 1, 1])}
        >
          <PhoneFrame
            screenWidth={phoneW}
            screenHeight={phoneScreenH}
            statusBarHeight={48}
            statusBarBg="#f4f6f7"
            glintProgress={interpolate(phoneRotY, [-38, 0], [-0.1, 1.1])}
          >
            <AssetOrPlaceholder
              filename={ASSET_FILES.mobileProduct}
              label="Mobile"
              variant="mobile"
              imgStyle={{width: '100%', height: 'auto', display: 'block'}}
            />
          </PhoneFrame>
        </Device3D>
      </div >
    </AbsoluteFill >
  );
};

/** Frames 570–720 (150f): two beats of 75 frames. */
export const Scene4Recap: React.FC = () => (
  <AbsoluteFill>
    <Sequence from={0} durationInFrames={75}>
      <BilingualBeat />
    </Sequence>
    <Sequence from={75} durationInFrames={75}>
      <DevicesBeat />
    </Sequence>
  </AbsoluteFill>
);
