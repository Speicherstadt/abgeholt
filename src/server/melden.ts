/**
 * Meldung am Desktop mit den Bordmitteln des Systems, ohne Paket: notify-send (Linux), osascript (macOS),
 * eine Toast-Meldung über PowerShell (Windows). Fehlt das Werkzeug, bleibt es still; die App zeigt den Stand ohnehin.
 */
import { spawn } from "node:child_process";

/** Text für ein Skript in einfachen Anführungszeichen (PowerShell, AppleScript) */
const zitiert = (text: string, quote: string) =>
  text.replaceAll(quote, quote === "'" ? "''" : '\\"');

export function befehlFuerMeldung(
  titel: string,
  text: string,
  platform = process.platform,
): [string, string[]] {
  if (platform === "darwin") {
    return [
      "osascript",
      ["-e", `display notification "${zitiert(text, '"')}" with title "${zitiert(titel, '"')}"`],
    ];
  }
  if (platform === "win32") {
    const skript = [
      "[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] > $null",
      "$xml = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02)",
      `$xml.GetElementsByTagName('text')[0].AppendChild($xml.CreateTextNode('${zitiert(titel, "'")}')) > $null`,
      `$xml.GetElementsByTagName('text')[1].AppendChild($xml.CreateTextNode('${zitiert(text, "'")}')) > $null`,
      "[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('Abgeholt').Show([Windows.UI.Notifications.ToastNotification]::new($xml))",
    ].join("; ");
    return ["powershell", ["-NoProfile", "-WindowStyle", "Hidden", "-Command", skript]];
  }
  return ["notify-send", ["--app-name=Abgeholt", titel, text]];
}

export function melden(titel: string, text: string) {
  const [befehl, argumente] = befehlFuerMeldung(titel, text);
  try {
    const kind = spawn(befehl, argumente, { stdio: "ignore", detached: true, windowsHide: true });
    kind.on("error", () => {
      // Werkzeug fehlt: still bleiben
    });
    kind.unref();
  } catch {
    // ebenso
  }
}
