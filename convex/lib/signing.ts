/** HMAC-SHA256 helpers on Web Crypto, available in Convex's default runtime. */

export const SIGNATURE_HEADER = "X-LendLoop-Signature";
export const TIMESTAMP_HEADER = "X-LendLoop-Timestamp";

/** Signatures older (or further ahead) than this are refused, which limits replays. */
export const MAX_SKEW_SECONDS = 300;

const encoder = new TextEncoder();

async function importKey(secret: string, usage: "sign" | "verify") {
  return await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    [usage],
  );
}

export async function sign(secret: string, message: string): Promise<string> {
  const key = await importKey(secret, "sign");
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return Array.from(new Uint8Array(signature), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** crypto.subtle.verify compares in constant time. */
export async function verify(
  secret: string,
  message: string,
  signatureHex: string,
): Promise<boolean> {
  if (!/^[0-9a-f]{64}$/.test(signatureHex)) return false;
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 32; i++) bytes[i] = parseInt(signatureHex.slice(i * 2, i * 2 + 2), 16);
  const key = await importKey(secret, "verify");
  return await crypto.subtle.verify("HMAC", key, bytes, encoder.encode(message));
}

/**
 * The exact text n8n signs when it calls Convex. Including the method and path
 * stops a signature for one endpoint from being replayed against another.
 */
export function canonicalRequest(parts: {
  timestamp: string;
  method: string;
  path: string;
  body: string;
}): string {
  return [parts.timestamp, parts.method, parts.path, parts.body].join("\n");
}

export function isFresh(timestamp: string, nowMs: number): boolean {
  if (!/^\d{10}$/.test(timestamp)) return false;
  return Math.abs(nowMs / 1000 - Number(timestamp)) <= MAX_SKEW_SECONDS;
}
