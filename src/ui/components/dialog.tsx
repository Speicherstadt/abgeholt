import type { JSX } from "@solidjs/web";
import { createEffect, createUniqueId, Show } from "solid-js";
import { cn } from "./cn.ts";

export type DialogProps = {
  open: boolean;
  title: string;
  /** wide: für Vorschau und Protokoll */
  width?: "narrow" | "wide";
  onClose: () => void;
  children: JSX.Element;
  /** Buttons at the foot, the main action last */
  actions?: JSX.Element;
};

/**
 * A modal on the native <dialog> with showModal(): the browser traps focus, closes on Esc and puts
 * focus back (DESIGN.md, "Komponenten"). A click on the backdrop closes it too, but only one that
 * also began there: a text selection dragged out of the dialog ends in a click on it as well.
 */
export const Dialog = (props: DialogProps) => {
  const id = createUniqueId();
  let element: HTMLDialogElement | undefined;
  let pressedOnBackdrop = false;
  createEffect(
    () => props.open,
    (open) => {
      if (!element) return;
      if (open && !element.open) element.showModal();
      if (!open && element.open) element.close();
    },
  );
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the click is on the backdrop; Esc, its keyboard twin, is the browser's own
    <dialog
      ref={(el) => {
        element = el;
      }}
      aria-labelledby={id}
      onClose={() => props.onClose()}
      onPointerDown={(event) => {
        pressedOnBackdrop = event.target === element;
      }}
      onClick={(event) => {
        if (pressedOnBackdrop && event.target === element) element?.close();
        pressedOnBackdrop = false;
      }}
      class={cn(
        "m-auto max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain rounded-lg border border-border bg-background p-0 text-foreground shadow-xl backdrop:bg-black/40",
        props.width === "wide"
          ? "w-[min(60rem,calc(100vw-2rem))]"
          : "w-[min(32rem,calc(100vw-2rem))]",
      )}
    >
      <div class="flex flex-col gap-4 p-5">
        <h2 id={id} class="font-semibold text-titel">
          {props.title}
        </h2>
        <div>{props.children}</div>
        <Show when={props.actions}>
          <div class="flex flex-wrap justify-end gap-2">{props.actions}</div>
        </Show>
      </div>
    </dialog>
  );
};
