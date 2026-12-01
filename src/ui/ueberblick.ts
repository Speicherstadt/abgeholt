/**
 * Was Aufmerksamkeit braucht, für die Punkte an der Navigation: Konten mit „Anmeldung nötig“, „wartet auf dich“
 * oder Fehler, gescheiterte Zustellungen, ob „Alle abrufen“ läuft. Ein einfaches Signal statt eines async Memo,
 * damit die Navigation nie auf das Laden wartet.
 */
import { createSignal } from "solid-js";
import { api } from "./api.ts";

type Ueberblick = Awaited<ReturnType<typeof api.overview>>;

const [ueberblick, setUeberblick] = createSignal<Ueberblick>({
  accountsNeedingAttention: 0,
  failedDeliveries: 0,
  fetchingAll: false,
});

export { ueberblick };

/** Neu fragen, etwa nach einer Aktion; ein Fehler lässt den letzten Stand stehen */
export const ueberblickNeu = () =>
  api.overview().then(setUeberblick, () => {
    // Server kurz weg: der letzte Stand bleibt, die nächste Runde fragt wieder
  });

/** Alle 10 Sekunden nachfragen; gibt die Funktion zum Aufhören zurück */
export const ueberblickBeobachten = () => {
  void ueberblickNeu();
  const timer = setInterval(ueberblickNeu, 10_000);
  return () => clearInterval(timer);
};
