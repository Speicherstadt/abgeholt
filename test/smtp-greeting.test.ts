/**
 * Prüfung #63: Der Gruß an den SMTP-Server (EHLO) darf den Namen des Rechners nicht verraten. Der Server des Anbieters
 * schreibt das EHLO-Argument in den Received-Header jeder Mail, die Empfängerin (etwa die Steuerberatung) sieht es
 * also; Rechnernamen tragen oft den Namen der Person („MacBook-von-…“). Thunderbird grüßt deshalb mit „[127.0.0.1]“
 * (Einstellung mail.smtpserver.default.hello_argument); nodemailer nimmt ohne Option `name` os.hostname(), sobald
 * darin ein Punkt steht (etwa „rechner.fritz.box“). Auf Rechnern ohne Punkt im Namen ist dieser Test schon grün.
 */
import { createServer } from "node:net";
import { hostname } from "node:os";
import { expect, it } from "vitest";
import { sendMail } from "../src/server/smtp.ts";

it("der Gruß an den Server (EHLO) verrät nicht den Namen des Rechners", async () => {
  const greetings: string[] = [];
  const server = createServer((socket) => {
    socket.write("220 localhost ESMTP\r\n");
    socket.on("data", (chunk) => {
      for (const line of chunk.toString("utf8").split("\r\n").filter(Boolean)) {
        const [verb = "", arg = ""] = line.split(" ");
        if (/^(EHLO|HELO)$/i.test(verb)) greetings.push(arg);
        socket.write(verb.toUpperCase() === "QUIT" ? "221 Bye\r\n" : "554 5.7.1 Nein\r\n");
      }
    });
    socket.on("error", () => {});
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  try {
    await sendMail(
      { host: "127.0.0.1", port, user: "abgeholt@example.org", password: "Pw-pruef-7x2q" },
      { from: "abgeholt@example.org", to: "a@b.example", subject: "x", text: "y" },
      { plain: true },
    );
  } finally {
    server.close();
  }
  expect(greetings.length).toBeGreaterThan(0);
  for (const greeting of greetings) expect(greeting).not.toBe(hostname());
});
