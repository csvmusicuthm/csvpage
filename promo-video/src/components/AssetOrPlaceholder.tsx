import React from 'react';
import {Img} from 'remotion';
import {AssetFilename, getAssetSource} from '../assets';
import {THEME} from '../config';
import {FONT_FAMILY_ZH} from '../fonts';

interface AssetOrPlaceholderProps {
  filename: AssetFilename;
  label: string;
  subtitle?: string;
  variant?: 'logo' | 'desktop' | 'mobile';
  imgStyle?: React.CSSProperties;
  placeholderStyle?: React.CSSProperties;
}

export const AssetOrPlaceholder: React.FC<AssetOrPlaceholderProps> = ({
  filename,
  label,
  subtitle,
  variant = 'mobile',
  imgStyle,
  placeholderStyle,
}) => {
  const src = getAssetSource(filename);

  if (src) {
    return <Img src={src} style={imgStyle} />;
  }

  if (variant === 'logo') {
    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          width: '100%',
          height: '100%',
          borderRadius: 28,
          background: `linear-gradient(145deg, ${THEME.accent} 0%, ${THEME.accentDeep} 100%)`,
          color: '#ffffff',
          fontFamily: FONT_FAMILY_ZH,
          boxShadow: '0 18px 40px rgba(29, 110, 140, 0.25)',
          ...placeholderStyle,
        }}
      >
        <div style={{fontSize: 42, fontWeight: 700, letterSpacing: '0.06em'}}>CSV</div>
        <div style={{fontSize: 15, opacity: 0.85, marginTop: 4}}>MUSIC CLUB</div>
      </div>
    );
  }

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        width: '100%',
        height: '100%',
        padding: 32,
        boxSizing: 'border-box',
        background: `linear-gradient(160deg, #ffffff 0%, ${THEME.bgSubtle} 100%)`,
        color: THEME.ink,
        fontFamily: FONT_FAMILY_ZH,
        textAlign: 'center',
        gap: 14,
        ...placeholderStyle,
      }}
    >
      <div
        style={{
          padding: '8px 16px',
          borderRadius: 999,
          backgroundColor: THEME.accentTint,
          color: THEME.accentDeep,
          fontSize: 18,
          fontWeight: 700,
        }}
      >
        public/{filename}
      </div>
      <div style={{fontSize: 28, fontWeight: 700}}>{label}</div>
      {subtitle ? (
        <div style={{fontSize: 20, color: THEME.muted, maxWidth: 320, lineHeight: 1.45}}>
          {subtitle}
        </div>
      ) : null}
    </div>
  );
};
