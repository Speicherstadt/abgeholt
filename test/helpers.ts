import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";

/** Arbeitsordner unter .test-data/ (nicht /tmp: dort ist auf manchen Rechnern RAM). */
export async function testDir(name: string) {
  const dir = join(
    import.meta.dirname,
    "..",
    ".test-data",
    `${name}-${crypto.randomUUID().slice(0, 8)}`,
  );
  await mkdir(dir, { recursive: true });
  return { dir, cleanup: () => rm(dir, { recursive: true, force: true }) };
}

export async function until<T>(
  fn: () => T | Promise<T>,
  ok: (v: T) => boolean,
  timeoutMs = 20_000,
) {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const value = await fn();
    if (ok(value)) return value;
    if (Date.now() > end) throw new Error(`Zeitüberschreitung, zuletzt: ${JSON.stringify(value)}`);
    await new Promise((r) => setTimeout(r, 100));
  }
}
