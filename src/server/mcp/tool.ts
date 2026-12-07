/** Bausteine der MCP-Werkzeuge (tools.ts, develop-tools.ts): Form eines Werkzeugs und Konto nach Name finden. */
import { toolError } from "@speicherstadt/mcp";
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
  writes?: boolean;
  input: Shape;
  run: (args: z.infer<z.ZodObject<Shape>>, context: ToolContext) => Promise<unknown>;
}

/** Hält die Eingabetypen eines Werkzeugs fest; die Liste selbst kennt nur die allgemeine Form */
export const defineTool = <Shape extends z.ZodRawShape>(tool: McpTool<Shape>) =>
  tool as unknown as McpTool;

export type Account = Awaited<ReturnType<Service["listAccounts"]>>[number];

/** Konto nach ID oder Name (ohne Groß- und Kleinschreibung) */
export async function findAccount(service: Service, nameOrId: string): Promise<Account> {
  const accounts = await service.listAccounts();
  const k = nameOrId.trim().toLowerCase();
  const match =
    accounts.find((a) => a.id === nameOrId) ??
    accounts.find((a) => a.name.toLowerCase() === k) ??
    accounts.find((a) => a.recipeId === k);
  if (!match) {
    throw toolError(
      `No account “${nameOrId}”. Available: ${accounts.map((a) => a.name).join(", ") || "none"}`,
    );
  }
  return match;
}

/** Fehler eines Schritts für Assistenten; der Schritt heißt in der Sprache des Rezepts */
export const stepErrorText = (e: { step: string; message: string }) =>
  `step “${e.step}”: ${e.message}`;
