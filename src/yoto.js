const YOTO_BASE = "https://yotofiles.com/api/account/v1";
const RETRYABLE_STATUS = new Set([408, 429, 502, 503, 504]);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function request(env, path, options = {}, apiKey) {
  const credential = apiKey || env.YOTO_API_KEY || env.YOTO_ACCOUNT_KEY;
  if (!credential) {
    throw new Error("A Yoto User API key is not configured");
  }

  const maxAttempts = options.retries ?? 5;
  let lastError;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      const headers = new Headers(options.headers || {});
      headers.set("Authorization", "Bearer " + credential);

      if (options.json !== undefined) {
        headers.set("Content-Type", "application/json");
      }

      const response = await fetch(YOTO_BASE + path, {
        method: options.method || "GET",
        headers,
        body: options.json !== undefined ? JSON.stringify(options.json) : options.body
      });

      const raw = await response.text();
      let data;
      try {
        data = raw ? JSON.parse(raw) : {};
      } catch {
        data = { message: raw };
      }

      if (!response.ok) {
        const error = new Error(data.message || `Yoto API error: HTTP ${response.status}`);
        error.status = response.status;
        error.data = data;
        if (!RETRYABLE_STATUS.has(response.status) || attempt === maxAttempts - 1) {
          throw error;
        }
        lastError = error;
      } else {
        return data;
      }
    } catch (error) {
      if (error.status && !RETRYABLE_STATUS.has(error.status)) throw error;
      lastError = error;
      if (attempt === maxAttempts - 1) throw error;
    }

    await sleep(Math.min(8000, 500 * (2 ** attempt)));
  }

  throw lastError || new Error("Yoto request failed");
}

export function yotoGetMe(env, apiKey) {
  return request(env, "/me", {}, apiKey);
}

export function yotoGetBalance(env) {
  return request(env, "/balance");
}

export function yotoListBots(env, apiKey) {
  return request(env, "/bots", {}, apiKey);
}

export function yotoCreateBot(env, token) {
  return request(env, "/bots", {
    method: "POST",
    json: token ? { token } : {}
  });
}

export function yotoGetBotRequest(env, requestId) {
  return request(env, "/bots/requests/" + encodeURIComponent(requestId));
}

export function yotoStartUpload(env, { botId, filename, size, type = "document" }, apiKey) {
  return request(env, "/uploads", {
    method: "POST",
    json: { bot_id: String(botId), filename, size, type }
  }, apiKey);
}

export function yotoGetUpload(env, uploadId, apiKey) {
  return request(env, "/uploads/" + encodeURIComponent(uploadId), {}, apiKey);
}

export function yotoUploadPart(env, uploadId, partNumber, bytes, apiKey) {
  const body = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return request(env, "/uploads/" + encodeURIComponent(uploadId) + "/" + partNumber, {
    method: "PUT",
    headers: { "Content-Type": "application/octet-stream" },
    body
  }, apiKey);
}

export function yotoFinishUpload(env, uploadId, apiKey) {
  return request(env, "/uploads/" + encodeURIComponent(uploadId) + "/finish", {
    method: "POST",
    json: {}
  }, apiKey);
}

export function yotoCreateMaterial(env, { botId, uploadId, name, caption }, apiKey) {
  const body = { bot_id: String(botId), upload_id: uploadId };
  if (name) body.name = name;
  if (caption) body.caption = caption;
  return request(env, "/materials", { method: "POST", json: body }, apiKey);
}

export function yotoListMaterials(env, botId, before) {
  const params = new URLSearchParams({ bot_id: String(botId) });
  if (before !== undefined && before !== null) params.set("before", String(before));
  return request(env, "/materials?" + params.toString());
}

export function yotoListChannels(env, botId) {
  return request(env, "/channels?bot_id=" + encodeURIComponent(botId));
}

export function yotoAddChannel(env, { botId, channel, mode = "check" }) {
  return request(env, "/channels", {
    method: "POST",
    json: { bot_id: String(botId), channel, mode }
  });
}

/**
 * Uploads and publishes a file using a random-access source.
 * source.readPart(partNumber, offset, length) must resolve to Uint8Array or ArrayBuffer.
 * Keep the source outside this module (for example, an object store or an MTProto
 * bridge); a Worker cannot read a phone's local file directly.
 */
export async function yotoUploadAndPublish(env, {
  botId, filename, size, source, type = "document", name, caption, apiKey
}) {
  if (!source || typeof source.readPart !== "function") {
    throw new Error("A random-access file source with readPart() is required");
  }
  if (!Number.isSafeInteger(size) || size < 1) {
    throw new Error("File size must be a positive safe integer");
  }
  if (typeof filename !== "string" || filename.length < 1 || filename.length > 180) {
    throw new Error("Filename must contain 1 to 180 characters");
  }
  if (!["document", "photo", "video", "audio", "animation"].includes(type)) {
    throw new Error("Unsupported Yoto upload type");
  }
  if (botId === undefined || botId === null || String(botId).length === 0) {
    throw new Error("A Yoto storage bot ID is required");
  }

  const account = await yotoGetMe(env, apiKey);
  const maxBytes = account?.uploads?.max_bytes;
  if (Number.isFinite(maxBytes) && size > maxBytes) {
    throw new Error(`File exceeds this Yoto account limit (${maxBytes} bytes)`);
  }

  const upload = await yotoStartUpload(env, { botId, filename, size, type }, apiKey);
  if (!upload.upload_id || !Number.isInteger(upload.part_size) || upload.part_size < 1 ||
      !Number.isInteger(upload.parts) || upload.parts < 1) {
    throw new Error("Yoto returned an invalid upload plan");
  }
  if (upload.parts > 4000) {
    throw new Error("Yoto upload plan exceeds the documented part-number limit");
  }
  const expectedParts = Math.ceil(size / upload.part_size);
  if (upload.parts !== expectedParts) {
    throw new Error("Yoto returned a part count inconsistent with the file size and part_size");
  }
  if (upload.size !== undefined && upload.size !== size) {
    throw new Error("Yoto upload plan size does not match the source file size");
  }

  // Query state so interrupted uploads can be resumed from the server's accepted parts.
  const state = await yotoGetUpload(env, upload.upload_id, apiKey);
  if (state.ready) {
    return yotoCreateMaterial(env, { botId, uploadId: upload.upload_id, name, caption }, apiKey);
  }

  if (!Array.isArray(state.received_parts) || !Number.isInteger(state.next_part) ||
      state.next_part < 0 || state.next_part > upload.parts) {
    throw new Error("Yoto returned an invalid upload resume state");
  }
  const received = new Set(state.received_parts);
  for (const part of received) {
    if (!Number.isInteger(part) || part < 0 || part >= upload.parts) {
      throw new Error("Yoto returned an invalid received part number");
    }
  }
  const firstMissing = state.next_part;
  const missing = [];
  for (let part = firstMissing; part < upload.parts; part += 1) {
    if (!received.has(part)) missing.push(part);
  }

  const concurrency = Math.max(1, Math.min(8, state.parallelism || upload.parallelism || 1));
  let cursor = 0;
  const workers = Array.from({ length: Math.min(concurrency, missing.length) }, async () => {
    while (cursor < missing.length) {
      const partNumber = missing[cursor++];
      const offset = partNumber * upload.part_size;
      const length = Math.min(upload.part_size, size - offset);
      const raw = await source.readPart(partNumber, offset, length);
      const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
      if (bytes.byteLength !== length) {
        throw new Error(`Source returned ${bytes.byteLength} bytes for part ${partNumber}; expected ${length}`);
      }
      await yotoUploadPart(env, upload.upload_id, partNumber, bytes, apiKey);
    }
  });
  await Promise.all(workers);

  const finished = await yotoFinishUpload(env, upload.upload_id, apiKey);
  if (!finished.ready) {
    throw new Error("Yoto has not marked the upload ready; do not publish it yet");
  }

  return yotoCreateMaterial(env, { botId, uploadId: upload.upload_id, name, caption }, apiKey);
}
