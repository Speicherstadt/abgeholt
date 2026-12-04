/**
 * MCP-Werkzeuge zum Entwickeln von Rezepten (Recht „develop“): Anleitung und Vertrag, Rezept lesen, speichern und
 * testen, Portal im sichtbaren Fenster öffnen und lesen. Ein Rezept ist Code, der mit den Rechten der App läuft.
 */
import { z } from "zod";
import { defineTool, findAccount, type McpTool } from "./tool.ts";

/** Was ein Agent vor dem ersten Rezept wissen muss (Kurzfassung des Skills recipe-author) */
const GUIDE = `So entsteht ein Rezept mit Abgeholt:

1. Kennung wählen: der Name des Portals in Kleinbuchstaben, Ziffern und -, für ein Land mit dessen Kürzel am Ende
   (etwa stadtwerke-ulm-de, siehe unten); ohne Land endet sie nicht auf - und zwei Buchstaben. Gibt es eine API mit
   Rechnungen als PDF und ein Token, wird es ein API-Rezept (defineApiRecipe, Token in secrets); sonst ein
   Browser-Rezept (defineBrowserRecipe).
2. Browser-Rezept: portal_open mit der Login-Seite. Der Mensch meldet sich SELBST an (Passwort, Captcha, zweiter
   Faktor); du siehst und tippst keine Zugangsdaten und löst keine Captchas. Warte, bis er „fertig“ sagt.
3. Mit portal_page und portal_network den Weg zur Rechnungsliste und zum PDF finden. Interne JSON-Endpunkte
   (portal_response) sind stabiler als HTML; Selektoren über Rolle und Text, nie generierte Klassen.
   Das Fenster meldet sich in der Sprache des Landes aus der Kennung, wie später der Abruf.
4. recipe_save mit recipe.ts und README.md. Vorbilder: recipe_read tesla-de (Browser, JSON), github (Browser mit
   Login), cloudflare (API). Der Vertrag steht unten.
5. recipe_test, bis status ok ist und samples eine Datei zeigen; dabei Datum (JJJJ-MM-TT), Betrag in Cent und
   stabile IDs prüfen. API-Rezept: Der Mensch legt in Abgeholt ein Konto mit dem Rezept an und trägt das Token ein,
   dann recipe_test mit account.
6. portal_close, wenn du fertig bist.

Regeln:
- Keine persönlichen Daten ins Rezept oder die README: keine Namen, Kundennummern, Rechnungsnummern, Adressen,
  Mitschnitte. Was du in Seite und Netzwerk siehst, ist privat.
- Nur lesen: nichts bestellen, kündigen, bestätigen oder Einstellungen ändern; im Fenster nur navigieren.
- Jeder Schritt mit Namen in der Sprache des Rezepts: await ctx.step("Open invoice list", () => …), in einem
  Rezept mit Länderkürzel in der Sprache des Landes (-de: deutsch); ebenso Fehlermeldungen; Bezeichner englisch.
- Imports nur: import { defineBrowserRecipe } from "../../src/recipe/contract.ts" (bzw. defineApiRecipe) und
  import type … from "playwright". Alles andere gibt die App über ctx. Der Pfad gilt für eigene Rezepte im
  Datenordner (recipe_read liefert auch eingebaute so); im Repo liegt ein Rezept eine Ebene tiefer unter
  recipes/<land>/<name>/ bzw. recipes/global/<name>/, das Einreichen passt den Pfad an.
- Format wie im Repo (Biome: 2 Leerzeichen, doppelte Anführungszeichen, Semikolons, höchstens 100 Zeichen je Zeile),
  sonst scheitert der Pull Request am Lint. Mit einer Shell vor recipe_save, dann korrigieren, was es meldet:
  npx @biomejs/biome@2 check --write --error-on-warnings --indent-style=space --line-width=100 recipe.ts
- Selektoren möglichst ohne Sprache: Rollen ohne Namen, Links und ihr href, data-Attribute, die JSON-Aufrufe hinter
  der Seite. Text nur in der Sprache des Landesordners. Der Browser meldet sich in der Sprache des Landes aus der
  Kennung (-de: Deutsch mit Berliner Zeit, ohne Land: Englisch en-US mit der Zeitzone des Rechners).
- hosts: die Domains, die das Rezept aufruft (Angabe fürs Review).
- Braucht das Rezept die deutsche Seite des Portals (deutsche Texte in Selektoren, deutsche Datums- oder Betragsformate,
  eine deutsche Adresse wie /de/ oder hl=de), endet die Kennung auf -de, der Name trägt „(DE)“ (außer das Land steht
  schon darin, etwa „Amazon.de“) und die README ist deutsch, sonst englisch.
  README: was das Rezept holt, wo die Rechnungen im Portal liegen, Anmeldung, am Ende „Last checked: YYYY-MM-DD“
  bzw. „Zuletzt geprüft: JJJJ-MM-TT“.
- Eingebautes Rezept reparieren: gleiche Kennung speichern (überdeckt das eingebaute), Version erhöhen.`;

export const DEVELOP_TOOLS: McpTool[] = [
  defineTool({
    name: "recipe_guide",
    title: "Anleitung: Rezept entwickeln",
    description:
      "Zuerst lesen, bevor du ein Rezept baust oder reparierst: Ablauf, Regeln und der Vertrag (contract.ts), " +
      "den ein Rezept erfüllt. Dazu die vorhandenen Rezepte.",
    scope: "develop",
    input: {},
    run: async (_args, { service }) => ({
      guide: GUIDE,
      recipes: service
        .listRecipes()
        .map((r) => ({ id: r.id, name: r.name, kind: r.kind, origin: r.origin })),
      contractTs: await service.contractSource(),
    }),
  }),
  defineTool({
    name: "recipe_read",
    title: "Rezept lesen",
    description:
      "Quelltext (recipe.ts) und README eines Rezepts: eines eigenen oder eines eingebauten, als Vorbild oder zum Reparieren.",
    scope: "develop",
    input: { id: z.string().describe("Kennung des Rezepts, etwa tesla-de") },
    run: ({ id }, { service }) => service.getRecipeSource(id),
  }),
  defineTool({
    name: "recipe_save",
    title: "Rezept speichern",
    description:
      "Speichert ein eigenes Rezept (recipe.ts, optional README.md) im Datenordner und lädt es sofort; gleiche Kennung " +
      "wie ein eingebautes überdeckt dieses. Antwortet mit dem Ladefehler, falls es nicht lädt. Danach recipe_test.",
    scope: "develop",
    writes: true,
    input: {
      id: z.string().describe("Kennung, gleich der id im Rezept"),
      source: z.string().min(1).describe("Inhalt von recipe.ts"),
      readme: z.string().optional().describe("Inhalt von README.md"),
    },
    run: ({ id, source, readme }, { service }) => service.saveOwnRecipe({ id, source, readme }),
  }),
  defineTool({
    name: "recipe_test",
    title: "Rezept testen",
    description:
      "Testlauf: listet die Rechnungen und lädt bis zu zwei zur Probe, ohne etwas zu speichern. Browser-Rezepte nutzen " +
      "die Sitzung aus portal_open; API-Rezepte brauchen account (ein Konto mit diesem Rezept, Token dort eingetragen).",
    scope: "develop",
    writes: true,
    input: {
      id: z.string().describe("Kennung des Rezepts"),
      since: z.string().date().optional().describe("Rechnungen ab (JJJJ-MM-TT); Standard ein Jahr"),
      account: z.string().optional().describe("Name oder ID eines Kontos mit diesem Rezept"),
    },
    run: async ({ id, since, account }, { service }) =>
      service.testRecipe(id, {
        since,
        accountId: account ? (await findAccount(service, account)).id : null,
      }),
  }),
  defineTool({
    name: "portal_open",
    title: "Portal im Fenster öffnen",
    description:
      "Öffnet die Adresse in einem sichtbaren Fenster auf dem Rechner des Nutzers, mit eigener Sitzung je Rezept (oder " +
      "geht im offenen Fenster dorthin). Anmelden, Captchas und Bestätigungen macht der Mensch selbst; frag ihn und warte.",
    scope: "develop",
    writes: true,
    input: {
      id: z.string().describe("Kennung des Rezepts, für das du entwickelst"),
      url: z.string().url().describe("https-Adresse, etwa die Login-Seite oder die Rechnungsliste"),
    },
    run: ({ id, url }, { service }) => service.openPortal(id, url),
  }),
  defineTool({
    name: "portal_page",
    title: "Seite im Fenster lesen",
    description:
      "Adresse, Titel und Inhalt der Seite im Fenster als Barrierefreiheitsbaum (Überschriften, Texte, Links, Knöpfe, " +
      "Felder mit Rollen und Namen): daraus Selektoren über Rolle und Text ableiten.",
    scope: "develop",
    input: { id: z.string().describe("Kennung des Rezepts") },
    run: ({ id }, { service }) => service.readPortalPage(id),
  }),
  defineTool({
    name: "portal_network",
    title: "Netzwerk des Fensters",
    description:
      "Die letzten Anfragen des Fensters mit Methode, Adresse, Status und Inhaltstyp; Vorgabe nur Daten (fetch, xhr) und " +
      "Seiten. Hier finden sich interne JSON-Endpunkte der Rechnungsliste.",
    scope: "develop",
    input: {
      id: z.string().describe("Kennung des Rezepts"),
      filter: z.string().optional().describe("Nur Adressen, die das enthalten, etwa invoice"),
      all: z.boolean().optional().describe("Auch Bilder, Skripte und Styles"),
    },
    run: async ({ id, filter, all }, { service }) => service.readPortalNetwork(id, { filter, all }),
  }),
  defineTool({
    name: "portal_response",
    title: "Antwort lesen",
    description:
      "Inhalt einer Antwort aus portal_network (JSON, HTML, Text), gekürzt. Privat: nichts davon ins Rezept.",
    scope: "develop",
    input: {
      id: z.string().describe("Kennung des Rezepts"),
      url: z.string().describe("Adresse aus portal_network oder ein eindeutiger Teil davon"),
    },
    run: ({ id, url }, { service }) => service.readPortalResponse(id, url),
  }),
  defineTool({
    name: "portal_close",
    title: "Fenster schließen",
    description: "Sichert die Sitzung für weitere Testläufe und schließt das Fenster.",
    scope: "develop",
    writes: true,
    input: { id: z.string().describe("Kennung des Rezepts") },
    run: ({ id }, { service }) => service.closePortal(id),
  }),
];
