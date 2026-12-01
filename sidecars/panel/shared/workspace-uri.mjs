/**
 * @fileoverview Shared `file://` workspace URI decoding, encoding, and SQLite column parsing helpers.
 */

/**
 * Parses a SQLite `workspace_uris` column value (either a JSON string array or a single URI string).
 *
 * @param {unknown} rawVal
 * @returns {string[]}
 */
export function parseWorkspaceUrisColumn(rawVal) {
  const str = String(rawVal || '').trim();
  if (!str) return [];
  if (str.startsWith('[')) {
    try {
      const parsed = JSON.parse(str);
      if (Array.isArray(parsed)) {
        return parsed.map((item) => String(item || '').trim()).filter(Boolean);
      }
    } catch {
      // Fall back to single URI string
    }
  }
  return [str];
}

/**
 * Decodes a `file://` URI or raw filesystem path into a clean slash-normalized path string.
 * Strips the leading slash before Windows drive letters (`/F:/...` -> `F:/...`) while keeping POSIX leading `/`.
 *
 * @param {unknown} rawUri
 * @returns {string}
 */
export function decodeWorkspaceFileUriToPath(rawUri) {
  const raw = String(rawUri || '').trim();
  if (!raw) return '';
  let decoded = raw;
  if (/^file:\/\//i.test(decoded)) {
    decoded = decoded.replace(/^file:\/\//i, '');
    try {
      decoded = decodeURIComponent(decoded);
    } catch {
      decoded = decoded.replace(/%3A/gi, ':');
    }
    if (/^\/[A-Za-z]:/.test(decoded)) {
      decoded = decoded.slice(1);
    }
  } else {
    try {
      decoded = decodeURIComponent(decoded);
    } catch {
      // Keep original text when percent sequences are literal path chars
    }
  }
  return decoded.replace(/\\/g, '/').replace(/\/+$/, '');
}

/**
 * Normalizes a workspace URI or local path for cross-platform equality comparison.
 *
 * @param {unknown} rawPath
 * @param {string} [platform=process.platform]
 * @returns {string}
 */
export function normalizePathForWorkspaceMatch(rawPath, platform = process.platform) {
  const clean = decodeWorkspaceFileUriToPath(rawPath).replace(/^\/+(?=[A-Za-z]:)/, '');
  return platform === 'win32' ? clean.toLowerCase() : clean;
}
