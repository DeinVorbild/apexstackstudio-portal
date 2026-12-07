import type meAddons from "./messages/me.addons.json";
import type meEmail from "./messages/me.email.json";
import type meIssues from "./messages/me.issues.json";
import type me from "./messages/me.json";
import type meRead from "./messages/me.read.json";
import type meWrite from "./messages/me.write.json";

declare module "next-intl" {
  interface AppConfig {
    // Schlüssel der Texte werden gegen die sechs me-Dateien geprüft (en und de müssen dieselben haben – siehe Tests).
    Messages: typeof me & typeof meRead & typeof meWrite & typeof meAddons & typeof meIssues & typeof meEmail;
  }
}
