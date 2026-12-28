/** Was mehrere Dateien der Website brauchen: Adresse, Repository, Sprache, Beschreibung. */

export const SITE = "https://speicherstadt.org/abgeholt";
export const REPO = "https://github.com/Speicherstadt/abgeholt";
export const DESCRIPTION =
  "Abgeholt fetches your invoices from online portals – via API or in the browser with your own session – and hands them on via file webhook, for example to the document archive Belegt or the bookkeeping app Haben. Open source, self-hosted, no subscription.";
export const LANGUAGES = { en: "English" };

/** Suchmaschinen lesen die Startseite als Anwendung (schema.org); das Vorschaubild setzt das Paket dazu */
export const structuredData = {
  en: {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "Abgeholt",
    url: `${SITE}/`,
    description: DESCRIPTION,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Linux, Windows, macOS",
    // Die Sprache der App, nicht der Doku
    inLanguage: "de",
    isAccessibleForFree: true,
    license: "https://www.gnu.org/licenses/agpl-3.0.html",
    screenshot: `${SITE}/assets/screenshots/rechnungen-hell.png`,
    downloadUrl: `${REPO}/releases/latest`,
    offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" },
    sameAs: [REPO],
  },
};
