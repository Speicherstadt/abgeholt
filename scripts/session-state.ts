import type { BrowserContext } from "playwright";

const inDomain = (host: string, domain: string) => {
  const bare = host.replace(/^\./, "");
  return bare === domain || bare.endsWith(`.${domain}`);
};

/**
 * Sitzung einer Domain (und ihrer Subdomains) aus einem Browserkontext im Format von Playwrights storageState:
 * Cookies und localStorage. Über CDP kennt Playwright die Ursprünge schon offener Tabs nicht (storageState liefert
 * dann keine origins), deshalb wird der localStorage je offenem Tab der Domain selbst gelesen; das Portal muss im
 * Profil also geöffnet sein.
 */
export async function sessionForDomain(context: BrowserContext, domain: string) {
  const cookies = (await context.cookies()).filter((c) => inDomain(c.domain, domain));
  const origins = new Map<string, { name: string; value: string }[]>();
  for (const page of context.pages()) {
    let url: URL;
    try {
      url = new URL(page.url());
    } catch {
      continue;
    }
    if (!/^https?:$/.test(url.protocol) || !inDomain(url.hostname, domain)) continue;
    if (origins.has(url.origin)) continue;
    const localStorage = await page.evaluate(() =>
      Object.entries(window.localStorage).map(([name, value]) => ({ name, value })),
    );
    origins.set(url.origin, localStorage);
  }
  return {
    cookies,
    origins: [...origins].map(([origin, localStorage]) => ({ origin, localStorage })),
  };
}
