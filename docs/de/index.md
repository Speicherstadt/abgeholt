---
title: Rechnungen automatisch aus Portalen herunterladen
description: >-
  Abgeholt lädt deine Rechnungen von Amazon, eBay, Google und anderen Portalen und gibt sie an Archiv oder
  Buchhaltung weiter. Open Source, lokal, ohne Abo.
hide:
  - navigation
  - toc
---

<!-- Die deutsche Fassung von ../index.md: gleiche Anker, im selben Pull Request ändern. Die Bilder unter
     ../assets/screenshots/de/ macht bun run screenshots (scripts/screenshots.ts) aus der deutschen Oberfläche. -->

<div class="showcase-hero" markdown>

<p class="showcase-kicker">Open Source · auf deinem Rechner · ohne Abo</p>

# Deine Rechnungen? <span class="showcase-akzent">Abgeholt.</span> { #your-invoices-abgeholt }

<p class="showcase-claim">Schluss mit dem Portal-Marathon am Monatsende. Abgeholt holt deine Rechnungen aus Online-Portalen,
von Amazon bis zum Mobilfunkanbieter, und gibt sie weiter. Deine Zugangsdaten bleiben bei dir.</p>

[Demo ausprobieren](https://speicherstadt.org/abgeholt/demo/){ .md-button .md-button--primary } [Dokumentation](ueberblick.md){ .md-button } [Installieren](../schnellstart.md){ .md-button }

<p class="showcase-hinweis">Abgeholt ist in der Beta: Prüf die ersten Abrufe eines neuen Rezepts von Hand. Die verlinkten Anleitungen gibt
es zurzeit nur auf Englisch.</p>

</div>

<div class="showcase-shot showcase-shot--hero" markdown>
![Rechnungen in Abgeholt: Amazon, Cloudflare, GitHub, eBay und smartmobil nach Monaten, mit Datum, Betrag und Stand der Weitergabe](../assets/screenshots/de/rechnungen-hell.png#only-light){ width="1280" height="800" }
![Rechnungen in Abgeholt: Amazon, Cloudflare, GitHub, eBay und smartmobil nach Monaten, mit Datum, Betrag und Stand der Weitergabe](../assets/screenshots/de/rechnungen-dunkel.png#only-dark){ width="1280" height="800" }
</div>

<ul class="showcase-portale" aria-label="Portale mit Rezept">
  <li>Airbnb</li><li>AliExpress</li><li>Amazon.de</li><li>Amazon Seller Central – Verkaufsgebühren</li><li>Backblaze</li><li>Bambu Lab</li><li>Bitwarden</li><li>Booking.com</li>
  <li>BRUdirekt</li><li>ChatGPT</li><li>CHECK24</li><li>Claude</li><li>Cloudflare</li><li>ddownload</li><li>dm</li><li>eBay.de</li><li>freenet</li>
  <li>GitHub</li><li>Globus</li><li>Google</li><li>handyvertrag.de</li><li>NetCologne</li><li>o2</li><li>Peugeot</li><li>Proton</li><li>Setapp</li><li>sim.de</li><li>Skool</li>
  <li>smartmobil.de</li><li>Temu</li><li>Tesla</li><li>VWFS FleetOnline</li><li>Xentra</li>
  <li class="showcase-portale--neu"><a href="../rezepte-entwickeln.html#aus-der-app">+ dein Portal</a></li>
</ul>

<div class="showcase-feature" id="rundgang" markdown>
<div markdown>
<span class="showcase-kicker">Konten</span>

## Einmal anmelden, dann holt es allein { #einmal-anmelden-dann-holt-es-allein }

Du meldest dich im echten Fenster des Portals an, mit zweitem Faktor, Captcha oder Passkey. Abgeholt behält die
Sitzung, nicht dein Passwort, und holt jeden Tag zur eingestellten Zeit ab. Codes, die per E-Mail kommen, liest es
aus deinem Postfach; braucht ein Konto dich, meldet sich Abgeholt auf dem Desktop.

[Anmelden](../anmelden.md)
</div>
<div class="showcase-shot" markdown>
![Konten in Abgeholt: Amazon, Cloudflare, GitHub, Handyvertrag und eBay mit Anmeldung, Zielen, letztem Abruf und nächstem Schritt](../assets/screenshots/de/konten-hell.png#only-light){ width="1280" height="800" loading="lazy" }
![Konten in Abgeholt: Amazon, Cloudflare, GitHub, Handyvertrag und eBay mit Anmeldung, Zielen, letztem Abruf und nächstem Schritt](../assets/screenshots/de/konten-dunkel.png#only-dark){ width="1280" height="800" loading="lazy" }
</div>
</div>

<div class="showcase-feature showcase-feature--flip" markdown>
<div markdown>
<span class="showcase-kicker">Rezepte</span>

## Für jedes Portal ein Rezept { #fur-jedes-portal-ein-rezept }

Ein Rezept kennt den Weg zu den Rechnungen: über die Schnittstelle des Portals oder im Browser, Schritt für Schritt,
ohne KI beim Abruf. Jede Rechnung kommt genau einmal an, auch beim hundertsten Abruf. Such dein Portal im Katalog
und leg mit einem Klick ein Konto an.

[Rezepte](../rezepte.md)
</div>
<div class="showcase-shot" markdown>
![Rezepte in Abgeholt als Katalog: Suche, Filter und eine Karte je Portal](../assets/screenshots/de/rezepte-hell.png#only-light){ width="1280" height="800" loading="lazy" }
![Rezepte in Abgeholt als Katalog: Suche, Filter und eine Karte je Portal](../assets/screenshots/de/rezepte-dunkel.png#only-dark){ width="1280" height="800" loading="lazy" }
</div>
</div>

<div class="showcase-feature" markdown>
<div markdown>
<span class="showcase-kicker">Dein Portal fehlt?</span>

## Dein Agent baut das Rezept mit dir { #dein-agent-baut-das-rezept-mit-dir }

Direkt aus der App, ohne Entwicklungsumgebung: Dein Agent öffnet das Portal in einem Fenster, du meldest dich an, er
findet den Weg zu den Rechnungen, schreibt das Rezept und testet es, bis das erste PDF ankommt. Danach läuft das
Rezept ohne den Agenten, jeden Monat gleich.

[Rezepte entwickeln](../rezepte-entwickeln.md#aus-der-app)
</div>
<div class="showcase-shot" markdown>
![Dialog „Rezept mit deinem Agenten erstellen“: Agent verbinden, Portal eintragen, Auftrag kopieren, selbst im Fenster anmelden](../assets/screenshots/de/rezept-erstellen-hell.png#only-light){ width="1280" height="800" loading="lazy" }
![Dialog „Rezept mit deinem Agenten erstellen“: Agent verbinden, Portal eintragen, Auftrag kopieren, selbst im Fenster anmelden](../assets/screenshots/de/rezept-erstellen-dunkel.png#only-dark){ width="1280" height="800" loading="lazy" }
</div>
</div>

<div class="showcase-feature showcase-feature--flip" markdown>
<div markdown>
<span class="showcase-kicker">Weitergabe</span>

## Direkt ins Archiv und in die Buchhaltung { #direkt-ins-archiv-und-in-die-buchhaltung }

Jede neue Rechnung geht an die Ziele, die du für ihr Konto gewählt hast: ins Archiv [Belegt](https://belegt.store/),
in die Buchhaltung [Haben](https://haben.app/), an Lexware Office, sevDesk oder DATEV, mit fertigen Vorlagen, oder an
eine beliebige E-Mail-Adresse oder einen Upload.

Ein neues Konto [fragt, bevor es etwas sendet](../weitergabe.md#erster-abruf). Fehlgeschlagene Zustellungen werden
wiederholt, außer wenn das nicht helfen kann.

[Weitergabe](../weitergabe.md)
</div>
<div class="showcase-shot" markdown>
![Weitergabe in Abgeholt: die Ziele Belegt und Haben mit ihren Konten und der Zustellung, die noch wartet](../assets/screenshots/de/weitergabe-hell.png#only-light){ width="1280" height="800" loading="lazy" }
![Weitergabe in Abgeholt: die Ziele Belegt und Haben mit ihren Konten und der Zustellung, die noch wartet](../assets/screenshots/de/weitergabe-dunkel.png#only-dark){ width="1280" height="800" loading="lazy" }
</div>
</div>

<div class="showcase-feature" markdown>
<div markdown>
<span class="showcase-kicker">KI-Assistenten</span>

## „Hol alle neuen Rechnungen“ { #hol-alle-neuen-rechnungen }

Claude Code, Claude Desktop und andere Assistenten fragen Abgeholt über MCP: Was hat Google dieses Jahr berechnet,
warum ist der Abruf bei Amazon gescheitert? Jedes Token hat nur die Rechte, die du ihm gibst.

[KI-Assistenten](../ki-assistenten.md)
</div>
<div class="showcase-shot" markdown>
![Dialog „Token anlegen“ mit den Rechten Lesen, Abrufen und Rezepte entwickeln](../assets/screenshots/de/ki-hell.png#only-light){ width="1280" height="800" loading="lazy" }
![Dialog „Token anlegen“ mit den Rechten Lesen, Abrufen und Rezepte entwickeln](../assets/screenshots/de/ki-dunkel.png#only-dark){ width="1280" height="800" loading="lazy" }
</div>
</div>

<div class="showcase-center" markdown>

## Und warum Abgeholt? { #und-warum-abgeholt }

<p class="showcase-claim">Deine Rechnungen gehören dir. Deine Passwörter auch.</p>

</div>

<div class="showcase-cards" markdown>
<div markdown>
**🏠 Deine Zugangsdaten bleiben bei dir**

Sitzungen, Tokens und, wenn du magst, Passwörter liegen verschlüsselt in deinem Datenordner. Kein fremder Dienst
meldet sich für dich an.
</div>
<div markdown>
**💶 Kein Abo**

Open Source unter AGPL-3.0. Abrufdienste wie GetMyInvoices kosten jeden Monat Geld; Abgeholt ist kostenlos und braucht
kein Konto bei uns.
</div>
<div markdown>
**🧩 Offen nach allen Seiten**

[REST-API](../api.md) mit OpenAPI, [Webhooks und E-Mail](../weitergabe.md) mit Vorlagen und [MCP](../ki-assistenten.md)
für Assistenten.
</div>
</div>

<div class="showcase-center" markdown>

## Was du brauchst { #was-du-brauchst }

</div>

<div class="showcase-cards" markdown>
<div markdown>
**💻 Deinen Rechner**

Linux, Windows oder macOS. Du startest eine Datei mit `install`; Abgeholt läuft dann ab der Anmeldung und öffnet sich
wie eine App. [Schnellstart](../schnellstart.md)
</div>
<div markdown>
**🌐 Einen Chromium-Browser**

Chrome, Edge, Brave oder Chromium für die Portale im Browser. API-Rezepte brauchen keinen.
</div>
<div markdown>
**🗄️ Ein Ziel, wenn du willst**

[Belegt](https://belegt.store/) als Archiv, [Haben](https://haben.app/) für die Buchhaltung oder dein eigener Dienst.
Ohne Ziel bleiben die Rechnungen in Abgeholt.
</div>
</div>

<div class="showcase-center" markdown>

[Demo ausprobieren](https://speicherstadt.org/abgeholt/demo/){ .md-button .md-button--primary } [Dokumentation](ueberblick.md){ .md-button } [Auf GitHub](https://github.com/Speicherstadt/abgeholt){ .md-button }

</div>
