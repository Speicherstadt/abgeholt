/**
 * Prüft die gebaute Website; was geprüft wird, steht in @speicherstadt/docs/check: Links und Anker, Angaben für
 * Suchmaschinen, stehengebliebenes Markdown, das Datum unter jeder Seite, keine fremden Schriften. Hier nur, was
 * Abgeholt eigen ist. Die Demo kommt erst nach dem Build dazu.
 */
import { join } from "node:path";
import { runCheck } from "@speicherstadt/docs/check";
import { LANGUAGES, SITE } from "../src/site.ts";

await runCheck(join(import.meta.dirname, "../dist"), {
  site: SITE,
  languages: Object.keys(LANGUAGES),
  later: ["/demo/"],
  everywhere: ["teufel-it.de/de/impressum/", "speicherstadt.org/datenschutz/"],
  required: [
    ["index.html", "application/ld+json"],
    ["de/index.html", "application/ld+json"],
    ["de/index.html", "assets/screenshots/de/"],
    ["de/ueberblick.html", `hreflang="en" href="${SITE}/ueberblick.html"`],
  ],
});
