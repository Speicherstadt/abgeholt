import { redirect } from "@speicherstadt/docs/redirect";
import { SITE } from "../site.ts";

/** Die alte Seite „Plan“ gibt es nicht mehr; was Nutzer daraus brauchen, steht in der FAQ. */
export const GET = () => redirect({ site: SITE, title: "Abgeholt: FAQ", target: "faq.html" });
