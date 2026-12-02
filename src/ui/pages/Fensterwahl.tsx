/**
 * Einstellungen › Darstellung: ob sich die Oberfläche als eigenes Fenster (App-Modus) oder als Tab im Browser öffnet.
 * Nur in der App auf dem Rechner; als Server öffnet Abgeholt keine Oberfläche. Speichert gleich bei der Auswahl.
 */
import { createMemo, Loading, refresh, Show } from "solid-js";
import { api, type WindowSettings } from "../api.ts";
import { m } from "../paraglide/messages.js";
import { aktion, Fehler } from "./Teile.tsx";

const WAHL: { wert: WindowSettings["oeffnen"]; name: () => string }[] = [
  { wert: "app", name: m.oeffnen_app },
  { wert: "browser", name: m.oeffnen_browser },
];

export const Fensterwahl = () => {
  const einstellung = createMemo(() => api.windowSettings());
  const speichern = aktion();
  return (
    <Loading>
      <Show when={einstellung().lokal}>
        <div class="flex flex-col gap-1.5">
          <Fehler text={speichern.fehler()} />
          <label class="flex flex-col gap-1.5">
            <span class="font-medium">{m.oeffnen_label()}</span>
            <select
              class="h-9 w-full min-w-0 rounded-md border border-control-border bg-background px-3 max-md:h-11"
              disabled={speichern.laeuft()}
              onChange={async (event) => {
                const wert = event.currentTarget.value as WindowSettings["oeffnen"];
                if (await speichern.ausfuehren(() => api.saveWindowSettings(wert)))
                  refresh(einstellung);
              }}
            >
              {WAHL.map((w) => (
                <option value={w.wert} selected={einstellung().oeffnen === w.wert}>
                  {w.name()}
                </option>
              ))}
            </select>
          </label>
          <p class="text-meta text-muted-foreground">{m.oeffnen_hinweis()}</p>
        </div>
      </Show>
    </Loading>
  );
};
