/** Gemeinsames der Demo-API (api.ts, settings.ts): Fehler mit der Meldung des Servers und die Form einer Route. */
export class DemoError extends Error {}

export type Body = Record<string, unknown>;
export type Route = [string, RegExp, (m: RegExpMatchArray, body: Body) => unknown];
