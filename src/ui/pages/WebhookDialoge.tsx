/** Dialoge der Weitergabe: „Haben anbinden“ und „Belegt anbinden“ mit zwei Feldern und das allgemeine Ziel für jeden Datei-Webhook. */
import { createSignal, For, Show } from "solid-js";
import { api, type Webhook } from "../api.ts";
import { Button } from "../components/button.tsx";
import { Dialog } from "../components/dialog.tsx";
import { Input } from "../components/input.tsx";
import { Textarea } from "../components/textarea.tsx";
import { m } from "../paraglide/messages.js";
import { aktion, Bestaetigung, Fehler } from "./Teile.tsx";

/** Beschreibung je Platzhalter in der Sprache der Oberfläche; unbekannte zeigen den Text vom Server */
const platzhalterText: Record<string, () => string> = {
  recipe: m.platzhalter_recipe,
  recipe_name: m.platzhalter_recipe_name,
  account: m.platzhalter_account,
  invoice_id: m.platzhalter_invoice_id,
  date: m.platzhalter_date,
  title: m.platzhalter_title,
  filename: m.platzhalter_filename,
};

/** „Name: Wert“ bzw. „name=wert“ je Zeile in ein Objekt */
const zeilen = (text: string, trenner: ":" | "=") =>
  Object.fromEntries(
    text
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const i = line.indexOf(trenner);
        return i < 0 ? [line, ""] : [line.slice(0, i).trim(), line.slice(i + 1).trim()];
      }),
  ) as Record<string, string>;

/** Ein Wert, der noch wie ein Platzhalter der Vorlage aussieht („<haben>“), ist nicht ausgefüllt */
const unausgefuellt = (text: string) => /<[^>]*>/.test(text);

export type Vorlage = "haben" | "belegt";

/**
 * Fertige Ziele aus der Speicherstadt, je mit Adresse und Token:
 * - Haben (Buchhaltung) nimmt Belege per POST /api/v1/belege an, mit einem Token, das `belege:anlegen` darf.
 *   Abgeholt kennzeichnet jede Rechnung, damit Haben doppelte erkennt.
 * - Belegt (Dokumentenarchiv) nimmt Originale per POST /api/dokumente an (Feld `datei`), mit einem Token mit dem Recht
 *   `schreiben`; dieselbe Datei beantwortet es mit 409, das gilt hier als zugestellt.
 */
const VORLAGEN = {
  haben: {
    name: "Haben",
    // i18n-ignore: Beispieladresse
    beispiel: "https://haben.example.de",
    pfad: "/api/v1/belege",
    params: {
      externalSource: "abgeholt",
      externalId: "{{recipe}}:{{invoice_id}}",
      dateiname: "{{recipe}} {{date}} {{invoice_id}}",
    },
    titel: m.haben_anbinden,
    intro: m.haben_intro,
    adresse: m.haben_adresse,
    adresseHinweis: m.haben_adresse_hinweis,
    tokenHinweis: m.haben_token_hinweis,
  },
  belegt: {
    name: "Belegt",
    // i18n-ignore: Beispieladresse
    beispiel: "https://belegt.example.de",
    pfad: "/api/dokumente",
    params: {},
    titel: m.belegt_anbinden,
    intro: m.belegt_intro,
    adresse: m.belegt_adresse,
    adresseHinweis: m.belegt_adresse_hinweis,
    tokenHinweis: m.belegt_token_hinweis,
  },
} satisfies Record<Vorlage, unknown>;

export const VorlageDialog = (props: { vorlage: Vorlage; onFertig: () => void }) => {
  const v = () => VORLAGEN[props.vorlage];
  const speichern = aktion();
  const absenden = async (event: SubmitEvent) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget as HTMLFormElement);
    const adresse = String(form.get("adresse")).trim().replace(/\/+$/, "");
    const token = String(form.get("token")).trim();
    const ok = await speichern.ausfuehren(async () => {
      if (unausgefuellt(adresse) || unausgefuellt(token))
        throw new Error(m.haben_platzhalter_fehler());
      await api.createWebhook({
        name: v().name,
        url: `${adresse}${v().pfad}`,
        fileField: "datei",
        headers: { Authorization: `Bearer ${token}` },
        params: v().params,
        enabled: true,
      });
    });
    if (ok) props.onFertig();
  };
  return (
    <Dialog
      offen
      titel={v().titel()}
      onSchliessen={props.onFertig}
      aktionen={
        <>
          <Button variant="outline" onClick={props.onFertig}>
            {m.abbrechen()}
          </Button>
          <Button type="submit" form="vorlage-formular" disabled={speichern.laeuft()}>
            {m.anbinden()}
          </Button>
        </>
      }
    >
      <form id="vorlage-formular" class="flex flex-col gap-4" onSubmit={absenden}>
        <p class="text-muted-foreground">{v().intro()}</p>
        <Fehler text={speichern.fehler()} />
        <Input
          label={v().adresse()}
          name="adresse"
          type="url"
          required
          placeholder={v().beispiel}
          spellcheck={false}
          autocapitalize="off"
          hinweis={v().adresseHinweis()}
        />
        <Input
          label={m.haben_token()}
          name="token"
          type="password"
          required
          autocomplete="off"
          spellcheck={false}
          autocapitalize="off"
          hinweis={v().tokenHinweis()}
        />
      </form>
    </Dialog>
  );
};

export type Entwurf = {
  name: string;
  url: string;
  headers: string;
  fileField: string;
  params: string;
};

export const leererEntwurf = (): Entwurf => ({
  name: "",
  url: "",
  headers: "",
  fileField: "file",
  params: "",
});

/** Ein vorhandenes Ziel als Entwurf; Header-Werte gibt die API nicht heraus, leer heißt unverändert */
export const entwurfVon = (webhook: Webhook): Entwurf => ({
  name: webhook.name,
  url: webhook.url,
  headers: webhook.headerNames.map((n) => `${n}: `).join("\n"),
  fileField: webhook.fileField,
  params: Object.entries(webhook.params)
    .map(([k, v]) => `${k}=${v}`)
    .join("\n"),
});

const Platzhalter = (props: { placeholders: Record<string, string> }) => (
  <details class="rounded-lg border border-border px-4 py-3">
    <summary class="cursor-pointer font-medium">{m.platzhalter()}</summary>
    <dl class="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-muted-foreground">
      <For each={Object.entries(props.placeholders)}>
        {(eintrag) => (
          <>
            <dt
              class="font-mono text-meta text-foreground"
              translate="no"
            >{`{{${eintrag[0]}}}`}</dt>
            <dd>{platzhalterText[eintrag[0]]?.() ?? eintrag[1]}</dd>
          </>
        )}
      </For>
    </dl>
  </details>
);

export const WebhookFormular = (props: {
  webhook: Webhook | null;
  entwurf: Entwurf;
  placeholders: Record<string, string>;
  onFertig: () => void;
}) => {
  const speichern = aktion();
  const [loeschenFragen, setLoeschenFragen] = createSignal(false);

  const absenden = async (event: SubmitEvent) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget as HTMLFormElement);
    const body = {
      name: String(form.get("name")).trim(),
      url: String(form.get("url")).trim(),
      fileField: String(form.get("fileField")).trim(),
      headers: zeilen(String(form.get("headers") ?? ""), ":"),
      params: zeilen(String(form.get("params") ?? ""), "="),
      enabled: form.get("enabled") === "on",
    };
    const ok = await speichern.ausfuehren(() =>
      props.webhook ? api.updateWebhook(props.webhook.id, body) : api.createWebhook(body),
    );
    if (ok) props.onFertig();
  };

  return (
    <Dialog
      offen
      titel={props.webhook ? m.ziel_bearbeiten() : m.ziel_anlegen()}
      onSchliessen={props.onFertig}
      aktionen={
        <>
          <Show when={props.webhook}>
            <Button
              variant="ghost"
              class="me-auto text-danger"
              onClick={() => setLoeschenFragen(true)}
            >
              {m.loeschen()}
            </Button>
          </Show>
          <Button variant="outline" onClick={props.onFertig}>
            {m.abbrechen()}
          </Button>
          <Button type="submit" form="webhook-formular" disabled={speichern.laeuft()}>
            {m.speichern()}
          </Button>
        </>
      }
    >
      <form id="webhook-formular" class="flex flex-col gap-4" onSubmit={absenden}>
        <Show when={!props.webhook}>
          <p class="text-muted-foreground">{m.ziel_intro()}</p>
        </Show>
        <Fehler text={speichern.fehler()} />
        <Input label={m.feld_name()} name="name" required value={props.entwurf.name} />
        <Input
          label={m.feld_url()}
          name="url"
          type="url"
          required
          spellcheck={false}
          autocapitalize="off"
          value={props.entwurf.url}
        />
        <Textarea
          label={m.feld_header()}
          name="headers"
          rows={2}
          value={props.entwurf.headers}
          hinweis={props.webhook ? m.header_hinweis_bearbeiten() : m.header_hinweis_neu()}
        />
        <Input
          label={m.feld_datei_feld()}
          name="fileField"
          required
          spellcheck={false}
          autocapitalize="off"
          value={props.entwurf.fileField}
        />
        <Textarea
          label={m.feld_parameter()}
          name="params"
          rows={4}
          value={props.entwurf.params}
          hinweis={m.parameter_hinweis()}
        />
        <label class="flex min-h-9 items-center gap-2">
          <input
            type="checkbox"
            name="enabled"
            class="size-4 accent-primary"
            checked={props.webhook?.enabled ?? true}
          />
          {m.eingeschaltet()}
        </label>
        <Platzhalter placeholders={props.placeholders} />
      </form>
      <Show when={loeschenFragen() && props.webhook}>
        {(webhook) => (
          <Bestaetigung
            titel={m.ziel_loeschen_titel()}
            text={m.ziel_loeschen_frage({ name: webhook().name })}
            knopf={m.loeschen()}
            onNein={() => setLoeschenFragen(false)}
            onJa={async () => {
              await api.deleteWebhook(webhook().id);
              props.onFertig();
            }}
          />
        )}
      </Show>
    </Dialog>
  );
};
