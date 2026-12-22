const YOTO_BASE = "https://yotofiles.com/api/account/v1";

async function request(env, path, options = {}) {
  if (!env.YOTO_ACCOUNT_KEY) {
    throw new Error("YOTO_ACCOUNT_KEY is not configured");
  }

  const headers = new Headers(options.headers || {});
  headers.set("Authorization", "Bearer " + env.YOTO_ACCOUNT_KEY);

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
    throw error;
  }

  return data;
}

export function yotoGetMe(env) {
  return request(env, "/me");
}

export function yotoGetBalance(env) {
  return request(env, "/balance");
}

export function yotoListBots(env) {
  return request(env, "/bots");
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

export function yotoStartUpload(env, { botId, filename, size, type = "document" }) {
  return request(env, "/uploads", {
    method: "POST",
    json: { bot_id: botId, filename, size, type }
  });
}

export function yotoGetUpload(env, uploadId) {
  return request(env, "/uploads/" + encodeURIComponent(uploadId));
}

export function yotoUploadPart(env, uploadId, partNumber, bytes) {
  return request(env, "/uploads/" + encodeURIComponent(uploadId) + "/" + partNumber, {
    method: "PUT",
    headers: { "Content-Type": "application/octet-stream", "Content-Length": String(bytes.byteLength) },
    body: bytes
  });
}

export function yotoFinishUpload(env, uploadId) {
  return request(env, "/uploads/" + encodeURIComponent(uploadId) + "/finish", {
    method: "POST",
    json: {}
  });
}

export function yotoCreateMaterial(env, { botId, uploadId, name, caption }) {
  const body = { bot_id: botId, upload_id: uploadId };
  if (name) body.name = name;
  if (caption) body.caption = caption;
  return request(env, "/materials", { method: "POST", json: body });
}

export function yotoListMaterials(env, botId, before) {
  const params = new URLSearchParams({ bot_id: String(botId) });
  if (before) params.set("before", String(before));
  return request(env, "/materials?" + params.toString());
}

export function yotoListChannels(env, botId) {
  return request(env, "/channels?bot_id=" + encodeURIComponent(botId));
}

export function yotoAddChannel(env, { botId, channel, mode = "check" }) {
  return request(env, "/channels", {
    method: "POST",
    json: { bot_id: botId, channel, mode }
  });
}
