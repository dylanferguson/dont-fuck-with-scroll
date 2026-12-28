export const DEFAULT_SETTINGS = {
  enabled: true,
  blockWheel: true,
  blockProgrammatic: true,
  blockCss: true,
  blockKeyboard: true,
  respectInteractive: true,
  allowlist: [],
};

export const STORAGE_KEY = 'dfws_settings_v1';

/**
 * Normalize a hostname for consistent allowlist matching.
 * @param {string} host
 * @returns {string}
 */
export function normalizeHost(host) {
  return String(host || '')
    .trim()
    .toLowerCase()
    .replace(/^www\./, '');
}

/**
 * Extract normalized hostname from a URL string.
 * @param {string} url
 * @returns {string}
 */
export function getHostFromUrl(url) {
  try {
    const parsed = new URL(url);
    if (!['http:', 'https:', 'file:'].includes(parsed.protocol)) {
      return '';
    }
    if (parsed.protocol === 'file:') {
      return 'local-file';
    }
    return normalizeHost(parsed.hostname);
  } catch {
    return '';
  }
}

/**
 * Check if a host is in the allowlist (disabled sites).
 * @param {string} host
 * @param {string[]} allowlist
 * @returns {boolean}
 */
export function isHostAllowlisted(host, allowlist) {
  const norm = normalizeHost(host);
  if (!norm || !Array.isArray(allowlist)) return false;
  return allowlist.some((entry) => normalizeHost(entry) === norm);
}
