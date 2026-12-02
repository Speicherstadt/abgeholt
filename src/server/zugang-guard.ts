/**
 * Anfragen mit „Authorization: Bearer …“ von KI-Assistenten (MCP) und Programmen (REST), wie in Haben: Sie brauchen ein
 * gültiges API-Token bei eingeschaltetem Zugang, sonst 401; die Prüfung von Host und Origin (localGuard) entfällt
 * für sie. Ein Token darf auf der REST-API nur, was seine Rechte erlauben: lesen (GET, ohne Einstellungen) und
 * abrufen (Abrufe starten, Codes beantworten, Zustellungen erneut senden). Konten, Ziele und den Zugang selbst
 * verwaltet nur die Oberfläche.
 */
import type { Context, MiddlewareHandler } from "hono";
import { handleMcpRequest } from "./mcp/server.ts";
import type { Service, TokenScope } from "./service.ts";

const ABRUFEN = [
  /^\/api\/v1\/accounts\/[^/]+\/runs$/,
  /^\/api\/v1\/runs\/all$/,
  /^\/api\/v1\/runs\/[^/]+\/answer$/,
  /^\/api\/v1\/deliveries\/[^/]+\/retry$/,
];

/** Das Recht, das eine REST-Anfrage braucht; null: mit einem Token gar nicht */
export function benoetigtesRecht(method: string, path: string): TokenScope | null {
  if (!path.startsWith("/api/v1/") || path.startsWith("/api/v1/settings")) return null;
  // Einreichen als Pull Request nur aus der Oberfläche; der Stand enthält den Code für GitHub
  if (/^\/api\/v1\/recipes\/[^/]+\/submission$/.test(path)) return null;
  if (method === "GET") return "lesen";
  if (method === "POST" && ABRUFEN.some((r) => r.test(path))) return "abrufen";
  return null;
}

const fehler = (c: Context, status: 401 | 403, message: string) =>
  c.json({ error: { code: status === 401 ? "unauthorized" : "forbidden", message } }, status, {
    "WWW-Authenticate": 'Bearer realm="abgeholt"',
  });

export function zugangGuard(service: Service, localGuard: MiddlewareHandler): MiddlewareHandler {
  return async (c, next) => {
    const path = new URL(c.req.url).pathname;
    if (path === "/api/mcp") return handleMcpRequest(service, c.req.raw);
    const authorization = c.req.header("authorization");
    if (!authorization) return localGuard(c, next);
    const access = await service.authenticate(authorization);
    if (!access) return fehler(c, 401, "API-Token ungültig oder Zugang ausgeschaltet");
    const recht = benoetigtesRecht(c.req.method, path);
    if (!recht || !access.scopes.includes(recht)) {
      return fehler(
        c,
        403,
        recht ? `Das Token hat das Recht „${recht}“ nicht` : "Mit einem Token nicht erlaubt",
      );
    }
    const started = performance.now();
    await next();
    await service
      .recordCall(
        access,
        `${c.req.method} ${path}`,
        c.res.status < 400,
        performance.now() - started,
      )
      .catch((error: unknown) => console.error(error));
  };
}
