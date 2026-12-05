import { common } from "./common";
import { errors } from "./errors";
import { email } from "./email";
import { auth } from "./auth";
import { onboarding } from "./onboarding";
import { marketing } from "./marketing";
import { shell } from "./shell";
import { dashboard } from "./dashboard";
import { parts } from "./parts";
import { products } from "./products";
import { inventory } from "./inventory";
import { pos } from "./pos";
import { sales } from "./sales";
import { purchasing } from "./purchasing";
import { parties } from "./parties";
import { reports } from "./reports";
import { expenses } from "./expenses";
import { assistant } from "./assistant";
import { notifications } from "./notifications";
import { settings } from "./settings";
import { system } from "./system";
import { easy } from "./easy";
import { manage } from "./manage";

/** English source text → Urdu. Merged from per-area files. */
export const UR: Record<string, string> = {
  ...common,
  ...errors,
  ...email,
  ...auth,
  ...onboarding,
  ...marketing,
  ...shell,
  ...dashboard,
  ...parts,
  ...products,
  ...inventory,
  ...pos,
  ...sales,
  ...purchasing,
  ...parties,
  ...reports,
  ...expenses,
  ...assistant,
  ...notifications,
  ...settings,
  ...system,
  // Last, so the everyday wording wins over older entries for the same text.
  ...easy,
  ...manage,
};
