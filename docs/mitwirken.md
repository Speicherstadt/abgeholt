---
title: "Contributing: branches, checks and review"
description: >-
  Take on a task, open a pull request and get it merged: branches, titles, language rules, AI tools, automatic checks,
  issues and review.
---

# Contributing

**You don't have to code.** Reporting bugs, correcting the docs and testing new versions helps just as much. An
[issue](#issues-schreiben) is enough.

Before every push, run the same checks as the CI; the commands are in the skill
[`checks`](https://github.com/Speicherstadt/abgeholt/blob/main/.agents/skills/checks/SKILL.md). Whatever was skipped
belongs in the pull request description.

## What every pull request needs { #regeln }

- **One topic:** one pull request, one topic; it carries only its own commits.
- **Tests** for what changes. A bug fix starts with a failing test; if the cause is unclear, use the skill `fehler-eingrenzen`.
- **Independent expectations:** the expected value comes from a standard or a hand-calculated case, never computed like the code.
- **Docs:** update `docs/` in the same pull request, short and for humans. The README only when an area is added or removed.
- **Where else:** steps for agents belong in a skill, internals of a script in its comments.
- **Look:** changes come with before and after screenshots; take the “before” images before the first change.
- **Interface texts** in both languages (`messages/de.json`, `messages/en.json`).
- **No real data:** no invoice numbers, names or recordings from real accounts; screenshots only with sample data (`bun run screenshots`).
- **Recipes:** test on the real portal and state in the description what was checked (number, period, without numbers).

### Clean up as you go { #aufraeumen }

Whatever you notice in the files you touch, such as a flaky test, a too long function or dead code, gets improved in
the same pull request. List it under `## Aufgeräumt`.

The behavior doesn't change and the tests show it; a flaky test is fixed at its cause, not weakened. Don't go beyond
the files you touch.

??? note "Screenshots on GitHub"

    “Screenshots erneuern” runs after each successful release if something that shapes the look changed since the last
    images: `src/ui`, `messages`, `public`, the recipes, the targets or `scripts/screenshots.ts`. It commits changed
    images to main; in between, start it by hand under Actions.

## Language { #language }

| What | Language |
| --- | --- |
| README, CONTRIBUTING, docs | English |
| Titles, descriptions, commits, code comments | German (older ones may be English) |
| Identifiers | English |
| Test names | German, like comments |
| AGENTS.md, DESIGN.md, skills, SECURITY.md, code of conduct, issue forms | German for now |
| Issues | German; English is fine if you don't speak it |

The website also has the start page and the overview in German (`docs/de/`, informal “du” like the app): change them in
the same pull request as the English page. Headings carry the English page's anchors; the pictures in
`docs/assets/screenshots/de/` come from `bun run screenshots`.

**Identifiers** are functions, variables, parameters, types, components, file names, message keys and public names:
MCP tools and parameters, API paths and fields, environment variables, stored keys, tables and columns.

Rename a German internal name in a line you change anyway. Public names change only in a pull request of their own,
with docs and `## Für das Release`.

### Recipes { #language-recipes }

| Folder | For | README | Run texts |
| --- | --- | --- | --- |
| `recipes/<country>/<name>/` | Needs a country's portal page | The country's language, German under `de/` | The country's language |
| `recipes/global/<name>/` | Works for every country | English | English |

- **Needs a country page** means text in selectors, dates or amounts, or a page address for that country.
- **ID** ends in `-<country>` and comes from the folder: `recipes/de/amazon/` is `amazon-de`, `recipes/uk/amazon/` would be `amazon-uk`.
- **Name** is the portal's name without the country; the catalog shows the country as a badge.
- **Run texts** are what the user sees from the recipe: step names in `ctx.step` and error messages.
- **Abgeholt's own lines** (login check, invoices found, errors) exist only in German and English.
- **German** for a recipe whose browser speaks German (`-de`, `-at`, `-ch`), else English, also for another country's language (`src/recipe/run-texts.ts`).

## Taking something on { #etwas-uebernehmen }

If you want to help build, pick a task on the [board](https://github.com/orgs/Speicherstadt/projects/8):

1. **Pick** a card from “Geplant”, ideally near the top: the order is the priority. Label `einstieg` is good to start.
2. **Take it on:** comment `/übernehmen` in the issue, preferably with a short plan below.
3. **Build** ([branches and titles](#branches)), with `Umgesetzt #…` in the description.
4. **Self-check** before “Ready for review” ([Accepting contributions](#beitraege-annehmen)).

- **No issue yet:** a proposal gets an issue first. A new recipe for a portal works without one: skill `recipe-author`.
- **The “Übernehmen” workflow** assigns the issue, moves the card to “In Arbeit” and confirms. You need no write access.
- **It declines** with a reason if the issue is taken, has no card yet or is done.
- **Follow-up:** after 14 days without a pull request (`Refs` or `Umgesetzt`) or comment from you, the workflow asks.
- **Release:** after seven more days it removes the assignment and the card returns to “Geplant”. To stop, comment `/freigeben`.

## Branches, titles and commits { #branches }

- **Branch:** with write access in the repository, otherwise in your fork. Nobody pushes to `main`, except to repair it ([Who merges what](#wer-mergt-was)).
- **Before every push,** check that the branch's pull request is still open. If merged, start fresh from `origin/main`.
- **Draft:** a pull request stays a draft while you work. Collect commits and push them together; the organization shares the runners.
- **Commits:** preferably in the style of [Conventional Commits](https://www.conventionalcommits.org/en/) (not checked).

### Title

`Bereich: was sich ändert (#Issue)`, for example “Export: PDF mit Lesezeichen (#104)”.

- **Area:** one to three words, capitalized, no period at the end.
- **Number** only if there is an issue; every one from `Umgesetzt #…` belongs in it.
- **Squash:** pull requests are merged by squash, and the title becomes the commit on `main`.

### Description

On squash it becomes the commit message (repository setting “Default to pull request title and description”). So it
matches the current state until the merge and describes the result, not the path.

- **Keep it current:** if a push changes what the pull request does or how it was checked, change the description.
- **`## Aufgeräumt`:** boy-scout rule.
- **`## Neue Abhängigkeiten`:** per package what for, why own code isn't enough, license and how many packages it brings.
- **`## Für das Release`:** what someone needs to know or do when updating.
- **Issues:** `Umgesetzt #…` if it finishes the issue, otherwise `Refs #…`; several as `Umgesetzt #12, #13`.
- **Never `Closes` or `Fixes`:** GitHub would close the issue at merge, but users only get it with the release.

### From issue to release { #vom-issue-zum-release }

Merged with `Umgesetzt`, an issue is fully built; it closes with the release that contains it. The board only moves
the card forward:

| Event | Card |
| --- | --- |
| Issue assigned, or pull request with `Refs`/`Umgesetzt` opened | “In Arbeit” |
| Merged with `Umgesetzt` | “Im nächsten Release” |
| Issue closed with the release | “Erledigt” |

The skill `board-pflegen` handles what the automation misses.

A release is made with **Actions › Bump version › Run workflow** on `main`. It bumps the version in `package.json`
(patch, minor, major or release candidate), commits, tags `vX.Y.Z` and starts `release.yml`.

That builds Abgeholt as a single file for Linux, Windows and macOS, plus an AppImage for Linux, and creates the GitHub
release with checksums.

## With AI tools { #ki-werkzeuge }

Working with AI agents is explicitly fine, with any tool. For transparency, it is marked: in the commit with `Co-Authored-By: <tool or model> <address>`, in the description with a line like “🤖 Generated with <tool>”. Whoever submits the pull request remains responsible for its content.

The rules for agents are in [`AGENTS.md`](https://github.com/Speicherstadt/abgeholt/blob/main/AGENTS.md), the steps for recurring tasks in the skills under `.agents/skills/`. Most of them come from the [Werkbank](https://github.com/Speicherstadt/werkbank) and are the same in all projects; changes to them belong there.

## Automatic rule checks { #automatische-pruefungen }

The “PR-Regeln” workflow from the Werkbank checks every pull request, drafts included, and writes the result as one comment that changes with every push. It is configured in `.github/werkbank.json`.

| Rule | Effect |
| --- | --- |
| Title `Bereich: was sich ändert`, `(#Issue)` for every issue from `Umgesetzt` | Error |
| Issues with `Umgesetzt #…` or `Refs #…`, not `Closes` or `Fixes` | Error |
| New dependency in a `package.json` | Notice, error without a reason under `## Neue Abhängigkeiten` |
| Skill descriptions ≤320 characters, main part ≤1,500 words, `references/` files mentioned; `AGENTS.md` names every skill | Error |
| Code without a change in `docs/`, `fix` commit without a test | Notice |
| Function over the limit new or grown, old large file grows considerably, docs page too long | Notice |
| Sensitive paths (`heikel`): merge only after an “OK” from the maintainer | Notice |
| Pull request from outside: bring a self-check and an independent review | Notice |
| CI: types, Biome, module boundaries, recipe size (800 lines), Solid 1.x, knip, tests, build, shared checks | Error |

Before pushing, `bun <werkbank>/werkzeug/pr-regeln/pruefen.ts --titel "…" --beschreibung <datei>` reports the same in under a second (skill `beitrag`).

### When a check fails { #wenn-eine-pruefung-anschlaegt }

CI treats Biome warnings as errors; the shared checks cover file size, import cycles and translated texts.

Title, issue references and dependencies say in the message itself what to do. A new function, or one that has grown over the limit, is split before the merge; a reason in the description isn't enough there. For the other notices (code without docs, fix without test, large file, long page): fix it, or the reason goes in the description.

## Writing issues { #issues-schreiben }

An issue covers one topic and fits on one or two screens. Questions belong in Discussions, confirmed bugs and
concrete requests in issues. Agents only create issues when told to (skill `issue-schreiben`).

Larger plans and issues from agents use these sections:

- **Anlass:** occasion.
- **Stand:** current state, checked on the current `main`, with links.
- **Vorschlag:** proposal, with limits.
- **Akzeptanzkriterien:** three to six checkable items as `- [ ]`.
- **Bezug:** related issues, sources.

Labels: the type (`fehler`, `wunsch`, `frage`, `technik`, `doku`) and `einstieg` for small, well-defined things. Plus `rezept` for new or broken recipes.

## Accepting contributions { #beitraege-annehmen }

Before a pull request goes into [review](#review), no matter who wrote it, someone who didn't write it answers four questions, each with evidence (place in the diff, sentence from the source, rule):

1. **Do we want this?** It fits and has an issue (else the maintainer decides first). The benefit outweighs the lasting burden.
2. **Correct and sourced?** Every detail decided by a source (standard, format, reference) is commented with it.
3. **The simplest solution?** Every part of the diff serves an acceptance criterion or is cleanup.
4. **By our rules?** This page and the project's conventions.

- **Burden** means every setting, dependency and special case.
- **Checking sources:** read them yourself and recalculate a typical and an edge case against the tests.
- **No extras:** no abstraction with one user, no setting just in case. A replaced path goes, unless a named reason speaks against it.
- **Finding:** question 3 only counts with a concretely named better way.

**Self-check:** before “Ready for review”, contributors answer the four questions (skill `beitrag-pruefen`), in a
fresh agent or through someone else, and post the result as a comment.

Then they also bring the independent review. Without write access, we only check once both are there. The skill
`prs-abarbeiten` works through all open pull requests.

## Review { #review }

Every pull request with code gets an independent **TDD review** (skill `tdd-review`) before the merge, every one with Markdown a **docs check** (skill `doku-pruefen`); with both, both run side by side.

1. **Independent:** Whoever wrote the code doesn't review it. An agent that helped write it starts a new one without this history.
2. **Only with a red test:** Only a test that fails on the pull request's state is a finding. Style and names are not.
3. **Red → Green:** Test and fix as separate commits on the pull request's branch. Don't weaken tests, don't rewrite contributors' commits.
4. **Green:** Targeted locally, the full suite in the CI. Restart a job only for a recognized infrastructure error, at most once.

### Rounds { #runden }

One; a second only if the first brought code fixes. At most four, and more only after a serious finding.

### Docs check { #doku-pruefung }

There is no red test for Markdown: a finding needs a quote and the evidence against it (code, source, another place). The check is whether it is correct, short, and states every rule in only one place.

### Who merges what { #wer-mergt-was }

| Change | Merged |
| --- | --- |
| Everything after review with green CI | by squash, by the maintainer or, with their consent, by a collaborator |
| Sensitive (`heikel` in `.github/werkbank.json`) | only after an “OK” from the maintainer on a short summary with source |
| Without an issue (except a fix for a vulnerability), fundamental decision, rejecting | the maintainer decides first |
| Release | only after an explicit “OK” from the maintainer (skill `release`) |
| Repair of a red `main` | directly on `main`, by the maintainer or on their instruction: only what makes the check green again, no test weakened |
| Red CI caused by the pull request, code without TDD review, Markdown without docs check | not |
