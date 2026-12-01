/**
 * Geheimnisse (Tokens der Konten, Header der Webhooks) liegen nur verschlüsselt in der Datenbank:
 * AES-256-GCM mit einem Schlüssel in <Datenordner>/secret.key (nur für den Nutzer lesbar).
 * Eine Kopie der Datenbank allein verrät so kein Token.
 */
import { chmod, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

export interface Cipher {
  encrypt(value: Record<string, string>): Promise<string>;
  decrypt(ciphertext: string | null): Promise<Record<string, string>>;
}

export async function loadCipher(dataDir: string): Promise<Cipher> {
  const file = join(dataDir, "secret.key");
  let raw: Uint8Array<ArrayBuffer>;
  try {
    raw = Uint8Array.from(Buffer.from((await readFile(file, "utf8")).trim(), "base64"));
  } catch {
    raw = crypto.getRandomValues(new Uint8Array(32));
    await writeFile(file, `${Buffer.from(raw).toString("base64")}\n`, { mode: 0o600, flag: "wx" });
  }
  await chmod(file, 0o600);
  if (raw.length !== 32) throw new Error(`${file}: Schlüssel muss 32 Bytes haben`);
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);

  return {
    async encrypt(value) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const plain = new TextEncoder().encode(JSON.stringify(value));
      const sealed = new Uint8Array(
        await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain),
      );
      return `v1:${Buffer.from(iv).toString("base64")}:${Buffer.from(sealed).toString("base64")}`;
    },
    async decrypt(ciphertext) {
      if (!ciphertext) return {};
      const [version, iv, sealed] = ciphertext.split(":");
      if (version !== "v1" || !iv || !sealed) throw new Error("Unbekanntes Chiffrat");
      const plain = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: Buffer.from(iv, "base64") },
        key,
        Buffer.from(sealed, "base64"),
      );
      return JSON.parse(new TextDecoder().decode(plain)) as Record<string, string>;
    },
  };
}
