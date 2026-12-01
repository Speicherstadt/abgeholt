# Bitwarden

API-Rezept: holt die Rechnungen des Abos aus dem **Rechnungsverlauf** (Einstellungen › Abonnement) als PDF, über die
Bitwarden-API mit deinem **persönlichen API-Schlüssel**.

**API-Schlüssel:** im Web-Tresor unter **Einstellungen › Sicherheit › Schlüssel › API-Schlüssel anzeigen**
(Master-Passwort zur Bestätigung). `client_id` (beginnt mit `user.`) und `client_secret` beim Konto in Abgeholt
eintragen. Der Schlüssel meldet nur an der API an: Das **Master-Passwort braucht Abgeholt nicht**, und der Tresor
bleibt verschlüsselt; Rechnungen sind es nicht.

- **Warum nicht über den Browser:** Der Web-Tresor hält die Anmeldung nur im offenen Tab; jeder Abruf bräuchte das
  Master-Passwort.
- **Nur bitwarden.com** (US-Server); für bitwarden.eu und eigene Server ist es nicht eingerichtet.
- **Ungeprüft:** Liste und PDF-Links sind am echten Konto im Browser geprüft. Ob die API mit dem API-Schlüssel den
  Rechnungsverlauf herausgibt, zeigt erst der erste Abruf mit einem echten Schlüssel.

Zuletzt geprüft: 2026-12-01
