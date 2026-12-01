/**
 * Bitwarden (bitwarden.com): Rechnungen des Abos aus „Einstellungen › Abonnement › Rechnungsverlauf“, über die API
 * mit dem persönlichen API-Schlüssel (Konto › Sicherheit › Schlüssel › API-Schlüssel anzeigen). Der Schlüssel meldet
 * an der API an, ohne Master-Passwort; der Tresor bleibt verschlüsselt, Rechnungen sind es nicht. Liste aus
 * `/accounts/billing/invoices?status=paid`, das PDF von Stripe (`pdfUrl`).
 */
import { defineApiRecipe } from "../../src/recipe/contract.ts";

const IDENTITY = "https://identity.bitwarden.com/connect/token";
const API = "https://api.bitwarden.com";

interface BitwardenInvoice {
  id: string;
  amount: number;
  date: string;
  pdfUrl: string;
  number: string;
  paid: boolean;
}

/** Gleiche Geräte-ID bei jedem Abruf, sonst meldet Bitwarden jedes Mal ein neues Gerät */
async function geraet(clientId: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`abgeholt:${clientId}`),
  );
  const h = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

async function anmelden(fetch: typeof globalThis.fetch, clientId: string, clientSecret: string) {
  const response = await fetch(IDENTITY, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      scope: "api",
      client_id: clientId,
      client_secret: clientSecret,
      // 25: Linux-CLI, wie die Bitwarden-CLI mit API-Schlüssel
      deviceType: "25",
      deviceIdentifier: await geraet(clientId),
      deviceName: "Abgeholt",
    }),
  });
  const json = (await response.json().catch(() => null)) as {
    access_token?: string;
    error_description?: string;
  } | null;
  if (!response.ok || !json?.access_token) {
    throw new Error(
      `Anmeldung mit dem API-Schlüssel abgelehnt: ${json?.error_description ?? `HTTP ${response.status}`}`,
    );
  }
  return json.access_token;
}

export default defineApiRecipe({
  id: "bitwarden",
  name: "Bitwarden",
  version: "1.0.0",
  secrets: [
    { name: "client_id", label: "client_id des API-Schlüssels (beginnt mit user.)" },
    { name: "client_secret", label: "client_secret des API-Schlüssels" },
  ],

  async listInvoices({ fetch, secrets, step }, { since }) {
    const token = await step("Mit dem API-Schlüssel anmelden", () =>
      anmelden(fetch, secrets.client_id ?? "", secrets.client_secret ?? ""),
    );
    const liste = await step("Rechnungsverlauf lesen", async () => {
      const response = await fetch(`${API}/accounts/billing/invoices?status=paid`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error(`Rechnungsverlauf: HTTP ${response.status}`);
      return (await response.json()) as BitwardenInvoice[];
    });
    return liste
      .filter((i) => i.paid && i.date.slice(0, 10) >= since)
      .map((i) => ({
        id: i.number || i.id,
        date: i.date.slice(0, 10),
        total: Math.round(i.amount * 100),
        currency: "USD",
        title: "Bitwarden Abo",
        data: { pdf: i.pdfUrl },
      }));
  },

  async download({ fetch, step }, invoice) {
    const { pdf } = invoice.data as { pdf: string };
    const bytes = await step("Rechnung von Stripe laden", async () => {
      const response = await fetch(pdf);
      if (!response.ok) throw new Error(`Rechnung: HTTP ${response.status}`);
      return new Uint8Array(await response.arrayBuffer());
    });
    if (new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-")
      throw new Error("Rechnung: kein PDF");
    return { bytes, filename: `bitwarden-${invoice.id}.pdf` };
  },
});
