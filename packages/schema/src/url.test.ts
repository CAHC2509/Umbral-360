import { describe, expect, it } from 'vitest';
import { hotspotSchema } from './tour';
import { assetUrlSchema, isSafeWebUrl, webLinkSchema } from './url';

const SCRIPT_URLS = [
  'javascript:alert(1)',
  'JavaScript:alert(1)',
  'java\tscript:alert(1)',
  ' javascript:alert(1)',
  'data:text/html,<script>alert(1)</script>',
  'vbscript:msgbox(1)',
];

describe('web links', () => {
  it('accepts http and https pages', () => {
    expect(webLinkSchema.safeParse('https://casalumen.example/sofa').success).toBe(true);
    expect(isSafeWebUrl('http://example.com')).toBe(true);
  });

  it.each(SCRIPT_URLS)('rejects %j', (url) => {
    expect(webLinkSchema.safeParse(url).success).toBe(false);
    expect(isSafeWebUrl(url)).toBe(false);
  });

  it('refuses a link hotspot that would run a script', () => {
    const hotspot = {
      id: 'hs-evil',
      type: 'link',
      yaw: 0,
      pitch: 0,
      label: { es: 'Más', en: 'More' },
      url: 'javascript:alert(document.cookie)',
    };
    expect(hotspotSchema.safeParse(hotspot).success).toBe(false);
  });
});

describe('asset urls', () => {
  it('accepts site paths, local tiles and https files', () => {
    for (const url of [
      '/tours/casa-lumen/main-room/preview.webp',
      'local-tiles/abc/0/px/0_0.webp',
      'https://project.supabase.co/storage/v1/object/public/tours/a.webp',
    ])
      expect(assetUrlSchema.safeParse(url).success).toBe(true);
  });

  it.each(SCRIPT_URLS)('rejects %j', (url) => {
    expect(assetUrlSchema.safeParse(url).success).toBe(false);
  });
});
