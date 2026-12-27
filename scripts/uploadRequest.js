/**
 * What upload-images-to-supabase.mjs sends for each file. Pure functions, kept apart from the
 * script so the Jest suite can import them.
 */

/**
 * Where a file goes in the bucket: its path below the local folder, after the prefix if there is one.
 * @param {string} relativePath - with forward slashes
 * @param {string} [prefix] - such as "heart/v1"; slashes around it are ignored
 * @returns {string}
 */
export function buildObjectPath(relativePath, prefix) {
  const folder = String(prefix || '').trim().replace(/^\/+|\/+$/g, '');
  return folder ? `${folder}/${relativePath}` : relativePath;
}

/**
 * @param {Object} upload
 * @param {string} upload.key
 * @param {string} upload.contentType
 * @param {string} [upload.cacheControl] - such as "max-age=31536000"; left out when empty
 * @returns {Record<string, string>}
 */
export function buildUploadHeaders({ key, contentType, cacheControl }) {
  const headers = {
    authorization: `Bearer ${key}`,
    apikey: key,
    'content-type': contentType,
    // Overwrite if the file already exists.
    'x-upsert': 'true',
  };
  const cache = String(cacheControl || '').trim();
  if (cache) headers['cache-control'] = cache;
  return headers;
}
