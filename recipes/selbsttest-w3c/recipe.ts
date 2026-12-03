import { defineBrowserRecipe } from "../../src/recipe/contract.ts";

export default defineBrowserRecipe({
  id: "selbsttest-w3c",
  name: "Selbsttest W3C",
  version: "1.0.0",
  loginUrl: "https://www.w3.org/",
  hosts: ["www.w3.org"],

  async isLoggedIn() {
    return true;
  },

  async listInvoices({ page, step }) {
    await step("Startseite öffnen", () => page.goto("https://www.w3.org/"));
    return step("Rechnungen lesen", async () => [
      {
        id: "dummy-1",
        date: "2026-12-01",
        total: 1234,
        title: "Testdokument",
        data: { url: "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf" },
      },
    ]);
  },

  async download({ step, fetchFile }, invoice) {
    const { url } = invoice.data as { url: string };
    const file = await step("PDF herunterladen", () => fetchFile(url));
    return { bytes: file.bytes, filename: "dummy.pdf" };
  },
});
