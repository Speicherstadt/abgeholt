/** Formular „Konto anlegen“ und „Konto bearbeiten“, mit Geheimnissen und Zugangsdaten. */
import { createSignal, For, Show } from "solid-js";
import { type Account, api, type Recipe } from "../api.ts";
import { Button } from "../components/button.tsx";
import { Dialog } from "../components/dialog.tsx";
import { Input } from "../components/input.tsx";
import { Select } from "../components/select.tsx";
import { m } from "../paraglide/messages.js";
import { Markdown } from "./Markdown.tsx";
import { aktion, Bestaetigung, Fehler } from "./Teile.tsx";

/** Felder ohne Rechtschreibprüfung und Großschreibung: Namen, Tokens, Codes */
const roh = { spellcheck: false, autocapitalize: "off" } as const;

const AutoLogin = (props: { gespeichert: (name: string) => string | undefined }) => (
  <fieldset class="flex flex-col gap-3 rounded-lg border border-border p-4">
    <legend class="px-1 font-medium">{m.auto_login_titel()}</legend>
    <p class="text-muted-foreground">{m.auto_login_hinweis()}</p>
    <Input
      label={m.feld_benutzer()}
      name="secret:login.username"
      autocomplete="off"
      {...roh}
      hinweis={props.gespeichert("login.username")}
    />
    <Input
      label={m.feld_passwort()}
      name="secret:login.password"
      type="password"
      autocomplete="new-password"
      hinweis={props.gespeichert("login.password")}
    />
    <Input
      label={m.feld_totp()}
      name="secret:login.totp"
      type="password"
      autocomplete="off"
      {...roh}
      hinweis={props.gespeichert("login.totp") ?? m.totp_hinweis()}
    />
  </fieldset>
);

export const KontoFormular = (props: {
  recipes: Recipe[];
  account: Account | null;
  /** Aus dem Katalog vorgewählt */
  recipeId?: string;
  onFertig: () => void;
}) => {
  const [recipeId, setRecipeId] = createSignal(
    props.account?.recipeId ?? props.recipeId ?? props.recipes[0]?.id ?? "",
  );
  const recipe = () => props.recipes.find((r) => r.id === recipeId());
  const [loeschenFragen, setLoeschenFragen] = createSignal(false);
  const speichern = aktion();
  const gespeichert = (name: string) =>
    props.account?.secretNames.includes(name) ? m.gespeichert_loeschbar() : undefined;

  const absenden = async (event: SubmitEvent) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget as HTMLFormElement);
    const secrets = Object.fromEntries(
      [...form.entries()]
        .filter(([k]) => k.startsWith("secret:"))
        .map(([k, v]) => [k.slice("secret:".length), String(v)]),
    );
    const name = String(form.get("name")).trim();
    const ok = await speichern.ausfuehren(() =>
      props.account
        ? api.updateAccount(props.account.id, { name, secrets })
        : api.createAccount({ recipeId: recipeId(), name, secrets }),
    );
    if (ok) props.onFertig();
  };

  return (
    <Dialog
      offen
      titel={props.account ? m.konto_bearbeiten() : m.konto_anlegen()}
      onSchliessen={props.onFertig}
      aktionen={
        <>
          <Show when={props.account}>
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
          <Button type="submit" form="konto-formular" disabled={speichern.laeuft()}>
            {m.speichern()}
          </Button>
        </>
      }
    >
      <form id="konto-formular" class="flex flex-col gap-4" onSubmit={absenden}>
        <Fehler text={speichern.fehler()} />
        <Select
          label={m.feld_rezept()}
          name="recipeId"
          disabled={Boolean(props.account)}
          onChange={(e) => setRecipeId(e.currentTarget.value)}
        >
          <For each={props.recipes}>
            {(r) => (
              <option value={r.id} selected={r.id === recipeId()}>
                {r.name} ({r.kind === "api" ? m.art_api() : m.art_browser()})
              </option>
            )}
          </For>
        </Select>
        <Input
          label={m.feld_name()}
          name="name"
          required
          {...roh}
          value={props.account?.name ?? recipe()?.name ?? ""}
        />
        <Show when={recipe()?.kind === "browser"}>
          <p class="text-muted-foreground">{m.browser_hinweis()}</p>
        </Show>
        <Show when={recipe()?.autoLogin}>
          <AutoLogin gespeichert={gespeichert} />
        </Show>
        <For each={recipe()?.secrets ?? []}>
          {(s) => (
            <Input
              label={s.label}
              name={`secret:${s.name}`}
              type="password"
              autocomplete="off"
              {...roh}
              required={!props.account}
              hinweis={props.account?.secretNames.includes(s.name) ? m.gespeichert() : undefined}
            />
          )}
        </For>
        <Show when={recipe()?.readme}>
          {(readme) => (
            <details class="rounded-lg border border-border px-4 py-3">
              <summary class="cursor-pointer font-medium">{m.voraussetzungen()}</summary>
              <Markdown text={readme()} class="mt-3 text-muted-foreground" />
            </details>
          )}
        </Show>
      </form>
      <Show when={loeschenFragen() && props.account}>
        {(account) => (
          <Bestaetigung
            titel={m.konto_loeschen_titel()}
            text={m.konto_loeschen_frage({ name: account().name })}
            knopf={m.loeschen()}
            onNein={() => setLoeschenFragen(false)}
            onJa={async () => {
              await api.deleteAccount(account().id);
              props.onFertig();
            }}
          />
        )}
      </Show>
    </Dialog>
  );
};
