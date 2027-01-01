// Die Karten in ueberblick.md nennen Symbole von Material (`:material-…:`). Dafür stehen die Linien-Symbole von lucide
// wie in der App; ein unbekannter Name bricht den Build ab.
import {
  Bot,
  CircleHelp,
  CodeXml,
  GitPullRequest,
  KeyRound,
  Lock,
  Mail,
  Rocket,
  Save,
  ScrollText,
  Send,
  Target,
  Webhook,
} from "lucide-static";

export const symbols = {
  "material-api": Webhook,
  "material-code-tags": CodeXml,
  "material-content-save-outline": Save,
  "material-email-outline": Mail,
  "material-help-circle-outline": CircleHelp,
  "material-key-outline": KeyRound,
  "material-lock-outline": Lock,
  "material-robot-outline": Bot,
  "material-rocket-launch-outline": Rocket,
  "material-script-text-outline": ScrollText,
  "material-send-outline": Send,
  "material-source-pull": GitPullRequest,
  "material-target": Target,
};
