# Hinweise für Claude

Abgeholt holt Rechnungen aus Online-Portalen (Rezepte unter `recipes/`) und gibt sie per Datei-Webhook
weiter, etwa an Haben. Plan: `docs/plan.md`.

| Bereich | Wo |
| --- | --- |
| Rezept-Vertrag | `src/recipe/contract.ts`, Ausführung `src/recipe/execute.ts`, Laden `src/recipe/loader.ts` |
| Browser, Login | `src/recipe/browser.ts` (headless, Kontext je Konto), `login-window.ts`, `totp.ts` |
| Server | Hono + `@hono/zod-openapi` (`src/server/api.ts`), Abläufe `src/server/service.ts`, SQLite/Drizzle `src/server/db/` |
| Datei-Webhook | `src/server/webhook/` (Platzhalter, Zustellversuch), Wiederholung in `service.ts` |
| UI | Solid 2 in `src/ui/`, Komponenten in `src/ui/components/` (aus Speicherstadt/soll übernommen) |
| Skills | `.agents/skills/` (`browser-profile`, `recipe-author`) |

## Solid 2.0

Die UI ist Solid 2.0. Seine API unterscheidet sich stark von 1.x, und das meiste im Gedächtnis ist 1.x. Jede
Änderung an Solid-Code stützt sich auf `docs/solid-2.0/` (vor allem `CHEATSHEET.md` und `MIGRATION.md`), nicht
aufs Gedächtnis. Keine Komponentenbibliothek: eigene Komponenten auf nativen Elementen (`<dialog>`,
Popover-API), `cn()` und `variants()`, Icons aus `lucide` über `Icon`.

## Texte

Die Oberfläche gibt es auf Deutsch (Grundsprache) und Englisch, mit Paraglide JS: Texte stehen in
`messages/de.json` und `messages/en.json`, im Code als `m.schluessel()` aus `src/ui/paraglide/messages.js`
(erzeugt von `bun run generate` bzw. dem Vite-Plugin, nicht einchecken). Jeder neue Text in beide Dateien;
keine festen Texte in Komponenten. Datum und Beträge über `datum`, `zeit`, `euro` in `src/ui/api.ts`.

## Nie

- Persönliche Daten aus echten Portalen ins Repo (Rechnungsnummern, Namen, Mitschnitte, Screenshots).
- Zugangsdaten sehen, erfragen oder irgendwo hinschreiben: der Nutzer hinterlegt sie am Konto, die App
  setzt sie ein. Captchas lösen.
- Ein LLM zur Laufzeit eines Rezepts.
- Geheimnisse (Tokens, Webhook-Header) im Klartext speichern oder über die API ausgeben.
- Eine bestehende Migration ändern oder `drizzle/meta/` von Hand schreiben (`bun run db:generate`).

## Prüfen

`bun run check` (Typen, Biome, Vitest, Build) vor jedem Push.
