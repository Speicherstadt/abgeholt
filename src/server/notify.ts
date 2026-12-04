/**
 * Meldung am Desktop mit den Bordmitteln des Systems, ohne Paket: notify-send (Linux), osascript (macOS),
 * eine Toast-Meldung über PowerShell (Windows). Fehlt das Werkzeug, bleibt es still; die App zeigt den Stand ohnehin.
 */
import { spawn } from "node:child_process";

/** Text für ein Skript in einfachen Anführungszeichen (PowerShell, AppleScript) */
const quoted = (text: string, quote: string) =>
  text.replaceAll(quote, quote === "'" ? "''" : '\\"');

export function notificationCommand(
  title: string,
  text: string,
  platform = process.platform,
): [string, string[]] {
  if (platform === "darwin") {
    return [
      "osascript",
      ["-e", `display notification "${quoted(text, '"')}" with title "${quoted(title, '"')}"`],
    ];
  }
  if (platform === "win32") {
    const script = [
      "[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] > $null",
      "$xml = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02)",
      `$xml.GetElementsByTagName('text')[0].AppendChild($xml.CreateTextNode('${quoted(title, "'")}')) > $null`,
      `$xml.GetElementsByTagName('text')[1].AppendChild($xml.CreateTextNode('${quoted(text, "'")}')) > $null`,
      "[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('Abgeholt').Show([Windows.UI.Notifications.ToastNotification]::new($xml))",
    ].join("; ");
    return ["powershell", ["-NoProfile", "-WindowStyle", "Hidden", "-Command", script]];
  }
  return ["notify-send", ["--app-name=Abgeholt", title, text]];
}

export function showNotification(title: string, text: string) {
  const [command, args] = notificationCommand(title, text);
  try {
    const child = spawn(command, args, { stdio: "ignore", detached: true, windowsHide: true });
    child.on("error", () => {
      // Werkzeug fehlt: still bleiben
    });
    child.unref();
  } catch {
    // ebenso
  }
}
