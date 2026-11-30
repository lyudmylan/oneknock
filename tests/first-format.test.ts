// The first map of formats. intents/alertmanager-format.md, check 6.
import { expect, test } from "vitest";

import { firstFormats } from "../src/first-format.ts";

test("the first map names the label severity and the value critical", () => {
  const format = firstFormats["alertmanager"];
  expect(format).toBeDefined();
  const alert = (severity: string, fingerprint: string): Record<string, unknown> => ({
    status: "firing",
    labels: { severity },
    startsAt: "2026-11-20T08:00:00Z",
    fingerprint,
  });
  const result = format?.read({ version: "4", alerts: [alert("critical", "a"), alert("warning", "b")] });
  expect(result).not.toHaveProperty("reason");
  if (result === undefined || "reason" in result) {
    return;
  }
  expect(result.events.map((event) => event.urgent)).toEqual([true, false]);
});
