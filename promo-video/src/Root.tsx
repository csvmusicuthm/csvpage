import React from 'react';
import {Composition, Still} from 'remotion';
import {
  BLUR_ORDER_QR,
  SHOW_SAFE_ZONE_GUIDE,
  VIDEO_DURATION,
  VIDEO_FPS,
  VIDEO_HEIGHT,
  VIDEO_WIDTH,
} from './config';
import {ReelsCover} from './ReelsCover';
import {ReelsPromo} from './ReelsPromo';

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="ReelsPromo"
        component={ReelsPromo}
        durationInFrames={VIDEO_DURATION}
        fps={VIDEO_FPS}
        width={VIDEO_WIDTH}
        height={VIDEO_HEIGHT}
        defaultProps={{
          showSafeZoneGuide: SHOW_SAFE_ZONE_GUIDE,
          blurOrderQr: BLUR_ORDER_QR,
        }}
      />
      <Still
        id="ReelsCover"
        component={ReelsCover}
        width={VIDEO_WIDTH}
        height={VIDEO_HEIGHT}
        defaultProps={{
          showSafeZoneGuide: SHOW_SAFE_ZONE_GUIDE,
        }}
      />
    </>
  );
};
