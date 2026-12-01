/**
 * Zum Entwickeln: übernimmt die Sitzung eines Portals aus dem Entwickler-Browserprofil (Skill
 * browser-profile) in ein Konto von Abgeholt, damit ein Test-Abruf ohne erneutes Anmelden läuft.
 *
 *   bun scripts/session-from-profile.ts <Konto-ID> <Domain> [CDP, Vorgabe http://127.0.0.1:9223] [Abgeholt, Vorgabe http://localhost:4317]
 *
 * Übernommen werden nur Cookies der Domain (und ihrer Subdomains), nichts anderes aus dem Profil.
 */
import { chromium } from "playwright";

const [accountId, domain, cdp = "http://127.0.0.1:9223", base = "http://localhost:4317"] =
  process.argv.slice(2);
if (!accountId || !domain) {
  console.error("Aufruf: bun scripts/session-from-profile.ts <Konto-ID> <Domain> [CDP] [Abgeholt]");
  process.exit(2);
}
const browser = await chromium.connectOverCDP(cdp);
const context = browser.contexts()[0];
if (!context) throw new Error("Kein Kontext im Browser");
const all = await context.cookies();
const cookies = all.filter((c) => {
  const host = c.domain.replace(/^\./, "");
  return host === domain || host.endsWith(`.${domain}`);
});
await browser.close();
const response = await fetch(`${base}/api/v1/accounts/${accountId}/session`, {
  method: "PUT",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ cookies, origins: [] }),
});
console.log(response.status, `${cookies.length} Cookies für ${domain} übernommen`);
