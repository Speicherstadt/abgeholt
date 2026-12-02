/** Hilfen für den Rezept-Katalog: Kurzbeschreibung aus der README, Suche, Farbe der Kachel. */

/** Erster Absatz der README ohne Überschrift und Markdown, für die Karte */
export function kurzbeschreibung(readme: string | null | undefined): string {
  const absatz = (readme ?? "")
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .find((b) => b && !b.startsWith("#") && !b.startsWith("- "));
  return (absatz ?? "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*`<>]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const normal = (t: string) => t.toLocaleLowerCase("de").normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Passt das Rezept zur Suche? Jedes Wort muss in Name, Kennung oder README vorkommen */
export function passt(
  recipe: { id: string; name: string; readme?: string | null },
  suche: string,
): boolean {
  const heuhaufen = normal(`${recipe.name} ${recipe.id} ${recipe.readme ?? ""}`);
  return normal(suche)
    .split(/\s+/)
    .filter(Boolean)
    .every((wort) => heuhaufen.includes(wort));
}

/** Gleichbleibender Farbton je Rezept für die Kachel mit dem Anfangsbuchstaben */
export function farbton(id: string): number {
  let h = 0;
  for (const z of id) h = (h * 31 + z.charCodeAt(0)) % 360;
  return h;
}
