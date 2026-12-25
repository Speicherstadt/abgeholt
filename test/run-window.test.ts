/** Beginn eines Abrufs ohne `since`: nur erfolgreiche Läufe zählen, die lückenlos an den vorigen anschließen */
import { afterEach, describe, expect, it } from "vitest";
import { runService } from "./run-helpers.ts";

let cleanup: () => Promise<void>;
afterEach(() => cleanup());

async function setup(startDate?: string) {
  const clock = { now: new Date("2026-06-01T10:00:00Z") };
  const s = await runService(undefined, { now: () => clock.now });
  cleanup = s.cleanup;
  const account = await s.service.createAccount({
    recipeId: "beispiel",
    name: "Privat",
    ...(startDate ? { startDate } : {}),
  });
  const run = async (day: string, since?: string) => {
    clock.now = new Date(`${day}T10:00:00Z`);
    const started = await s.service.startRun(account.id, since ? { since } : {});
    await s.service.idle();
    return s.service.getRun(started.id).since;
  };
  return { run };
}

describe("Standardfenster", () => {
  it("bleibt nach einem Lauf mit engem since beim letzten lückenlosen", async () => {
    const { run } = await setup();
    await run("2026-06-01");
    await run("2026-11-01", "2026-10-30");
    expect(await run("2026-12-01")).toBe("2026-05-01");
  });

  it("zählt ein enges since beim ersten Lauf nicht: danach wieder ein Jahr zurück", async () => {
    const { run } = await setup();
    await run("2026-06-01", "2026-05-30");
    expect(await run("2026-06-02")).toBe("2025-06-02");
  });

  it("beginnt nach einem engen ersten Lauf wieder beim Startdatum", async () => {
    const { run } = await setup("2026-01-01");
    await run("2026-06-01", "2026-05-30");
    expect(await run("2026-06-02")).toBe("2026-01-01");
  });

  it("zählt ein eigenes since, das die Lücke schließt", async () => {
    const { run } = await setup();
    await run("2026-06-01");
    await run("2026-11-01", "2026-01-01");
    expect(await run("2026-12-01")).toBe("2026-10-01");
  });

  it("rückt mit jedem Lauf ohne since weiter", async () => {
    const { run } = await setup("2026-01-01");
    expect(await run("2026-06-01")).toBe("2026-01-01");
    expect(await run("2026-07-01")).toBe("2026-05-01");
    expect(await run("2026-08-01")).toBe("2026-05-31");
  });
});
