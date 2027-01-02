/** Anmeldung im Kontoformular: Anmeldeweg wählen, darunter nur die Zugangsdaten, die er braucht. */
import { createSignal, For, Show } from "solid-js";
import type { Account, Recipe } from "../api.ts";
import { Select } from "../components/select.tsx";
import { loginMethodLabel } from "../login-method.ts";
import { m } from "../paraglide/messages.js";
import { CredentialFields } from "./CredentialFields.tsx";

/** Anmeldeweg aus dem Formular; ohne Feld (nur ein Weg) bleibt alles, wie es ist, ein leeres vergisst die Wahl */
export function loginMethodFrom(form: FormData) {
  const loginMethod = form.get("loginMethod");
  return loginMethod === null ? {} : { loginMethod: String(loginMethod) || null };
}

/**
 * Auswahl „Anmeldung“ mit allen Wegen des Rezepts und den Feldern des gewählten. Bei nur einem Weg entfällt die
 * Auswahl, außer der gespeicherte Weg ist weggefallen: Dann soll der Nutzer den neuen bewusst speichern.
 */
export const LoginFields = (props: { account: Account | null; recipe: Recipe }) => {
  // Mit Rezept: Nach einem Wechsel des Rezepts gilt dessen Vorgabe, nicht die Wahl beim vorigen
  const [picked, setPicked] = createSignal<{ recipeId: string; method: string } | null>(null);
  const pickedHere = () => (picked()?.recipeId === props.recipe.id ? picked()!.method : null);
  const offered = () => props.recipe.loginMethods;
  const saved = () => props.account?.loginMethod ?? null;
  const find = (method: string | null) => offered().find((o) => o.method === method);
  const active = () => find(pickedHere()) ?? find(saved()) ?? find(props.recipe.defaultLoginMethod);
  const gone = () => {
    const method = saved();
    return method && !find(method) ? method : null;
  };
  const choosable = () => offered().length > 1 || Boolean(gone() && offered().length > 0);
  return (
    <>
      <Show when={gone()}>
        {(method) => (
          <p class="rounded-md bg-warning-surface px-3 py-2 text-warning">
            {m.login_method_gone({ method: loginMethodLabel(method()) })}
          </p>
        )}
      </Show>
      <Show when={gone() && offered().length === 0}>
        <input type="hidden" name="loginMethod" value="" />
      </Show>
      <Show when={choosable()}>
        <Select
          label={m.login_method_label()}
          name="loginMethod"
          hint={active()?.mode === "window" ? m.login_window_only() : undefined}
          onChange={(e) => setPicked({ recipeId: props.recipe.id, method: e.currentTarget.value })}
        >
          <For each={offered()}>
            {(o) => (
              <option value={o.method} selected={o.method === active()?.method}>
                {o.mode === "window"
                  ? m.login_method_window_option({ method: loginMethodLabel(o.method) })
                  : loginMethodLabel(o.method)}
              </option>
            )}
          </For>
        </Select>
      </Show>
      <Show
        when={active()?.mode === "auto" ? active()?.method : undefined}
        fallback={
          <Show when={!choosable()}>
            <p class="text-muted-foreground">
              {active() ? m.login_window_only() : m.browser_hint()}
            </p>
          </Show>
        }
      >
        {(method) => (
          <>
            <p class="text-muted-foreground">{m.auto_login_without_hint()}</p>
            <CredentialFields account={props.account} recipe={props.recipe} method={method()} />
          </>
        )}
      </Show>
    </>
  );
};
