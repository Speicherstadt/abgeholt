/** Anmeldewege eines Rezepts im Katalog. */
import { Show } from "solid-js";
import type { Recipe } from "../api.ts";
import { loginMethodLabel } from "../login-method.ts";
import { m } from "../paraglide/messages.js";

/** Was Abgeholt selbst kann und was nur im Login-Fenster geht */
export const LoginMethods = (props: { recipe: Recipe }) => {
  const labels = (mode: "auto" | "window") =>
    props.recipe.loginMethods
      .filter((o) => o.mode === mode)
      .map((o) => loginMethodLabel(o.method))
      .join(", ");
  return (
    <div class="text-meta text-muted-foreground">
      <Show when={labels("auto")}>
        <p>{m.catalog_login_auto({ methods: labels("auto") })}</p>
      </Show>
      <Show when={labels("window")}>
        <p>{m.catalog_login_window({ methods: labels("window") })}</p>
      </Show>
      <Show when={props.recipe.loginMethods.length === 0}>
        <p>{m.catalog_login_window_all()}</p>
      </Show>
    </div>
  );
};
