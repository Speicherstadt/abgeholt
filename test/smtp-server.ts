/**
 * Kleiner SMTP-Testserver für die Tests des E-Mail-Ziels (ohne TLS, nur 127.0.0.1): EHLO, AUTH PLAIN und XOAUTH2
 * (Anmeldung mit Microsoft, #85), MAIL, RCPT, DATA nach RFC 5321 und RFC 4954. Merkt sich Anmeldungen und Mails; Antworten auf AUTH, RCPT und DATA lassen sich
 * je Test setzen, etwa „451 4.3.0 Try again later“ oder „550 5.1.1 No such user“.
 */
import { createServer, type Socket } from "node:net";

export interface ReceivedMail {
  from: string;
  to: string[];
  /** Die Mail wie gesendet (Header und Körper) */
  raw: string;
}

export interface SmtpTestServer {
  port: number;
  mails: ReceivedMail[];
  /** Bei XOAUTH2 steht das Bearer-Token in `token`, das Passwort ist leer */
  logins: { user: string; password: string; token?: string }[];
  /** Antworten, die statt „235“ bzw. „250“ kommen; null heißt Erfolg */
  replies: { auth: string | null; rcpt: string | null; data: string | null };
  close(): Promise<void>;
}

function session(socket: Socket, server: SmtpTestServer) {
  let buffer = "";
  let inData = false;
  let mail: ReceivedMail = { from: "", to: [], raw: "" };
  const send = (line: string) => socket.write(`${line}\r\n`);

  const command = (line: string) => {
    const [verb = "", ...rest] = line.split(" ");
    const arg = rest.join(" ");
    switch (verb.toUpperCase()) {
      case "EHLO":
        return send("250-localhost\r\n250-AUTH PLAIN XOAUTH2\r\n250 8BITMIME");
      case "HELO":
        return send("250 localhost");
      case "AUTH": {
        if (rest[0]?.toUpperCase() === "XOAUTH2") {
          // user=<Adresse>^Aauth=Bearer <Token>^A^A (developers.google.com/workspace/gmail/imap/xoauth2-protocol)
          const fields = Buffer.from(rest[1] ?? "", "base64")
            .toString("utf8")
            .split("\x01");
          const user = fields.find((f) => f.startsWith("user="))?.slice(5) ?? "";
          const token = fields.find((f) => f.startsWith("auth=Bearer "))?.slice(12) ?? "";
          server.logins.push({ user, password: "", token });
          return send(server.replies.auth ?? "235 2.7.0 Authentication successful");
        }
        const [, user = "", password = ""] = Buffer.from(rest[1] ?? "", "base64")
          .toString("utf8")
          .split("\0");
        server.logins.push({ user, password });
        return send(server.replies.auth ?? "235 2.7.0 Authentication successful");
      }
      case "MAIL":
        mail = { from: arg.replace(/^FROM:\s*<([^>]*)>.*$/i, "$1"), to: [], raw: "" };
        return send("250 2.1.0 Ok");
      case "RCPT":
        if (server.replies.rcpt) return send(server.replies.rcpt);
        mail.to.push(arg.replace(/^TO:\s*<([^>]*)>.*$/i, "$1"));
        return send("250 2.1.5 Ok");
      case "DATA":
        inData = true;
        return send("354 End data with <CR><LF>.<CR><LF>");
      case "RSET":
        return send("250 2.0.0 Ok");
      case "QUIT":
        send("221 2.0.0 Bye");
        return socket.end();
      default:
        return send("502 5.5.2 Command not recognized");
    }
  };

  socket.on("data", (chunk) => {
    buffer += chunk.toString("utf8");
    for (;;) {
      if (inData) {
        const end = buffer.indexOf("\r\n.\r\n");
        if (end < 0) return;
        mail.raw = buffer.slice(0, end).replace(/\r\n\.\./g, "\r\n.");
        buffer = buffer.slice(end + 5);
        inData = false;
        if (server.replies.data) send(server.replies.data);
        else {
          server.mails.push(mail);
          send("250 2.0.0 Ok: queued");
        }
        continue;
      }
      const end = buffer.indexOf("\r\n");
      if (end < 0) return;
      const line = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      command(line);
    }
  });
  socket.on("error", () => {});
  send("220 localhost ESMTP Testserver");
}

export async function startSmtpServer(): Promise<SmtpTestServer> {
  const sockets = new Set<Socket>();
  const state: SmtpTestServer = {
    port: 0,
    mails: [],
    logins: [],
    replies: { auth: null, rcpt: null, data: null },
    close: () =>
      new Promise((resolve) => {
        for (const s of sockets) s.destroy();
        net.close(() => resolve());
      }),
  };
  const net = createServer((socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    session(socket, state);
  });
  await new Promise<void>((resolve) => net.listen(0, "127.0.0.1", resolve));
  const address = net.address();
  state.port = typeof address === "object" && address ? address.port : 0;
  return state;
}
