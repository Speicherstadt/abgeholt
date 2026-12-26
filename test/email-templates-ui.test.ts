/**
 * #106: Der Dialog einer E-Mail-Vorlage fragt nur ihre Felder ab, zeigt vor dem Speichern Empfänger und Absender, weist
 * auf das fehlende Sendekonto hin und legt ein normales E-Mail-Ziel an. Echte Oberfläche, die der Test selbst baut,
 * echter Server, Chromium von Playwright. Adressen erfunden.
 */
import { join } from "node:path";
import { type Browser, chromium, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.ts";
import { loadTargetTemplates, parseTargetTemplate } from "../src/server/targets.ts";
import { testDir, uiContext, uiPoll } from "./helpers.ts";
import { buildUi } from "./ui-build.ts";

/** E-Mail-Vorlage ohne Absender: die Mail kommt vom Standard-Absender, sonst von der Adresse des Zugangs */
const withoutFrom = {
  name: "Kanzlei Beispiel",
  kind: "email",
  description: { de: "Schickt jede Rechnung.", en: "Sends every invoice." },
  fields: [{ name: "kanzlei", type: "text", label: { de: "Kanzlei", en: "Firm" } }],
  email: { to: "{{kanzlei}}@example.org" },
};

/** E-Mail-Vorlage mit zwei Feldern: erst Text (im Empfänger), dann E-Mail (Absender) */
const twoFields = {
  name: "Zwei Felder",
  kind: "email",
  description: { de: "Schickt jede Rechnung.", en: "Sends every invoice." },
  fields: [
    { name: "kanzlei", type: "text", label: { de: "Kanzlei", en: "Firm" } },
    { name: "postfach", type: "email", label: { de: "Postfach", en: "Mailbox" } },
  ],
  email: { to: "{{kanzlei}}@example.org", from: "{{postfach}}" },
};

describe("Dialog einer Vorlage", () => {
  let app: Awaited<ReturnType<typeof createApp>>;
  let server: ReturnType<typeof Bun.serve>;
  let browser: Browser;
  let cleanup: () => Promise<void>;

  beforeAll(async () => {
    const t = await testDir("email-templates-ui");
    cleanup = t.cleanup;
    const uiDir = `${t.dir}/dist`;
    await buildUi(uiDir);
    const repo = await loadTargetTemplates(join(import.meta.dirname, "../targets"));
    const extra = Object.entries({ kanzlei: withoutFrom, zwei: twoFields }).map(([id, t]) =>
      parseTargetTemplate(id, JSON.stringify(t), null),
    );
    app = await createApp({
      dataDir: t.dir,
      recipesDir: "recipes",
      targets: { templates: [...repo.templates, ...extra], errors: [] },
      uiDir,
      deliveryIntervalMs: 0,
    });
    server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: app.app.fetch });
    browser = await chromium.launch();
  });

  afterAll(async () => {
    await browser.close();
    server.stop(true);
    await app.close();
    await cleanup();
  });

  const open = async (locale = "de-DE") => {
    const context = await uiContext(browser, { locale });
    const page = await context.newPage();
    await page.goto(`http://127.0.0.1:${server.port}/#forwarding`);
    const add = locale === "de-DE" ? "Ziel hinzufügen" : "Add destination";
    await page.getByRole("button", { name: add }).first().click();
    return { context, page, dialog: page.getByRole("dialog") };
  };
  const targets = () => app.service.listWebhooks();
  const removeTargets = async () => {
    for (const t of await targets()) app.service.deleteWebhook(t.id);
  };

  it("sevDesk fragt nur die Adresse und legt ein bearbeitbares E-Mail-Ziel an, sonst käme keine Rechnung an die Autobox", async () => {
    await removeTargets();
    const { context, page, dialog } = await open();
    await dialog.getByRole("button", { name: /^sevDesk/ }).click();

    await dialog.getByRole("link", { name: "Versand einrichten" }).waitFor();
    await uiPoll(() => dialog.locator("input:not([type=checkbox])").count()).toBe(1);
    await dialog.getByText("autobox@sevdesk.email", { exact: true }).waitFor();
    await dialog
      .getByLabel("Bei sevDesk registrierte E-Mail-Adresse")
      .fill("buchhaltung@example.org");
    await dialog.getByText("buchhaltung@example.org", { exact: true }).waitFor();
    await dialog.getByRole("button", { name: "Anbinden" }).click();
    await uiPoll(() => page.getByRole("dialog").count()).toBe(0);

    const [target] = await app.service.listWebhooks();
    expect(target).toMatchObject({
      kind: "email",
      name: "sevDesk",
      template: "sevdesk",
      to: "autobox@sevdesk.email",
      from: "buchhaltung@example.org",
      subject: "Dokument {{invoice_id}} von {{recipe_name}}",
    });
    await page.getByRole("main").getByText("autobox@sevdesk.email").first().waitFor();

    // Danach ein E-Mail-Ziel wie jedes andere: bearbeiten und speichern
    await page.getByRole("button", { name: "sevDesk bearbeiten" }).click();
    await uiPoll(() => dialog.getByLabel("Abweichender Absender (optional)").inputValue()).toBe(
      "buchhaltung@example.org",
    );
    await dialog.getByLabel("Betreff").fill("Beleg {{invoice_id}}");
    await dialog.getByRole("button", { name: "Speichern" }).click();
    await uiPoll(async () => (await app.service.listWebhooks())[0]).toMatchObject({
      subject: "Beleg {{invoice_id}}",
      template: "sevdesk",
    });
    await context.close();
  });

  it("die Arten aus dem Dialog einer E-Mail-Vorlage gelten für das Ziel, sonst bekäme es trotz abgewähltem Haken Rechnungen", async () => {
    await removeTargets();
    const { context, page, dialog } = await open();
    await dialog.getByRole("button", { name: /^sevDesk/ }).click();
    await dialog
      .getByLabel("Bei sevDesk registrierte E-Mail-Adresse")
      .fill("buchhaltung@example.org");
    await dialog.getByRole("checkbox", { name: "Rechnung", exact: true }).uncheck();
    await dialog.getByRole("button", { name: "Anbinden" }).click();
    await uiPoll(() => page.getByRole("dialog").count()).toBe(0);
    expect((await targets())[0]).toMatchObject({ kind: "email", documentKinds: [] });
    await context.close();
  });

  it("eine E-Mail-Vorlage trägt in der Liste das Mail-Symbol wie „E-Mail“, sonst sähe sevDesk wie ein Webhook aus", async () => {
    const { context, dialog } = await open();
    const icon = (name: RegExp) => dialog.getByRole("button", { name }).locator("svg").innerHTML();
    const mail = await icon(/^E-Mail/);
    expect(await icon(/^sevDesk/)).toBe(mail);
    expect(await icon(/^Haben/)).not.toBe(mail);
    await context.close();
  });

  it("eine Webhook-Vorlage zeigt vor dem Anbinden die fertige Adresse, sonst sähe man nicht, wohin Rechnung und Token gehen", async () => {
    const { context, dialog } = await open();
    await dialog.getByRole("button", { name: /^Haben/ }).click();
    await dialog.getByText("Dokumente und Token gehen an diese Adresse:").waitFor();
    await dialog.getByLabel("Adresse von Haben").fill("https://haben.example/");
    await dialog.getByText("https://haben.example/api/v1/belege", { exact: true }).waitFor();
    await context.close();
  });

  it("die Vorschau einer Webhook-Vorlage ist keine Live-Region, sonst läse ein Vorleseprogramm bei jedem Tastendruck mit", async () => {
    const { context, dialog } = await open();
    await dialog.getByRole("button", { name: /^Haben/ }).click();
    await dialog.getByText("Dokumente und Token gehen an diese Adresse:").waitFor();
    expect(await dialog.locator("output, [aria-live], [role=status]").count()).toBe(0);
    await context.close();
  });

  it("ohne `from` nennt die Vorschau den Zugang als Absender, sonst bliebe offen, von wem die Mail kommt", async () => {
    const { context, dialog } = await open();
    await dialog.getByRole("button", { name: /^Kanzlei Beispiel/ }).click();
    await dialog.getByLabel("Kanzlei").fill("kanzlei");
    await dialog.getByText("kanzlei@example.org", { exact: true }).waitFor();
    await dialog
      .getByText("Der Standard-Absender, sonst die Adresse des Zugangs", { exact: true })
      .waitFor();
    await context.close();
  });

  it("ein leeres Feld steht in der Vorschau als Satz, sonst läse man „{{sender}}“ als Absender", async () => {
    const { context, dialog } = await open();
    await dialog.getByRole("button", { name: /^sevDesk/ }).click();
    await dialog.getByText("noch nicht eingetragen", { exact: true }).waitFor();
    expect(await dialog.getByText("{{").count()).toBe(0);
    await dialog
      .getByLabel("Bei sevDesk registrierte E-Mail-Adresse")
      .fill("buchhaltung@example.org");
    await dialog.getByText("buchhaltung@example.org", { exact: true }).waitFor();
    expect(await dialog.getByText("noch nicht eingetragen").count()).toBe(0);
    await context.close();
  });

  it("eine ungültige Adresse meldet die App am Feld, sonst erklärte nur der Browser in seiner Sprache, was fehlt", async () => {
    await removeTargets();
    const { context, dialog } = await open();
    await dialog.getByRole("button", { name: /^sevDesk/ }).click();
    const input = dialog.getByLabel("Bei sevDesk registrierte E-Mail-Adresse");
    // Der Browser hält „name@ohne-punkt“ für gültig, der Server nicht; „keine-adresse“ hielte der Browser selbst auf
    for (const value of ["keine-adresse", "name@ohne-punkt", ""]) {
      await input.fill(value);
      await dialog.getByRole("button", { name: "Anbinden" }).click();
      await uiPoll(() => input.getAttribute("aria-invalid")).toBe("true");
      await dialog.getByText("Bitte eine gültige E-Mail-Adresse eingeben").waitFor();
      expect(await dialog.getByText("https://").count()).toBe(0);
      expect(await targets()).toHaveLength(0);
      await input.fill("x");
      await uiPoll(() => input.getAttribute("aria-invalid")).toBeNull();
    }
    await context.close();
  });

  it("das Feld der E-Mail-Vorlage bietet die eigene Adresse an, sonst müsste man sie abtippen", async () => {
    const { context, dialog } = await open();
    await dialog.getByRole("button", { name: /^sevDesk/ }).click();
    const input = dialog.getByLabel("Bei sevDesk registrierte E-Mail-Adresse");
    expect(await input.getAttribute("autocomplete")).toBe("email");
    await context.close();
  });

  it("die Vorschau einer E-Mail-Vorlage ist keine Live-Region, sonst läse ein Vorleseprogramm bei jedem Tastendruck mit", async () => {
    const { context, dialog } = await open();
    await dialog.getByRole("button", { name: /^sevDesk/ }).click();
    await dialog.getByText("autobox@sevdesk.email", { exact: true }).waitFor();
    expect(await dialog.locator("output, [aria-live], [role=status]").count()).toBe(0);
    await context.close();
  });

  it("auf Englisch bekommt ein Ziel aus sevDesk den englischen Betreff und Text, sonst trügen die Mails einen deutschen Betreff", async () => {
    await removeTargets();
    const { context, dialog } = await open("en-US");
    await dialog.getByRole("button", { name: /^sevDesk/ }).click();
    await dialog
      .getByLabel("E-mail address registered with sevDesk")
      .fill("buchhaltung@example.org");
    await dialog.getByRole("button", { name: "Connect", exact: true }).click();
    await uiPoll(async () => (await targets()).length).toBe(1);
    expect((await targets())[0]).toMatchObject({
      kind: "email",
      template: "sevdesk",
      subject: "Document {{invoice_id}} from {{recipe_name}}",
      text: "Document {{invoice_id}} from {{recipe_name}} ({{account}}) dated {{date}}, attached.",
    });
    await context.close();
  });

  const openTemplate = async (name: RegExp) => {
    const opened = await open();
    await opened.dialog.getByRole("button", { name }).click();
    return opened;
  };
  const focused = (page: Page) =>
    page.evaluate(() => (document.activeElement as HTMLInputElement | null)?.name ?? null);

  it("der Fokus springt aufs erste ungültige Feld, sonst läse ein Vorleseprogramm die Meldung nicht vor", async () => {
    const { context, page, dialog } = await openTemplate(/^Zwei Felder/);
    await dialog.getByLabel("Kanzlei").fill("kanzlei");
    await dialog.getByLabel("Postfach").fill("keine-adresse");
    await dialog.getByLabel("Kanzlei").focus();
    await dialog.getByRole("button", { name: "Anbinden" }).click();
    await uiPoll(() => focused(page)).toBe("postfach");
    // Beide ungültig: das erste
    await dialog.getByLabel("Kanzlei").fill("");
    await dialog.getByRole("button", { name: "Anbinden" }).click();
    await uiPoll(() => focused(page)).toBe("kanzlei");
    await context.close();
  });

  it("ein leeres Textfeld einer E-Mail-Vorlage bekommt die Meldung fürs Ausfüllen, sonst verlangte die App dort eine E-Mail-Adresse", async () => {
    const { context, dialog } = await openTemplate(/^Zwei Felder/);
    await dialog.getByLabel("Postfach").fill("buchhaltung@example.org");
    await dialog.getByRole("button", { name: "Anbinden" }).click();
    await uiPoll(() => dialog.getByLabel("Kanzlei").getAttribute("aria-invalid")).toBe("true");
    await dialog.getByText("Bitte ausfüllen, ohne spitze Klammern.").waitFor();
    expect(await dialog.getByText("Bitte eine gültige E-Mail-Adresse").count()).toBe(0);
    await context.close();
  });

  it("bei einer Webhook-Vorlage prüft weiter der Browser die Adresse, sonst käme statt seines Hinweises die Sammelmeldung", async () => {
    const { context, dialog } = await openTemplate(/^Haben/);
    const address = dialog.getByLabel("Adresse von Haben");
    await address.fill("keine-adresse");
    await dialog.getByLabel("API-Token").fill("geheim");
    await dialog.getByRole("button", { name: "Anbinden" }).click();
    await uiPoll(() => address.evaluate((el) => el.matches(":focus"))).toBe(true);
    expect(await dialog.getByText("Bitte alle Felder ausfüllen").count()).toBe(0);
    await context.close();
  });

  it("eine Webhook-Vorlage meldet spitze Klammern gesammelt und nicht am Feld, sonst änderte sich ihr Dialog", async () => {
    const { context, dialog } = await openTemplate(/^Haben/);
    const address = dialog.getByLabel("Adresse von Haben");
    await address.fill("https://haben.example/<pfad>");
    await dialog.getByLabel("API-Token").fill("geheim");
    await dialog.getByRole("button", { name: "Anbinden" }).click();
    await dialog.getByText("Bitte alle Felder ausfüllen").waitFor();
    expect(await address.getAttribute("aria-invalid")).toBeNull();
    await context.close();
  });

  it("Felder einer Webhook-Vorlage füllt der Browser nicht selbst aus, sonst stünde dort eine gespeicherte Adresse", async () => {
    const { context, dialog } = await openTemplate(/^Haben/);
    expect(await dialog.getByLabel("Adresse von Haben").getAttribute("autocomplete")).toBe("off");
    expect(await dialog.getByLabel("API-Token").getAttribute("autocomplete")).toBe("off");
    await context.close();
  });
});
