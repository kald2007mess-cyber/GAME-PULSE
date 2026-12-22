/**
 * HTTP Range-backed random-access source for Yoto uploads.
 *
 * The URL must point to a trusted HTTPS object that supports byte ranges.
 * This adapter is useful for files staged in R2 or another object store.
 * It does NOT download large Telegram files: Telegram Bot API getFile has
 * a separate size limit, and large Telegram files still need an MTProto bridge.
 */
export function createHttpRangeSource(url, { headers = {}, fetchImpl = fetch } = {}) {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:") {
    throw new Error("File source URL must use HTTPS");
  }

  return {
    async readPart(_partNumber, offset, length) {
      if (!Number.isSafeInteger(offset) || offset < 0 ||
          !Number.isSafeInteger(length) || length < 1) {
        throw new Error("Invalid byte range requested");
      }

      const end = offset + length - 1;
      const response = await fetchImpl(parsed.toString(), {
        method: "GET",
        headers: { ...headers, Range: `bytes=${offset}-${end}` }
      });

      if (response.status !== 206) {
        throw new Error(
          `File source must support HTTP Range (expected 206, got ${response.status})`
        );
      }

      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.byteLength !== length) {
        throw new Error(`Range source returned ${bytes.byteLength} bytes; expected ${length}`);
      }

      const contentRange = response.headers.get("Content-Range");
      if (contentRange && !contentRange.startsWith(`bytes ${offset}-${end}/`)) {
        throw new Error("File source returned an unexpected Content-Range");
      }

      return bytes;
    }
  };
}
