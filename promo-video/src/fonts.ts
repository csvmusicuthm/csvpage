import {useEffect, useState} from 'react';
import {continueRender, delayRender} from 'remotion';
import {loadFont as loadNotoSansSC} from '@remotion/google-fonts/NotoSansSC';
import {loadFont as loadDMSans} from '@remotion/google-fonts/DMSans';

const notoSansSC = loadNotoSansSC('normal', {
  weights: ['400', '500', '700'],
});

const dmSans = loadDMSans('normal', {
  weights: ['400', '500', '700'],
  subsets: ['latin'],
});

export const FONT_FAMILY = `${dmSans.fontFamily}, ${notoSansSC.fontFamily}, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif`;
export const FONT_FAMILY_ZH = `${notoSansSC.fontFamily}, ${dmSans.fontFamily}, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif`;

/**
 * Waits for Noto Sans SC and DM Sans to finish loading via delayRender/continueRender
 * so Chinese and Latin typography render consistently on every frame.
 */
export const useStoreFonts = (): boolean => {
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const handle = delayRender('Loading Noto Sans SC and DM Sans fonts');

    Promise.all([notoSansSC.waitUntilDone(), dmSans.waitUntilDone()])
      .then(() => {
        setLoaded(true);
        continueRender(handle);
      })
      .catch(() => {
        // Fallback gracefully to system fonts if offline during local preview
        setLoaded(true);
        continueRender(handle);
      });
  }, []);

  return loaded;
};
