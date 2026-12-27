const ENC_PREFIX = "enc:v1:";
const keyCache = new Map();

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
  const rawSecret =
    String(env?.TOKEN_ENCRYPTION_KEY || "").trim() ||
    String(env?.GOOGLE_CLIENT_SECRET || "").trim() ||
    String(env?.GROQ_API_KEY || "").trim() ||
    "postpilot-local-dev-fallback-key";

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
 * Encrypts sensitive tokens at rest using AES-256-GCM.
 * Empty values are returned as "".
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
 * Decrypts AES-256-GCM secrets. Gracefully returns legacy plaintext values
 * so existing D1 rows continue working without manual migration.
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
