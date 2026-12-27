const ENC_PREFIX = "enc:v1:";
const keyCache = new Map();
const hmacKeyCache = new Map();

function resolveSecretMaterial(env) {
  const dedicatedKey = String(env?.TOKEN_ENCRYPTION_KEY || "").trim();

  if (!dedicatedKey) {
    const isProductionPages =
      env?.CF_PAGES === "1" &&
      !String(env?.CF_PAGES_URL || "").includes("localhost") &&
      !String(env?.CF_PAGES_URL || "").includes("127.0.0.1");

    if (isProductionPages) {
      const err = new Error(
        "Server configuration error: TOKEN_ENCRYPTION_KEY secret is required in Cloudflare Pages."
      );
      err.status = 500;
      throw err;
    }
  }

  return dedicatedKey || "postpilot-local-dev-fallback-key";
}

function toHex(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

function toBase64(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function fromBase64(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

async function getAesKey(env) {
  const rawSecret = resolveSecretMaterial(env);

  if (keyCache.has(rawSecret)) {
    return keyCache.get(rawSecret);
  }

  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`pp-token-key:${rawSecret}`)
  );
  const key = await crypto.subtle.importKey(
    "raw",
    digest,
    { name: "AES-GCM" },
    false,
    ["encrypt", "decrypt"]
  );
  keyCache.set(rawSecret, key);
  return key;
}

/**
 * Encrypts sensitive OAuth tokens at rest using AES-256-GCM with a dedicated TOKEN_ENCRYPTION_KEY.
 * Never falls back to GROQ_API_KEY or GOOGLE_CLIENT_SECRET.
 */
export async function encryptSecret(env, plaintext) {
  const text = String(plaintext || "");
  if (!text) return "";
  if (text.startsWith(ENC_PREFIX)) return text;

  const key = await getAesKey(env);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(text);
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoded
  );

  return `${ENC_PREFIX}${toBase64(iv)}:${toBase64(new Uint8Array(ciphertext))}`;
}

/**
 * Decrypts AES-256-GCM secrets. Gracefully returns legacy plaintext values.
 */
export async function decryptSecret(env, storedValue) {
  const val = String(storedValue || "");
  if (!val) return "";
  if (!val.startsWith(ENC_PREFIX)) return val;

  try {
    const rest = val.slice(ENC_PREFIX.length);
    const sepIdx = rest.indexOf(":");
    if (sepIdx <= 0) return "";
    const iv = fromBase64(rest.slice(0, sepIdx));
    const ct = fromBase64(rest.slice(sepIdx + 1));
    const key = await getAesKey(env);
    const plainBuf = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv },
      key,
      ct
    );
    return new TextDecoder().decode(plainBuf);
  } catch {
    return "";
  }
}

async function getHmacKey(env) {
  const rawSecret = resolveSecretMaterial(env);
  if (hmacKeyCache.has(rawSecret)) {
    return hmacKeyCache.get(rawSecret);
  }
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(`pp-media-hmac:${rawSecret}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  hmacKeyCache.set(rawSecret, key);
  return key;
}

/**
 * Generates an HMAC-SHA256 hex signature for temporary R2 media streaming URLs.
 */
export async function signMediaToken(env, key, expSec) {
  const hmacKey = await getHmacKey(env);
  const payload = `${String(key)}:${String(expSec)}`;
  const sigBuf = await crypto.subtle.sign("HMAC", hmacKey, new TextEncoder().encode(payload));
  return toHex(new Uint8Array(sigBuf));
}

/**
 * Constant-time string comparison using fixed-length SHA-256 digests + byte XOR
 * so neither content nor length differences leak timing side-channels.
 */
export async function timingSafeEqualStr(a, b) {
  const enc = new TextEncoder();
  const aBytes = enc.encode(String(a ?? ""));
  const bBytes = enc.encode(String(b ?? ""));
  const [aDigest, bDigest] = await Promise.all([
    crypto.subtle.digest("SHA-256", aBytes),
    crypto.subtle.digest("SHA-256", bBytes),
  ]);
  const aView = new Uint8Array(aDigest);
  const bView = new Uint8Array(bDigest);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < aView.length; i += 1) {
    diff |= aView[i] ^ bView[i];
  }
  return diff === 0;
}

/**
 * Constant-time verification of a signed R2 media URL token and expiration timestamp.
 */
export async function verifyMediaToken(env, key, expSec, sig) {
  const expNum = Number(expSec);
  if (!key || !sig || !Number.isFinite(expNum)) return false;
  if (Math.floor(Date.now() / 1000) > expNum) return false;

  const expected = await signMediaToken(env, key, expNum);
  const actual = String(sig).trim().toLowerCase();
  return timingSafeEqualStr(actual, expected);
}
