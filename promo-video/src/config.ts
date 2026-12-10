import {Easing} from 'remotion';

export const VIDEO_WIDTH = 1080;
export const VIDEO_HEIGHT = 1920;
export const VIDEO_FPS = 60;
export const VIDEO_DURATION = 900; // 15 seconds @ 60fps
export const BEAT_FRAMES = 30; // 120 BPM = 2 beats/sec = 30 frames/beat

/**
 * Instagram Reels safe zone (870 x 978 box centered at x=515, y=759).
 * All key titles, logos, URLs, and callout pills stay inside SAFE.
 */
export const SAFE = {
  left: 80,
  top: 270,
  right: 950,
  bottom: 1248,
} as const;

export const SAFE_BOX = {
  x: SAFE.left,
  y: SAFE.top,
  width: SAFE.right - SAFE.left, // 870
  height: SAFE.bottom - SAFE.top, // 978
  centerX: (SAFE.left + SAFE.right) / 2, // 515
  centerY: (SAFE.top + SAFE.bottom) / 2, // 759
} as const;

/**
 * 3:4 Instagram profile-grid crop (1080 x 1440 centered vertically: y 240–1680).
 */
export const IG_GRID = {
  top: 240,
  bottom: 1680,
  height: 1440,
} as const;

/**
 * Toggle dashed safe-zone and 3:4 IG profile-grid guide overlays.
 */
export const SHOW_SAFE_ZONE_GUIDE = false;

/**
 * Default true: blurs sensitive order details on mobile-order.png while
 * popping a stylized 6-Digit Pickup Code UI card forward in 3D Z-space.
 */
export const BLUR_ORDER_QR = true;

/**
 * Hard-cut 5-part storyboard summing to exactly 900 frames.
 */
export const SCENES = {
  hook: {from: 0, duration: 90}, // 0.0s–1.5s
  desktop: {from: 90, duration: 180}, // 1.5s–4.5s
  mobile: {from: 270, duration: 300}, // 4.5s–9.5s (3 x 100f beats)
  recap: {from: 570, duration: 150}, // 9.5s–12.0s (2 x 75f beats)
  outro: {from: 720, duration: 180}, // 12.0s–15.0s
} as const;

/**
 * Apple-style snappy spring & fast-out exponential easing presets.
 */
export const MOTION = {
  snappySpring: {damping: 20, stiffness: 280, mass: 0.78},
  punchSpring: {damping: 18, stiffness: 320, mass: 0.72},
  heroSpring: {damping: 22, stiffness: 240, mass: 0.85},
  fastOutExpo: Easing.bezier(0.16, 1, 0.3, 1),
  whipIn: Easing.bezier(0.7, 0, 0.84, 0),
} as const;

/**
 * High-contrast Club-Emerald / Obsidian Dark ↔ Editorial Light palette.
 */
export const THEME = {
  // Storefront palette: deep club green, warm cream, warm gold (sole accent)
  green: '#0f2d22',
  greenSoft: '#173d2f',
  cream: '#f6f2ea',
  creamDeep: '#ebe4d6',
  gold: '#c9a24b',
  goldDeep: '#7a5f1c',

  // Text roles
  ink: '#0f2d22',
  muted: '#5d6b63',
  border: '#ddd5c4',
  onGreen: '#f6f2ea',
  onGreenMuted: 'rgba(246, 242, 234, 0.72)',

  // Aliases used by AssetOrPlaceholder
  accent: '#c9a24b',
  accentDeep: '#7a5f1c',
  accentTint: 'rgba(201, 162, 75, 0.16)',
  bgSubtle: '#ebe4d6',

  // Shadows
  deviceShadowLight: '0 44px 100px rgba(15, 45, 34, 0.26), 0 14px 32px rgba(15, 45, 34, 0.14)',
  deviceShadowDark: '0 48px 110px rgba(0, 0, 0, 0.55), 0 12px 32px rgba(0, 0, 0, 0.4)',
} as const;

export const STORE_URL = 'csv-store.pages.dev';
export const STORE_FULL_URL = 'https://csv-store.pages.dev';
