# BRUdirekt

PDF-Dokumente und Verbrauchsinformationen aus dem BRUdirekt-Portal.

Holt die unter **Dokumente** verfügbaren PDFs der aktiven Nutzeinheit: allgemeine Dokumente (einschließlich Abrechnungen, wenn vorhanden) und unterjährige Verbrauchsinformationen. Die Anmeldung erfolgt manuell im Abgeholt-Fenster; Zugangsdaten sind nicht Bestandteil des Rezepts. Die Dokumente werden aus dem geladenen Dokumentenmodell der offiziellen Portalansicht gelesen und ausschließlich über deren PDF-Download-Schnittstelle abgerufen.

- Allgemeine Dokumente erhalten das im Portal angezeigte Dokumentdatum. Abrechnungen werden als Rechnungen, Verbrauchsinformationen und sonstige Dokumente als eigene Dokumentarten erfasst.
- Das UVI-PDF kann einen laufenden, ganzjährigen Verbrauchszeitraum darstellen. Liegt der aktuell auf der Übersicht angezeigte Verbrauchsstand in diesem Zeitraum, wird dieses Datum als Dokumentdatum und Teil der stabilen Versions-ID verwendet. So kann bei einem neuen ausgewiesenen Verbrauchsstand eine neue PDF-Version erfasst werden. Ein abgeschlossener älterer Zeitraum erhält sein Enddatum. Ein Zeitraum, zu dem noch kein Verbrauchsstand angezeigt wird, erhält sein Anfangsdatum. Änderungen am PDF ohne neuen angezeigten Verbrauchsstand werden nicht als neue Version erkannt.
- Es werden nur die tatsächlich bereitgestellten PDFs archiviert. Es werden keine rückwirkenden monatlichen Einzeldokumente erzeugt. Die Liste zeigt keine Beträge; deshalb wird kein Betrag ergänzt.
- Für die Weitergabe an ein Archiv muss die Dokumentart **Verbrauchsinformation** zugelassen sein; bei Bedarf auch **Sonstiges Dokument**.
- Im Test wurden Auflistung und PDF-Download einer Verbrauchsinformation bestätigt. Andere Dokumentarten und andere Nutzeinheiten waren im Test nicht verfügbar und sind noch nicht praktisch geprüft.

Zuletzt geprüft: 2026-12-28
