import React from 'react';
import {AbsoluteFill, Sequence} from 'remotion';
// Uncomment to enable background music (drop `bgm.mp3` into `public/`):
// import {Audio} from '@remotion/media';
// import {interpolate, staticFile} from 'remotion';
import {SafeZoneGuide} from './components/SafeZoneGuide';
import {
  BLUR_ORDER_QR,
  SCENES,
  SHOW_SAFE_ZONE_GUIDE,
  // VIDEO_DURATION,
} from './config';
import {useStoreFonts} from './fonts';
import {Scene1Hook} from './scenes/Scene1Hook';
import {Scene2Desktop} from './scenes/Scene2Desktop';
import {Scene3Mobile} from './scenes/Scene3Mobile';
import {Scene4Recap} from './scenes/Scene4Recap';
import {Scene5Outro} from './scenes/Scene5Outro';

export interface ReelsPromoProps {
  showSafeZoneGuide?: boolean;
  blurOrderQr?: boolean;
}

export const ReelsPromo: React.FC<ReelsPromoProps> = ({
  showSafeZoneGuide = SHOW_SAFE_ZONE_GUIDE,
  blurOrderQr = BLUR_ORDER_QR,
}) => {
  useStoreFonts();

  return (
    <AbsoluteFill>
      {/*
        Background Music Hook (60-frame smooth fade-out at end of 900-frame reel):
        <Audio
          src={staticFile('bgm.mp3')}
          volume={(f) =>
            interpolate(
              f,
              [VIDEO_DURATION - 60, VIDEO_DURATION],
              [0.9, 0],
              {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'}
            )
          }
        />
      */}

      {/* 1. 0–90 (0.0s–1.5s) — Dark Rapid-Fire Hook */}
      <Sequence from={SCENES.hook.from} durationInFrames={SCENES.hook.duration}>
        <Scene1Hook />
      </Sequence>

      {/* 2. 90–300 (1.5s–5.0s) — Light 3D Desktop Browser Showcase */}
      <Sequence from={SCENES.desktop.from} durationInFrames={SCENES.desktop.duration}>
        <Scene2Desktop />
      </Sequence>

      {/* 3. 300–540 (5.0s–9.0s) — Dark Macro 3D Phone Sequence */}
      <Sequence from={SCENES.mobile.from} durationInFrames={SCENES.mobile.duration}>
        <Scene3Mobile blurOrderQr={blurOrderQr} />
      </Sequence>

      {/* 4. 540–720 (9.0s–12.0s) — Fast Staccato Kinetic Recap ("Don't Blink") */}
      <Sequence from={SCENES.recap.from} durationInFrames={SCENES.recap.duration}>
        <Scene4Recap />
      </Sequence>

      {/* 5. 720–900 (12.0s–15.0s) — Hero Outro CTA */}
      <Sequence from={SCENES.outro.from} durationInFrames={SCENES.outro.duration}>
        <Scene5Outro />
      </Sequence>

      <SafeZoneGuide show={showSafeZoneGuide} />
    </AbsoluteFill>
  );
};
