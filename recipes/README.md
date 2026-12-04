# Recipes

One folder per portal, no central list. On startup Abgeholt loads every folder with a `recipe.ts`.

```
recipes/<id>/
  recipe.ts    recipe following the contract in src/recipe/contract.ts (default export)
  README.md    requirements (2FA …), last checked
```

New recipes and repairs: skill `recipe-author` (`.agents/skills/recipe-author/SKILL.md`).
