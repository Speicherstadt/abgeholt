import { redirect } from "@speicherstadt/docs/redirect";
import { SITE } from "../site.ts";

/** Anker der alten Seite „Plan“, deren Inhalt anderswo steht; alle übrigen führen mit ihrem Anker in die FAQ. */
const ANCHORS = {
  "#browser-und-anmeldung": "anmelden.html#in-dieser-reihenfolge",
  "#als-app-auf-dem-rechner": "schnellstart.html#als-app",
  "#rezepte": "rezepte.html",
  "#schnittstellen": "api.html",
};

/** Die alte Seite „Plan“ gibt es nicht mehr; was Nutzer daraus brauchen, steht in der FAQ. */
export const GET = async () => {
  const page = redirect({ site: SITE, title: "Abgeholt: FAQ", target: "faq.html" });
  const script = `<script>location.replace(${JSON.stringify(ANCHORS)}[location.hash] ?? "faq.html" + location.hash)</script>`;
  return new Response(
    (await page.text()).replace(/<script>.*<\/script>/, () => script),
    { headers: page.headers },
  );
};
