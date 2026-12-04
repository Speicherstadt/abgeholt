/** Hilfen für den Rezept-Katalog: Kurzbeschreibung aus der README, Suche, Farbe der Kachel. */

/** Erster Absatz der README ohne Überschrift und Markdown, für die Karte */
export function shortDescription(readme: string | null | undefined): string {
  const paragraph = (readme ?? "")
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .find((b) => b && !b.startsWith("#") && !b.startsWith("- "));
  return (paragraph ?? "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*`<>]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const normalize = (t: string) => t.toLocaleLowerCase("de").normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Passt das Rezept zur Suche? Jedes Wort muss in Name, Kennung oder README vorkommen */
export function matches(
  recipe: { id: string; name: string; readme?: string | null },
  query: string,
): boolean {
  const haystack = normalize(`${recipe.name} ${recipe.id} ${recipe.readme ?? ""}`);
  return normalize(query)
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => haystack.includes(word));
}

/** Gleichbleibender Farbton je Rezept für die Kachel mit dem Anfangsbuchstaben */
export function hue(id: string): number {
  let h = 0;
  for (const char of id) h = (h * 31 + char.charCodeAt(0)) % 360;
  return h;
}
