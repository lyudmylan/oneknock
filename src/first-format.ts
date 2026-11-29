// The first map of event formats, as data, until the configuration of a team exists.

import { alertmanagerFormat } from "./format/alertmanager.ts";
import type { EventFormat } from "./format/event-format.ts";

/** The formats by name. The format of Alertmanager takes the label severity with the value critical as urgent. */
export const firstFormats: Record<string, EventFormat> = {
  alertmanager: alertmanagerFormat({ urgentLabel: "severity", urgentValue: "critical" }),
};
