/** Was mehrere Dateien der Website brauchen: Adresse, Repository, Sprachen, Beschreibung. */
import { createRoutes } from "@speicherstadt/docs";

export const SITE = "https://speicherstadt.org/abgeholt";
export const REPO = "https://github.com/Speicherstadt/abgeholt";
export const DESCRIPTION =
  "Abgeholt fetches your invoices from online portals – via API or in the browser with your own session – and hands them on via file webhook, for example to the document archive Belegt or the bookkeeping app Haben. Open source, self-hosted, no subscription.";
const DESCRIPTION_DE =
  "Abgeholt holt deine Rechnungen aus Online-Portalen – per API oder im Browser mit deiner eigenen Sitzung – und gibt sie per Datei-Webhook weiter, etwa an das Belegarchiv Belegt oder die Buchhaltung Haben. Open Source, selbst betrieben, ohne Abo.";
export const LANGUAGES = { en: "English", de: "Deutsch" };
export const routes = createRoutes({ site: SITE, languages: Object.keys(LANGUAGES) });

const application = (lang: "en" | "de") => ({
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "Abgeholt",
  url: routes.address("index", lang),
  description: lang === "de" ? DESCRIPTION_DE : DESCRIPTION,
  applicationCategory: "BusinessApplication",
  operatingSystem: "Linux, Windows, macOS",
  // Die Sprachen der App, nicht der Doku
  inLanguage: ["de", "en"],
  isAccessibleForFree: true,
  license: "https://www.gnu.org/licenses/agpl-3.0.html",
  screenshot: `${SITE}/assets/screenshots/${lang === "de" ? "de/" : ""}rechnungen-hell.png`,
  downloadUrl: `${REPO}/releases/latest`,
  offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" },
  sameAs: [REPO],
});

/** Suchmaschinen lesen die Startseite als Anwendung (schema.org); das Vorschaubild setzt das Paket dazu */
export const structuredData = { en: application("en"), de: application("de") };
