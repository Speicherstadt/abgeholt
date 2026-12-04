/**
 * Zeigt die README eines Rezepts: das kleine Markdown, das Rezepte nutzen (Absätze, Listen, fett, kursiv, Code,
 * Links), als Elemente statt als HTML-Text, damit nichts aus einer README im Browser ausgeführt wird. Die erste
 * Überschrift fällt weg (der Name steht schon da), ein Datum wie 2026-12-01 erscheint im Format der Sprache.
 */
import type { JSX } from "@solidjs/web";
import { For, Match, Switch } from "solid-js";
import { formatDate } from "../api.ts";

type Block = { kind: "paragraph"; text: string } | { kind: "list"; items: string[] };

const blocks = (text: string): Block[] =>
  text
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .filter((b) => b && !b.startsWith("# "))
    .map((b): Block => {
      if (!b.startsWith("- "))
        return { kind: "paragraph", text: b.replace(/^#+\s*/, "").replace(/\s*\n\s*/g, " ") };
      const items: string[] = [];
      for (const line of b.split("\n")) {
        if (line.startsWith("- ")) items.push(line.slice(2).trim());
        else if (items.length > 0) items[items.length - 1] += ` ${line.trim()}`;
      }
      return { kind: "list", items };
    });

const PATTERN =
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
const inline = (text: string): JSX.Element[] => {
  const parts: JSX.Element[] = [];
  let rest = 0;
  for (const t of text.matchAll(PATTERN)) {
    if (t.index > rest) parts.push(text.slice(rest, t.index));
    const [, bold, italic, code, linkText, linkHref, auto, iso] = t;
    if (bold) parts.push(<strong class="font-semibold text-foreground">{inline(bold)}</strong>);
    else if (italic) parts.push(<em>{inline(italic)}</em>);
    else if (code)
      parts.push(<code class="rounded-sm bg-muted px-1 font-mono text-meta">{code}</code>);
    else if (linkHref) parts.push(<Link href={linkHref}>{inline(linkText ?? "")}</Link>);
    else if (auto) parts.push(<Link href={auto}>{auto.replace(/^https?:\/\//, "")}</Link>);
    else if (iso) parts.push(<time datetime={iso}>{formatDate(iso)}</time>);
    rest = t.index + t[0].length;
  }
  if (rest < text.length) parts.push(text.slice(rest));
  return parts;
};

export const Markdown = (props: { text: string; class?: string }) => (
  <div class={`flex flex-col gap-2 break-words ${props.class ?? ""}`}>
    <For each={blocks(props.text)}>
      {(block) => (
        <Switch>
          <Match when={block.kind === "list" && block}>
            {(list) => (
              <ul class="flex list-disc flex-col gap-1 ps-5 marker:text-muted-foreground">
                <For each={list().items}>{(item) => <li>{inline(item)}</li>}</For>
              </ul>
            )}
          </Match>
          <Match when={block.kind === "paragraph" && block}>
            {(paragraph) => <p>{inline(paragraph().text)}</p>}
          </Match>
        </Switch>
      )}
    </For>
  </div>
);
