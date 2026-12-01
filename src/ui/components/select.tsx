import type { JSX } from "@solidjs/web";
import { createUniqueId, omit } from "solid-js";
import { cn } from "./cn.ts";

export type SelectProps = Omit<JSX.SelectHTMLAttributes<HTMLSelectElement>, "class" | "id"> & {
  label: string;
  class?: string;
};

/** Natives <select> mit Beschriftung, im Stil von Input */
export const Select = (props: SelectProps) => {
  const id = createUniqueId();
  const rest = omit(props, "label", "class", "children");
  return (
    <div class={cn("flex flex-col gap-1.5", props.class)}>
      <label for={id} class="font-medium">
        {props.label}
      </label>
      <select
        id={id}
        class="h-9 min-w-0 rounded-md border border-control-border bg-background px-3 outline-hidden max-md:h-11 focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-foreground"
        {...rest}
      >
        {props.children}
      </select>
    </div>
  );
};
