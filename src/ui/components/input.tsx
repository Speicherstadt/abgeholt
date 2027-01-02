import type { JSX } from "@solidjs/web";
import { createUniqueId, omit, Show } from "solid-js";
import { cn } from "./cn.ts";

export type InputProps = Omit<JSX.InputHTMLAttributes<HTMLInputElement>, "class" | "id"> & {
  label: string;
  hint?: string;
  error?: string;
  class?: string;
};

/** A field with its label, a hint and an error, linked for screen readers */
export const Input = (props: InputProps) => {
  const id = createUniqueId();
  const rest = omit(props, "label", "hint", "error", "class");
  const describedBy = () =>
    [props.hint && `${id}-hint`, props.error && `${id}-error`].filter(Boolean).join(" ") ||
    undefined;
  return (
    <div class={cn("flex flex-col gap-1.5", props.class)}>
      <label for={id} class="font-medium">
        {props.label}
      </label>
      <input
        id={id}
        aria-describedby={describedBy()}
        aria-invalid={props.error ? "true" : undefined}
        class={cn(
          "h-9 min-w-0 rounded-md border border-control-border bg-background px-3 outline-hidden placeholder:text-muted-foreground focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-foreground max-md:h-11",
          props.error && "border-danger",
        )}
        {...rest}
      />
      <Show when={props.hint}>
        <p id={`${id}-hint`} class="text-meta text-muted-foreground">
          {props.hint}
        </p>
      </Show>
      <Show when={props.error}>
        <p id={`${id}-error`} class="text-meta text-danger">
          {props.error}
        </p>
      </Show>
    </div>
  );
};
