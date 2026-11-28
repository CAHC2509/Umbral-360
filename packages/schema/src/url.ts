import { z } from 'zod';

const MAX_URL_LENGTH = 2048;
const LAST_CONTROL_CODE = 0x20;
const DELETE_CODE = 0x7f;
const WEB_ADDRESS = /^https?:\/\/[^/?#@]+(?:[/?#]|$)/i;
const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

function hasUnsafeCharacters(value: string): boolean {
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (code <= LAST_CONTROL_CODE || code === DELETE_CODE) return true;
  }
  return false;
}

export function isSafeWebUrl(value: string): boolean {
  return !hasUnsafeCharacters(value) && WEB_ADDRESS.test(value);
}

function isSafeAssetUrl(value: string): boolean {
  if (hasUnsafeCharacters(value)) return false;
  return HAS_SCHEME.test(value) ? isSafeWebUrl(value) : true;
}

export const webLinkSchema = z
  .string()
  .max(MAX_URL_LENGTH)
  .refine(isSafeWebUrl, 'Links must be web addresses that start with http:// or https://');

export const assetUrlSchema = z
  .string()
  .min(1)
  .max(MAX_URL_LENGTH)
  .refine(isSafeAssetUrl, 'Files must be site paths or http(s) addresses');
