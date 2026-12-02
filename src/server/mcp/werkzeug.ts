/** Bausteine der MCP-Werkzeuge (tools.ts, entwickeln.ts): Form eines Werkzeugs und Konto nach Name finden. */
import type { z } from "zod";
import type { Service, TokenScope } from "../service.ts";

export interface ToolContext {
  service: Service;
  /** Adresse der App, etwa http://localhost:4317, für Links */
  base: string;
}

export interface McpTool<Shape extends z.ZodRawShape = z.ZodRawShape> {
  name: string;
  title: string;
  description: string;
  scope: TokenScope;
  /** Ändert etwas (startet einen Abruf, sendet erneut): für die Hinweise an den Client */
  schreibt?: boolean;
  input: Shape;
  run: (args: z.infer<z.ZodObject<Shape>>, context: ToolContext) => Promise<unknown>;
}

/** Hält die Eingabetypen eines Werkzeugs fest; die Liste selbst kennt nur die allgemeine Form */
export const werkzeug = <Shape extends z.ZodRawShape>(tool: McpTool<Shape>) =>
  tool as unknown as McpTool;

export type Konto = Awaited<ReturnType<Service["listAccounts"]>>[number];

/** Konto nach ID oder Name (ohne Groß- und Kleinschreibung) */
export async function kontoFinden(service: Service, konto: string): Promise<Konto> {
  const alle = await service.listAccounts();
  const k = konto.trim().toLowerCase();
  const treffer =
    alle.find((a) => a.id === konto) ??
    alle.find((a) => a.name.toLowerCase() === k) ??
    alle.find((a) => a.recipeId === k);
  if (!treffer) {
    throw new Error(
      `Kein Konto „${konto}“. Vorhanden: ${alle.map((a) => a.name).join(", ") || "keins"}`,
    );
  }
  return treffer;
}
