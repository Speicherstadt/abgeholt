/** TOTP nach RFC 6238 (HMAC-SHA1, 30 s, 6 Ziffern), wie Authenticator-Apps es rechnen. */
import { createHmac } from "node:crypto";

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** Nimmt das Geheimnis als Base32 (mit Leerzeichen, wie Portale es anzeigen) oder als otpauth://-URI. */
export function parseTotpSecret(input: string): Uint8Array {
  let secret = input.trim();
  if (secret.startsWith("otpauth://")) {
    secret = new URL(secret).searchParams.get("secret") ?? "";
  }
  const clean = secret.toUpperCase().replace(/[\s-]/g, "").replace(/=+$/, "");
  if (!clean || /[^A-Z2-7]/.test(clean)) throw new Error("TOTP-Geheimnis ist kein Base32");
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const char of clean) {
    buffer = (buffer << 5) | alphabet.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
    }
  }
  return new Uint8Array(bytes);
}

export function totp(secret: Uint8Array, now = Date.now(), digits = 6, period = 30): string {
  const counter = Math.floor(now / 1000 / period);
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const hmac = createHmac("sha1", secret).update(message).digest();
  const offset = hmac[hmac.length - 1]! & 0x0f;
  const code = (hmac.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits;
  return String(code).padStart(digits, "0");
}
