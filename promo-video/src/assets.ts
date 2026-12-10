import {getStaticFiles, staticFile} from 'remotion';

export const ASSET_FILES = {
  logo: 'csv-logo.png',
  desktopHome: 'desktop-home.png',
  mobileProduct: 'mobile-product.png',
  mobileCheckout: 'mobile-checkout.png',
  mobileOrder: 'mobile-order.png',
} as const;

export type AssetKey = keyof typeof ASSET_FILES;
export type AssetFilename = (typeof ASSET_FILES)[AssetKey];

/**
 * Checks whether a file exists in `public/` using Remotion's `getStaticFiles()`.
 */
export const hasPublicAsset = (filename: AssetFilename): boolean => {
  const files = getStaticFiles();
  return files.some((file) => {
    const normalized = file.name.replace(/^\/+/, '');
    return normalized === filename;
  });
};

export const getAssetSource = (filename: AssetFilename): string | null => {
  if (!hasPublicAsset(filename)) {
    return null;
  }
  return staticFile(filename);
};
