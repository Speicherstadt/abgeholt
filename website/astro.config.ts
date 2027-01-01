// docs/ als Website unter https://speicherstadt.org/abgeholt/; das meiste kommt aus @speicherstadt/docs
// (Speicherstadt/bausteine). .github/workflows/docs.yml veröffentlicht sie und legt die Demo unter demo/ dazu.
import { docsConfig } from "@speicherstadt/docs";
import { defineConfig } from "astro/config";
import { version } from "../package.json";
import { footer } from "./src/footer.ts";
import { movedAnchors } from "./src/moved-anchors.ts";
import { nav } from "./src/nav.ts";
import { DESCRIPTION, LANGUAGES, REPO, SITE, structuredData } from "./src/site.ts";
import { symbols } from "./src/symbols.ts";

export default defineConfig(
  docsConfig({
    site: SITE,
    title: "Abgeholt",
    description: DESCRIPTION,
    languages: LANGUAGES,
    // Das Grün der App („erledigt“); der Hauptknopf bleibt wie bisher schwarz oder weiß
    accent: { light: "#15803d", dark: "#4ade80" },
    version,
    repo: REPO,
    nav,
    movedAnchors,
    symbols,
    footer,
    files: ["assets/screenshots/**/*.png", "assets/*.json"],
    pictures: "assets/screenshots/**/*.png",
    previewImage: {
      en: "assets/screenshots/rechnungen-hell.png",
      de: "assets/screenshots/de/rechnungen-hell.png",
    },
    structuredData,
    starlight: { logo: { src: "../public/icon.svg" }, customCss: ["./src/styles/portale.css"] },
  }),
);
