import { escapeHtml } from '../utils.js';

export const BRAND_MARK_URL = '/assets/icons/meowz-mark.png';

/** The local brand mark is shared by the website and demo dashboard. */
export function renderBrandImage(className) {
  return `<img class="${escapeHtml(className)} meowz-brand-image" src="${BRAND_MARK_URL}" width="128" height="128" alt="" />`;
}
