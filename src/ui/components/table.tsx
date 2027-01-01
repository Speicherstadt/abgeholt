import type { JSX } from "@solidjs/web";
import { omit } from "solid-js";
import { cn } from "./cn.ts";

type PartProps<T> = { children: JSX.Element; class?: string } & Omit<
  JSX.HTMLAttributes<T>,
  "class" | "children"
>;

/** The attributes of a part that are passed through to its element as they are */
const passThrough = <T,>(props: PartProps<T>) => omit(props, "class", "children");

/** A native table, dense and quiet (DESIGN.md); numbers and times line up with tabular-nums */
export const Table = (props: PartProps<HTMLTableElement> & { caption: string }) => (
  // biome-ignore lint/a11y/noNoninteractiveTabindex: the frame scrolls sideways and must be reachable by keyboard (WCAG 2.1.1)
  <section class="relative w-full overflow-x-auto" tabindex={0} aria-label={props.caption}>
    <table
      {...omit(props, "class", "children", "caption")}
      class={cn("w-full border-collapse text-start tabular-nums", props.class)}
    >
      <caption class="sr-only">{props.caption}</caption>
      {props.children}
    </table>
  </section>
);

export const Thead = (props: PartProps<HTMLTableSectionElement>) => (
  <thead
    {...passThrough(props)}
    class={cn("border-b border-border text-muted-foreground", props.class)}
  >
    {props.children}
  </thead>
);

export const Tbody = (props: PartProps<HTMLTableSectionElement>) => (
  <tbody {...passThrough(props)} class={props.class}>
    {props.children}
  </tbody>
);

export const Tr = (props: PartProps<HTMLTableRowElement>) => (
  <tr {...passThrough(props)} class={cn("border-b border-border last:border-0", props.class)}>
    {props.children}
  </tr>
);

export const Th = (props: PartProps<HTMLTableCellElement>) => (
  <th
    scope="col"
    {...passThrough(props)}
    class={cn(
      "h-9 px-3 font-medium",
      !props.class?.match(/\btext-(start|end|left|right|center)\b/) && "text-start",
      props.class,
    )}
  >
    {props.children}
  </th>
);

export const Td = (props: PartProps<HTMLTableCellElement>) => (
  <td {...passThrough(props)} class={cn("h-9 px-3", props.class)}>
    {props.children}
  </td>
);
