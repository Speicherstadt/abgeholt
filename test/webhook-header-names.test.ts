/**
 * Namen der Header eines Webhook-Ziels (#131): Ein Name, den HTTP nicht kennt, fällt beim Speichern auf und nicht erst
 * bei der Zustellung. Schon gespeicherte Ziele lassen sich weiter umbenennen.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type Db, openDb } from "../src/server/db/index.ts";
import { type Cipher, loadCipher } from "../src/server/secrets.ts";
import { createService, type Service } from "../src/server/service.ts";
import { isHeaderName } from "../src/server/webhook/header-name.ts";
import { testDir } from "./helpers.ts";

const url = "https://example.org/x";
const rejected = { status: 400, messageCode: "webhook_header_name_invalid" };

let service: Service;
let db: Db;
let cipher: Cipher;
let cleanup: () => Promise<void>;

beforeEach(async () => {
  const t = await testDir("webhook-header-names");
  cleanup = t.cleanup;
  db = openDb(`${t.dir}/abgeholt.db`);
  cipher = await loadCipher(t.dir);
  service = createService({ db, dataDir: t.dir, recipes: new Map(), cipher });
});

afterEach(async () => {
  await service.idle();
  db.$client.close();
  await cleanup();
});

/** Ein Ziel, wie es vor der Prüfung gespeichert werden konnte */
async function storedTarget(headers: Record<string, string>) {
  const hook = await service.createWebhook({ name: "Alt", url });
  db.$client.run("UPDATE webhooks SET headers_ciphertext = ? WHERE id = ?", [
    await cipher.encrypt(headers),
    hook.id,
  ]);
  return hook.id;
}

describe("isHeaderName", () => {
  it("nimmt genau die Namen an, aus denen die Zustellung eine Anfrage bauen kann", () => {
    const ascii = Array.from({ length: 128 }, (_, code) => `X${String.fromCharCode(code)}Y`);
    for (const name of ["", "Ä", "X-€", "Authorization", ...ascii]) {
      const works = (() => {
        try {
          new Headers().set(name, "v");
          return true;
        } catch {
          return false;
        }
      })();
      expect(isHeaderName(name), JSON.stringify(name)).toBe(works);
    }
  });
});

describe("Header-Namen beim Speichern", () => {
  it("weist beim Anlegen einen ungültigen Namen ab, ohne ihn zu nennen: Ohne Doppelpunkt steht der Token darin", async () => {
    for (const name of ["Authorization Bearer geheim", "X Token", "Schlüssel"]) {
      const error = await service.createWebhook({ name: "W", url, headers: { [name]: "" } }).then(
        () => expect.unreachable("der Name sollte abgewiesen werden"),
        (e: Error) => e,
      );
      expect(error).toMatchObject(rejected);
      expect(JSON.stringify({ ...error, message: error.message })).not.toContain(name);
    }
    expect(await service.listWebhooks()).toEqual([]);
  });

  it("weist beim Ändern einen neuen ungültigen Namen ab und behält die gespeicherten Header", async () => {
    const hook = await service.createWebhook({ name: "W", url, headers: { "X-Token": "t" } });
    await expect(
      service.updateWebhook(hook.id, { name: "Neu", headers: { "X-Token": "", "X Token": "u" } }),
    ).rejects.toMatchObject(rejected);
    expect(await service.getWebhook(hook.id)).toMatchObject({
      name: "W",
      headerNames: ["X-Token"],
    });
  });

  it("lässt ein schon gespeichertes Ziel umbenennen, wenn die Oberfläche den Namen ohne Wert mitschickt", async () => {
    const id = await storedTarget({ "X Token": "t" });
    const renamed = await service.updateWebhook(id, { name: "Neu", headers: { "X Token": "" } });
    expect(renamed).toMatchObject({ name: "Neu", headerNames: ["X Token"] });
    await expect(
      service.updateWebhook(id, { headers: { "X Token": "neu" } }),
    ).rejects.toMatchObject(rejected);
  });

  it("behält den Wert, wenn die Oberfläche Leerzeichen am Rand des gespeicherten Namens abschneidet", async () => {
    const id = await storedTarget({ " X-Token ": "geheim" });
    const renamed = await service.updateWebhook(id, { name: "Neu", headers: { "X-Token": "" } });
    expect(renamed).toMatchObject({ name: "Neu", headerNames: ["X-Token"] });
    const { headers } = db.$client
      .query("SELECT headers_ciphertext AS headers FROM webhooks WHERE id = ?")
      .get(id) as { headers: string };
    expect(await cipher.decrypt(headers)).toEqual({ "X-Token": "geheim" });
  });

  it("weist beim Ändern eine neue Zeile ohne Doppelpunkt ab, statt sie still wegzulassen", async () => {
    const hook = await service.createWebhook({ name: "W", url, headers: { "X-Token": "t" } });
    await expect(
      service.updateWebhook(hook.id, {
        headers: { "X-Token": "", "Authorization Bearer geheim": "" },
      }),
    ).rejects.toMatchObject(rejected);
  });

  it("behält den Wert, wenn die API den gespeicherten Namen mit Leerzeichen am Rand unverändert mitschickt", async () => {
    const id = await storedTarget({ " X-Token ": "geheim" });
    const renamed = await service.updateWebhook(id, { name: "Neu", headers: { " X-Token ": "" } });
    expect(renamed).toMatchObject({ name: "Neu", headerNames: [" X-Token "] });
  });

  it("gibt so einen Wert nicht an einen neuen Server weiter", async () => {
    const id = await storedTarget({ " X-Token ": "geheim" });
    await expect(
      service.updateWebhook(id, { url: "https://example.com/x", headers: { "X-Token": "" } }),
    ).rejects.toMatchObject({ status: 400, messageCode: "webhook_headers_new_server" });
  });
});
