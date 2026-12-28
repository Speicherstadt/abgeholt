import type { Footer } from "@speicherstadt/docs";
import { REPO } from "./site.ts";

export const footer: Footer = {
  claim: "Invoices from online portals, fetched on your own computer.",
  columns: [{ title: "Project", links: [{ label: "Source code on GitHub", href: REPO }] }],
  legal: {
    text: "License AGPL-3.0 · © Tristan Teufel and contributors · Amazon, eBay, GitHub, Cloudflare, smartmobil.de and GetMyInvoices are trademarks of their owners; Abgeholt is not affiliated with them.",
    links: [
      { label: "Impressum", href: "https://teufel-it.de/de/impressum/" },
      { label: "Datenschutz", href: "https://speicherstadt.org/datenschutz/" },
    ],
  },
};
