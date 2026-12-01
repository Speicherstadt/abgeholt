/**
 * Zeigt die README eines Rezepts: das kleine Markdown, das Rezepte nutzen (Absätze, Listen, fett, kursiv, Code,
 * Links), als Elemente statt als HTML-Text, damit nichts aus einer README im Browser ausgeführt wird. Die erste
 * Überschrift fällt weg (der Name steht schon da), ein Datum wie 2026-12-01 erscheint im Format der Sprache.
 */
import type { JSX } from "@solidjs/web";
import { For, Match, Switch } from "solid-js";
import { datum } from "../api.ts";

type Block = { art: "absatz"; text: string } | { art: "liste"; punkte: string[] };

const bloecke = (text: string): Block[] =>
  text
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .filter((b) => b && !b.startsWith("# "))
    .map((b): Block => {
      if (!b.startsWith("- "))
        return { art: "absatz", text: b.replace(/^#+\s*/, "").replace(/\s*\n\s*/g, " ") };
      const punkte: string[] = [];
      for (const zeile of b.split("\n")) {
        if (zeile.startsWith("- ")) punkte.push(zeile.slice(2).trim());
        else if (punkte.length > 0) punkte[punkte.length - 1] += ` ${zeile.trim()}`;
      }
      return { art: "liste", punkte };
    });

const muster =
  /\*\*(.+?)\*\*|\*(.+?)\*|`([^`]+)`|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)|<(https?:\/\/[^>\s]+)>|\b(\d{4}-\d{2}-\d{2})\b/g;

const Link = (props: { href: string; children: JSX.Element }) => (
  <a
    href={props.href}
    target="_blank"
    rel="noreferrer noopener"
    class="text-foreground underline underline-offset-2 hover:no-underline"
  >
    {props.children}
  </a>
);

/** Text mit Auszeichnungen in Elemente; alles andere bleibt Text */
const zeile = (text: string): JSX.Element[] => {
  const teile: JSX.Element[] = [];
  let rest = 0;
  for (const t of text.matchAll(muster)) {
    if (t.index > rest) teile.push(text.slice(rest, t.index));
    const [, fett, kursiv, code, linkText, linkZiel, auto, iso] = t;
    if (fett) teile.push(<strong class="font-semibold text-foreground">{zeile(fett)}</strong>);
    else if (kursiv) teile.push(<em>{zeile(kursiv)}</em>);
    else if (code)
      teile.push(<code class="rounded-sm bg-muted px-1 font-mono text-meta">{code}</code>);
    else if (linkZiel) teile.push(<Link href={linkZiel}>{zeile(linkText ?? "")}</Link>);
    else if (auto) teile.push(<Link href={auto}>{auto.replace(/^https?:\/\//, "")}</Link>);
    else if (iso) teile.push(<time datetime={iso}>{datum(iso)}</time>);
    rest = t.index + t[0].length;
  }
  if (rest < text.length) teile.push(text.slice(rest));
  return teile;
};

export const Markdown = (props: { text: string; class?: string }) => (
  <div class={`flex flex-col gap-2 break-words ${props.class ?? ""}`}>
    <For each={bloecke(props.text)}>
      {(block) => (
        <Switch>
          <Match when={block.art === "liste" && block}>
            {(liste) => (
              <ul class="flex list-disc flex-col gap-1 ps-5 marker:text-muted-foreground">
                <For each={liste().punkte}>{(punkt) => <li>{zeile(punkt)}</li>}</For>
              </ul>
            )}
          </Match>
          <Match when={block.art === "absatz" && block}>
            {(absatz) => <p>{zeile(absatz().text)}</p>}
          </Match>
        </Switch>
      )}
    </For>
  </div>
);
