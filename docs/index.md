---
title: Rechnungen aus Online-Portalen abholen, selbst gehostet
description: >-
  Abgeholt holt deine Rechnungen aus Online-Portalen wie Amazon, eBay, Google oder Tesla und gibt sie an das
  Dokumentenarchiv Belegt, die Buchhaltung Haben oder andere Apps weiter. Open Source, auf deinem eigenen Rechner, ohne Abo.
hide:
  - navigation
  - toc
---

<!-- Die Seite zum Weitergeben: was Abgeholt kann, in Bildern. Details stehen auf den verlinkten Seiten; die Bilder
     entstehen mit bun run screenshots (scripts/screenshots.ts), aus ausgedachten Daten. -->

<div class="showcase-hero" markdown>

<p class="showcase-kicker">Open Source · auf deinem Rechner · ohne Abo</p>

# Deine Rechnungen? <span class="showcase-akzent">Abgeholt.</span>

<p class="showcase-claim">Schluss mit dem Portal-Marathon am Monatsende. Abgeholt holt deine Rechnungen aus Online-Portalen,
von Amazon bis zum Mobilfunkanbieter, und reicht sie weiter, etwa ins Archiv Belegt oder in die Buchhaltung Haben. Deine Zugänge bleiben
dabei bei dir.</p>

[Demo ausprobieren](https://speicherstadt.org/abgeholt/demo/){ .md-button .md-button--primary } [Installieren](schnellstart.md){ .md-button } [Rundgang](#rundgang){ .md-button }

<p class="showcase-hinweis">Abgeholt ist jung: Prüf die ersten Abrufe eines neuen Rezepts von Hand.</p>

</div>

<div class="showcase-shot showcase-shot--hero" markdown>
![Rechnungen in Abgeholt: Amazon, Cloudflare, GitHub, eBay und smartmobil mit Datum, Betrag und Stand der Weitergabe an Haben](assets/screenshots/rechnungen-hell.png#only-light){ width="1280" height="800" }
![Rechnungen in Abgeholt: Amazon, Cloudflare, GitHub, eBay und smartmobil mit Datum, Betrag und Stand der Weitergabe an Haben](assets/screenshots/rechnungen-dunkel.png#only-dark){ width="1280" height="800" }
</div>

<ul class="showcase-portale" aria-label="Portale mit Rezept">
  <li>Amazon.de</li><li>eBay.de</li><li>AliExpress</li><li>Temu</li><li>CHECK24</li><li>Google</li>
  <li>Claude</li><li>GitHub</li><li>Cloudflare</li><li>Tesla</li><li>Bambu Lab</li><li>Bitwarden</li>
  <li>ddownload</li><li>smartmobil.de</li>
  <li class="showcase-portale--neu"><a href="rezepte-entwickeln.html#aus-der-app">+ dein Portal</a></li>
</ul>

<div class="showcase-feature" id="rundgang" markdown>
<div markdown>
<span class="showcase-kicker">Konten</span>

## Einmal anmelden, dann holt es allein

Du meldest dich im echten Fenster des Portals an, mit zweitem Faktor, Captcha oder Passkey. Abgeholt merkt sich die
Sitzung, nicht dein Passwort, und holt jeden Tag zur eingestellten Uhrzeit ab. Codes per E-Mail liest es aus deinem
Postfach; braucht ein Konto dich, meldet es sich am Desktop.

[Anmelden](anmelden.md)
</div>
<div class="showcase-shot" markdown>
![Konten in Abgeholt: Amazon, Cloudflare, GitHub, Handyvertrag und eBay mit Anmeldung, letztem Abruf und dem nächsten Schritt](assets/screenshots/konten-hell.png#only-light){ width="1280" height="800" loading="lazy" }
![Konten in Abgeholt: Amazon, Cloudflare, GitHub, Handyvertrag und eBay mit Anmeldung, letztem Abruf und dem nächsten Schritt](assets/screenshots/konten-dunkel.png#only-dark){ width="1280" height="800" loading="lazy" }
</div>
</div>

<div class="showcase-feature showcase-feature--flip" markdown>
<div markdown>
<span class="showcase-kicker">Rezepte</span>

## Für jedes Portal ein Rezept

Ein Rezept kennt den Weg zu den Rechnungen: über die API des Portals oder im Browser, Schritt für Schritt, ohne KI
zur Laufzeit. Jede Rechnung kommt genau einmal, auch beim hundertsten Abruf. Im Katalog suchst du dein Portal und
legst mit einem Klick ein Konto an.

[Rezepte](rezepte.md)
</div>
<div class="showcase-shot" markdown>
![Rezepte in Abgeholt als Katalog: Suche, Filter und eine Karte je Portal](assets/screenshots/rezepte-hell.png#only-light){ width="1280" height="800" loading="lazy" }
![Rezepte in Abgeholt als Katalog: Suche, Filter und eine Karte je Portal](assets/screenshots/rezepte-dunkel.png#only-dark){ width="1280" height="800" loading="lazy" }
</div>
</div>

<div class="showcase-feature" markdown>
<div markdown>
<span class="showcase-kicker">Dein Portal fehlt?</span>

## Dein Agent baut das Rezept mit dir

Aus der App heraus, ohne Entwicklungsumgebung: Dein Agent öffnet das Portal in einem Fenster, du meldest dich an, er
sucht den Weg zu den Rechnungen, schreibt das Rezept und testet es, bis das erste PDF ankommt. Danach läuft es ohne
ihn, jeden Monat gleich.

[Rezepte entwickeln](rezepte-entwickeln.md#aus-der-app)
</div>
<div class="showcase-shot" markdown>
![Dialog „Rezept mit deinem Agenten erstellen“: Agent verbinden, Portal eintragen, Auftrag kopieren, selbst im Fenster anmelden](assets/screenshots/rezept-erstellen-hell.png#only-light){ width="1280" height="800" loading="lazy" }
![Dialog „Rezept mit deinem Agenten erstellen“: Agent verbinden, Portal eintragen, Auftrag kopieren, selbst im Fenster anmelden](assets/screenshots/rezept-erstellen-dunkel.png#only-dark){ width="1280" height="800" loading="lazy" }
</div>
</div>

<div class="showcase-feature showcase-feature--flip" markdown>
<div markdown>
<span class="showcase-kicker">Weitergabe</span>

## Direkt ins Archiv und in die Buchhaltung

Jede neue Rechnung geht als Datei an deine Ziele: revisionssicher ins Dokumentenarchiv [Belegt](https://belegt.store/)
und als Beleg in die Buchhaltung [Haben](https://haben.app/), beides mit fertiger Vorlage, oder an jeden anderen
Dienst, der Dateien annimmt. Scheitert eine Zustellung, versucht Abgeholt es später noch einmal.

[Weitergabe an Belegt und Haben](weitergabe.md)
</div>
<div class="showcase-shot" markdown>
![Weitergabe in Abgeholt: Ziel Haben und die Zustellungen mit Stand und letzter Antwort](assets/screenshots/weitergabe-hell.png#only-light){ width="1280" height="800" loading="lazy" }
![Weitergabe in Abgeholt: Ziel Haben und die Zustellungen mit Stand und letzter Antwort](assets/screenshots/weitergabe-dunkel.png#only-dark){ width="1280" height="800" loading="lazy" }
</div>
</div>

<div class="showcase-feature" markdown>
<div markdown>
<span class="showcase-kicker">KI-Assistenten</span>

## „Hol alle neuen Rechnungen“

Claude Code, Claude Desktop und andere Assistenten fragen Abgeholt per MCP: Was hat Google dieses Jahr abgebucht,
warum ist der Abruf bei Amazon gescheitert? Jedes Token hat nur die Rechte, die du ihm gibst.

[KI-Assistenten](ki-assistenten.md)
</div>
<div class="showcase-shot" markdown>
![Dialog „Token anlegen“ mit den Rechten Lesen, Abrufen und Rezepte entwickeln](assets/screenshots/ki-hell.png#only-light){ width="1280" height="800" loading="lazy" }
![Dialog „Token anlegen“ mit den Rechten Lesen, Abrufen und Rezepte entwickeln](assets/screenshots/ki-dunkel.png#only-dark){ width="1280" height="800" loading="lazy" }
</div>
</div>

<div class="showcase-center" markdown>

## Und warum Abgeholt?

<p class="showcase-claim">Deine Rechnungen gehören dir. Deine Passwörter auch.</p>

</div>

<div class="showcase-cards" markdown>
<div markdown>
**🏠 Deine Zugänge bleiben bei dir**

Sitzungen, Tokens und, wenn du willst, Passwörter liegen verschlüsselt in deinem Datenordner. Kein fremder Dienst
meldet sich in deinem Namen an.
</div>
<div markdown>
**💶 Kein Abo**

Open Source unter AGPL-3.0. Abholdienste wie GetMyInvoices kosten jeden Monat; Abgeholt läuft auf deinem Rechner.
</div>
<div markdown>
**🎯 Jede Rechnung genau einmal**

Schon Abgeholtes lädt es nie doppelt, auch nicht beim hundertsten Abruf.
</div>
<div markdown>
**⚙️ Ohne KI zur Laufzeit**

Ein Rezept spielt einen festen Weg ab. Bricht er, sagt der Abruf, in welchem Schritt.
</div>
<div markdown>
**🪟 Eine Datei, eigenes Fenster**

Für Linux, Windows und macOS: einmal installieren, startet beim Anmelden, öffnet sich wie eine App.
</div>
<div markdown>
**🧩 Offen nach allen Seiten**

[REST-API](api.md) mit OpenAPI, [Datei-Webhooks](weitergabe.md) mit Vorlagen für Belegt und Haben und [MCP](ki-assistenten.md) für Assistenten.
</div>
</div>

<div class="showcase-center" markdown>

## Was du brauchst

</div>

<div class="showcase-cards" markdown>
<div markdown>
**💻 Deinen Rechner**

Linux, Windows oder macOS. Die Datei aus dem Release laden und einmal `install` aufrufen.
[Schnellstart](schnellstart.md)
</div>
<div markdown>
**🌐 Einen Chromium-Browser**

Chrome, Edge, Brave oder Chromium für die Portale im Browser. API-Rezepte brauchen keinen.
</div>
<div markdown>
**🗄️ Ein Ziel, wenn du willst**

[Belegt](https://belegt.store/) als Archiv, [Haben](https://haben.app/) für die Buchhaltung oder ein eigener Dienst.
Ohne Ziel bleiben die Rechnungen in Abgeholt.
</div>
</div>

<div class="showcase-center" markdown>

[Demo ausprobieren](https://speicherstadt.org/abgeholt/demo/){ .md-button .md-button--primary } [Auf GitHub](https://github.com/Speicherstadt/abgeholt){ .md-button }

</div>
