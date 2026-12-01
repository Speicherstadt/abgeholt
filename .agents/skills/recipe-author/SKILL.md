---
name: recipe-author
description: "Rezept für ein Portal schreiben oder reparieren: recipes/<id>/recipe.ts (API- oder Browser-Rezept) nach dem Vertrag in src/recipe/contract.ts, in der App testen, Pull Request. Wenn ein neues Portal dazukommen soll oder ein Abruf mit Fehlerbericht (Rezept, Version, Schritt) gescheitert ist."
---

# Rezept schreiben oder reparieren

Ein Rezept holt die Rechnungen eines Portals, **deterministisch und ohne LLM zur Laufzeit**. Der Agent erforscht
den Weg einmal, das Rezept spielt ihn danach immer gleich ab. Vertrag: `src/recipe/contract.ts`.

## Regeln

- **API vor Browser.** Hat das Portal eine API mit Rechnungen, wird es ein API-Rezept (`defineApiRecipe`,
  Token in `secrets`). Sonst ein Browser-Rezept (`defineBrowserRecipe`).
- **Keine persönlichen Daten im Repo:** keine Kundennummern, Namen, Adressen, Rechnungsnummern, Screenshots
  oder HTML-Mitschnitte des echten Kontos – auch nicht in Kommentaren, Tests oder der README.
- **Der Agent tippt keine Passwörter** und löst keine 2FA. Ist das Profil nicht angemeldet: Nutzer bitten,
  sich im Abgeholt-Browser anzumelden (Skill `browser-profile`).
- **Selektoren über Rolle und Text** (`getByRole`, `getByLabel`, `getByText`) oder **interne JSON-Endpunkte**
  des Portals (im Netzwerk-Tab sichtbar, mit der Sitzung über `ctx.context.request` abrufbar). Keine
  generierten Klassen oder tiefen CSS-Pfade.
- **Jeder Schritt hat einen Namen:** `await ctx.step("Rechnungsliste öffnen", () => …)`. Bricht er, steht der
  Name im Fehlerbericht. Kleine Schritte, sprechende Namen, deutsch.
- **Stabile IDs:** `id` ist die Rechnungsnummer oder eine andere Kennung, die sich nie ändert; Abgeholt lädt
  jede ID je Rezept nur einmal und gibt sie als `externalId` `<rezept>:<id>` an Haben (höchstens 100 Zeichen).
- **Datum** als `JJJJ-MM-TT`, **Betrag** in ganzen Cent (`total`), Währung nur, wenn nicht EUR.
- `download` liefert PDF oder E-Rechnungs-XML; bietet das Portal XRechnung/ZUGFeRD an, die nehmen.
- Nur lesen: nichts bestellen, kündigen, bestätigen oder Einstellungen ändern.

## Neues Rezept

1. **Portal prüfen:** Gibt es eine API für Rechnungen (Doku, Entwickler-Einstellungen, Token)? → API-Rezept.
2. **Browser vorbereiten** (nur Browser-Rezept): Skill `browser-profile`, Nutzer meldet sich an.
3. **Weg erforschen** mit dem Playwright MCP (`abgeholt-browser`, `.mcp.json`): Startseite → Rechnungsliste →
   eine Rechnung herunterladen. Auf Rollen und Texte achten, im Netzwerk nach JSON-Endpunkten schauen
   (`browser_network_requests`); ein JSON-Endpunkt ist stabiler als HTML.
   Woran erkennt man „angemeldet“? Das wird `isLoggedIn`.
4. **Rezept schreiben:** `recipes/<id>/recipe.ts`, `id` gleich dem Ordnernamen (Kleinbuchstaben, Ziffern,
   `-`), `version: "1.0.0"`. Gerüst:

   ```ts
   import { defineBrowserRecipe } from "../../src/recipe/contract.ts";

   export default defineBrowserRecipe({
     id: "beispiel-de",
     name: "Beispiel.de",
     version: "1.0.0",
     async isLoggedIn({ page }) {
       await page.goto("https://www.beispiel.de/konto/rechnungen");
       return !page.url().includes("/login");
     },
     async listInvoices({ page, step }, { since }) {
       await step("Rechnungsliste öffnen", () => page.goto("https://www.beispiel.de/konto/rechnungen"));
       return step("Rechnungen lesen", async () => { /* → [{ id, date, total, title, data }] */ return []; });
     },
     async download(ctx, invoice) {
       return ctx.step("PDF herunterladen", () =>
         ctx.download(() => ctx.page.getByRole("link", { name: `Rechnung ${invoice.id}` }).click()),
       );
     },
   });
   ```

   PDF hinter einem Link ohne Download-Dialog: `ctx.context.request.get(url)` nutzt die Sitzung des Profils,
   `{ bytes: await response.body() }`.
5. **README.md** daneben: Voraussetzungen (Konto-Art, 2FA, wo die Rechnungen im Portal liegen), was das Rezept
   liest, „Zuletzt geprüft: JJJJ-MM-TT“. Keine persönlichen Daten.
6. **Testen in der App:** `bun run build && bun run start`, unter <http://localhost:4317> ein Konto mit dem
   Rezept anlegen (CDP-Endpunkt `http://127.0.0.1:9223` bzw. Token), „Abrufen“. Erwartet: Status
   „erfolgreich“, die Rechnungen erscheinen unter „Rechnungen“ und lassen sich anzeigen; ein zweiter Abruf
   lädt nichts neu („übersprungen“). Ohne UI: `curl -X POST localhost:4317/api/v1/accounts/<id>/runs`.
7. **Prüfen:** `bun run typecheck && bun run lint && bun run test`.
8. **Pull Request** „Rezept: <Name>“ mit dem, was getestet wurde (Anzahl Rechnungen, Zeitraum, ohne Nummern).

## Reparieren

Eingang ist der Fehlerbericht eines Abrufs (UI „Protokoll“ oder `GET /api/v1/runs/<id>`): Rezept, Version,
Schritt, Meldung.

1. Version im Bericht mit `recipes/<id>/recipe.ts` vergleichen; ist das Rezept schon neuer, erst damit
   abrufen.
2. Den Weg bis zum gescheiterten Schritt per MCP nachspielen und sehen, was sich geändert hat (Beschriftung,
   Ablauf, Endpunkt). `login_required` ist kein Rezeptfehler: Nutzer bitten, sich anzumelden – außer
   `isLoggedIn` erkennt eine Anmeldung nicht mehr.
3. Rezept korrigieren, **Version erhöhen** (Patch bei angepasstem Selektor, Minor bei neuem Weg), README
   „Zuletzt geprüft“ aktualisieren.
4. Testen wie oben (Schritt 6 und 7), Pull Request „Rezept <Name>: <was sich geändert hat>“ mit dem
   Fehlerbericht (ohne persönliche Daten).
