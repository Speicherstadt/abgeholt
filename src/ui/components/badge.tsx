import type { JSX } from "@solidjs/web";
import { variants } from "./variants.ts";

const badgeClasses = variants({
  base: "inline-flex items-center gap-1 whitespace-nowrap rounded-sm px-1.5 py-0.5 text-meta font-medium",
  variants: {
    tone: {
      neutral: "bg-accent text-foreground",
      success: "bg-success-surface text-success",
      warning: "bg-warning-surface text-warning",
      danger: "bg-danger-surface text-danger",
    },
  },
  defaults: { tone: "neutral" },
});

export type BadgeProps = {
  tone?: "neutral" | "success" | "warning" | "danger";
  children: JSX.Element;
};

/** A short state; the color is never the only sign, the text says it too (DESIGN.md, "Farben") */
export const Badge = (props: BadgeProps) => (
  <span class={badgeClasses({ tone: props.tone ?? "neutral" })}>{props.children}</span>
);
