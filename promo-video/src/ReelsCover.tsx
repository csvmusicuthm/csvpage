import React from 'react';
import {AbsoluteFill} from 'remotion';
import {ASSET_FILES} from './assets';
import {AssetOrPlaceholder} from './components/AssetOrPlaceholder';
import {Backdrop} from './components/Backdrop';
import {BrowserFrame} from './components/BrowserFrame';
import {SafeZoneGuide} from './components/SafeZoneGuide';
import {SAFE, SAFE_BOX, SHOW_SAFE_ZONE_GUIDE, STORE_URL, THEME} from './config';
import {FONT_FAMILY, FONT_FAMILY_ZH, useStoreFonts} from './fonts';

export interface ReelsCoverProps {
  showSafeZoneGuide?: boolean;
}

/**
 * 1080x1920 cover still: deep green + cream + gold.
 * All content lives inside SAFE, which sits inside the 3:4 IG grid crop (y: 240–1680).
 */
export const ReelsCover: React.FC<ReelsCoverProps> = ({
  showSafeZoneGuide = SHOW_SAFE_ZONE_GUIDE,
}) => {
  useStoreFonts();

  return (
    <AbsoluteFill>
      <Backdrop mode="green" staticMode />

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
          justifyContent: 'space-between',
          padding: '6px 0 10px',
          boxSizing: 'border-box',
          textAlign: 'center',
        }}
      >
        {/* Large logo tile */}
        <div
          style={{
            width: 236,
            height: 236,
            borderRadius: 54,
            backgroundColor: THEME.cream,
            padding: 28,
            boxSizing: 'border-box',
            boxShadow: '0 30px 70px rgba(0, 0, 0, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <AssetOrPlaceholder
            filename={ASSET_FILES.logo}
            label="CSV Logo"
            variant="logo"
            imgStyle={{width: '100%', height: '100%', objectFit: 'contain'}}
          />
        </div>

        {/* Single headline */}
        <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2}}>
          <div
            style={{
              fontFamily: FONT_FAMILY_ZH,
              fontSize: 104,
              fontWeight: 700,
              color: THEME.cream,
              letterSpacing: '-0.02em',
              lineHeight: 1.05,
            }}
          >
            全新上线
          </div>
          <div
            style={{
              fontFamily: FONT_FAMILY,
              fontSize: 54,
              fontWeight: 700,
              color: THEME.cream,
              letterSpacing: '-0.02em',
              lineHeight: 1.1,
            }}
          >
            Official Store<span style={{color: THEME.gold}}>.</span>
          </div>
        </div>

        {/* Angled storefront */}
        <div style={{perspective: 1400}}>
          <div style={{transform: 'rotateX(8deg) rotateY(-8deg)', transformStyle: 'preserve-3d'}}>
            <BrowserFrame width={720} viewportHeight={250} glintProgress={0.45} darkSurface>
              <AssetOrPlaceholder
                filename={ASSET_FILES.desktopHome}
                label="UTHM CSV Merch Store"
                variant="desktop"
                imgStyle={{width: '100%', height: 'auto', display: 'block'}}
              />
            </BrowserFrame>
          </div>
        </div>

        {/* URL */}
        <div
          style={{
            padding: '18px 48px',
            borderRadius: 999,
            backgroundColor: THEME.gold,
            color: THEME.green,
            fontFamily: FONT_FAMILY,
            fontSize: 50,
            fontWeight: 700,
            letterSpacing: '-0.02em',
            whiteSpace: 'nowrap',
          }}
        >
          {STORE_URL}
        </div>
      </div>

      <SafeZoneGuide show={showSafeZoneGuide} />
    </AbsoluteFill>
  );
};
