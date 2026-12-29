import type { Footer } from "@speicherstadt/docs";
import { REPO } from "./site.ts";

export const footer: Footer = {
  claim: {
    en: "Invoices from online portals, fetched on your own computer.",
    de: "Rechnungen aus Online-Portalen, abgeholt auf deinem eigenen Rechner.",
  },
  columns: [
    {
      title: { en: "Project", de: "Projekt" },
      links: [{ label: { en: "Source code on GitHub", de: "Quellcode auf GitHub" }, href: REPO }],
    },
  ],
  legal: {
    text: {
      en: "License AGPL-3.0 · © Tristan Teufel and contributors · Amazon, eBay, GitHub, Cloudflare, smartmobil.de and GetMyInvoices are trademarks of their owners; Abgeholt is not affiliated with them.",
      de: "Lizenz AGPL-3.0 · © Tristan Teufel und Mitwirkende · Amazon, eBay, GitHub, Cloudflare, smartmobil.de und GetMyInvoices sind Marken ihrer Inhaber; Abgeholt steht in keiner Verbindung zu ihnen.",
    },
    links: [
      { label: "Impressum", href: "https://teufel-it.de/de/impressum/" },
      { label: "Datenschutz", href: "https://speicherstadt.org/datenschutz/" },
    ],
  },
};
