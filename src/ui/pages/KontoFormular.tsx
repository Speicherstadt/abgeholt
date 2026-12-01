/** Formular „Konto anlegen“ und „Konto bearbeiten“, mit Geheimnissen und Zugangsdaten. */
import { createSignal, For, Show } from "solid-js";
import { type Account, api, type Recipe } from "../api.ts";
import { Button } from "../components/button.tsx";
import { Dialog } from "../components/dialog.tsx";
import { Input } from "../components/input.tsx";
import { Select } from "../components/select.tsx";
import { m } from "../paraglide/messages.js";
import { Fehler, meldung } from "./Teile.tsx";

export const KontoFormular = (props: {
  recipes: Recipe[];
  account: Account | null;
  onFertig: () => void;
}) => {
  const [recipeId, setRecipeId] = createSignal(
    props.account?.recipeId ?? props.recipes[0]?.id ?? "",
  );
  const recipe = () => props.recipes.find((r) => r.id === recipeId());
  const [fehler, setFehler] = createSignal<string | null>(null);
  const [offen, setOffen] = createSignal(true);
  const gespeichert = (name: string) =>
    props.account?.secretNames.includes(name) ? m.gespeichert_loeschbar() : undefined;

  const speichern = async (event: SubmitEvent) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget as HTMLFormElement);
    const secrets = Object.fromEntries(
      [...form.entries()]
        .filter(([k]) => k.startsWith("secret:"))
        .map(([k, v]) => [k.slice("secret:".length), String(v)]),
    );
    try {
      if (props.account) {
        await api.updateAccount(props.account.id, { name: String(form.get("name")), secrets });
      } else {
        await api.createAccount({ recipeId: recipeId(), name: String(form.get("name")), secrets });
      }
      setOffen(false);
      props.onFertig();
    } catch (error) {
      setFehler(meldung(error));
    }
  };

  const loeschen = async () => {
    if (!props.account || !confirm(m.konto_loeschen_frage({ name: props.account.name }))) return;
    try {
      await api.deleteAccount(props.account.id);
      setOffen(false);
      props.onFertig();
    } catch (error) {
      setFehler(meldung(error));
    }
  };

  return (
    <Dialog
      offen={offen()}
      titel={props.account ? m.konto_bearbeiten() : m.konto_anlegen()}
      onSchliessen={props.onFertig}
      aktionen={
        <>
          <Show when={props.account}>
            <Button variant="ghost" class="me-auto text-danger" onClick={loeschen}>
              {m.loeschen()}
            </Button>
          </Show>
          <Button variant="outline" onClick={props.onFertig}>
            {m.abbrechen()}
          </Button>
          <Button type="submit" form="konto-formular">
            {m.speichern()}
          </Button>
        </>
      }
    >
      <form id="konto-formular" class="flex flex-col gap-4" onSubmit={speichern}>
        <Fehler text={fehler()} />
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
          value={props.account?.name ?? recipe()?.name ?? ""}
        />
        <Show when={recipe()?.kind === "browser"}>
          <p class="text-muted-foreground">{m.browser_hinweis()}</p>
        </Show>
        <Show when={recipe()?.autoLogin}>
          <fieldset class="flex flex-col gap-3 rounded-md border border-border p-3">
            <legend class="px-1 font-medium">{m.auto_login_titel()}</legend>
            <p class="text-muted-foreground">{m.auto_login_hinweis()}</p>
            <Input
              label={m.feld_benutzer()}
              name="secret:login.username"
              autocomplete="off"
              hinweis={gespeichert("login.username")}
            />
            <Input
              label={m.feld_passwort()}
              name="secret:login.password"
              type="password"
              autocomplete="new-password"
              hinweis={gespeichert("login.password")}
            />
            <Input
              label={m.feld_totp()}
              name="secret:login.totp"
              type="password"
              autocomplete="off"
              hinweis={gespeichert("login.totp") ?? m.totp_hinweis()}
            />
          </fieldset>
        </Show>
        <For each={recipe()?.secrets ?? []}>
          {(s) => (
            <Input
              label={s.label}
              name={`secret:${s.name}`}
              type="password"
              autocomplete="off"
              required={!props.account}
              hinweis={props.account?.secretNames.includes(s.name) ? m.gespeichert() : undefined}
            />
          )}
        </For>
        <Show when={recipe()?.readme}>
          {(readme) => (
            <details class="text-muted-foreground">
              <summary class="cursor-pointer">{m.voraussetzungen()}</summary>
              <pre class="mt-2 whitespace-pre-wrap font-sans">{readme()}</pre>
            </details>
          )}
        </Show>
      </form>
    </Dialog>
  );
};
