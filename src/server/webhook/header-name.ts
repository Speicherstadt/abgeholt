/** Name eines Headers nach RFC 9110, Abschnitt 5.1 (`token`, Abschnitt 5.6.2); alles andere lehnt `Headers` ab. */
const HEADER_NAME = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

/** Gemeinsam für Ziele (../service/target-validation.ts) und Ziel-Vorlagen (../targets.ts) */
export const isHeaderName = (name: string) => HEADER_NAME.test(name);
