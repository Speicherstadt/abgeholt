# Rezepte

Ein Ordner pro Portal, keine zentrale Liste. Abgeholt lädt beim Start jeden Ordner mit `recipe.ts`.

```
recipes/<id>/
  recipe.ts    Rezept nach dem Vertrag in src/recipe/contract.ts (Default-Export)
  README.md    Voraussetzungen (2FA …), zuletzt geprüft
```

Neue Rezepte und Reparaturen: Skill `recipe-author` (`.agents/skills/recipe-author/SKILL.md`).
