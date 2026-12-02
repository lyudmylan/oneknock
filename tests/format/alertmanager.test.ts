// The event format of Alertmanager. intents/alertmanager-format.md, checks 1 to 5.
import { expect, test } from "vitest";

import { alertmanagerFormat } from "../../src/format/alertmanager.ts";

const format = alertmanagerFormat({ urgentLabel: "severity", urgentValue: "critical" });

function alert(values: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    status: "firing",
    labels: { alertname: "Down", severity: "critical" },
    annotations: {},
    startsAt: "2026-11-20T08:00:00Z",
    endsAt: "0001-01-01T00:00:00Z",
    generatorURL: "http://example.invalid/graph",
    fingerprint: "abc123",
    ...values,
  };
}

function call(alerts: unknown): Record<string, unknown> {
  return { version: "4", status: "firing", receiver: "oneknock", alerts };
}

// check 1
test("a group gives one event for each of its alerts", () => {
  const result = format.read(
    call([
      alert(),
      alert({
        status: "resolved",
        labels: { severity: "warning" },
        fingerprint: "def456",
        startsAt: "2026-11-20T09:00:00Z",
      }),
    ]),
  );
  expect(result).toEqual({
    events: [
      { state: "open", identity: "abc123", startTime: "2026-11-20T08:00:00Z", urgent: true },
      { state: "closed", identity: "def456", startTime: "2026-11-20T09:00:00Z", urgent: false },
    ],
    faulty: [],
  });
});

// check 2
test("the label and the value of the options decide urgent", () => {
  const priority = alertmanagerFormat({ urgentLabel: "priority", urgentValue: "p1" });
  const result = priority.read(
    call([
      alert({ labels: { priority: "p1" } }),
      alert({ labels: { severity: "critical" }, fingerprint: "other" }),
    ]),
  );
  expect(result).not.toHaveProperty("reason");
  if ("reason" in result) {
    return;
  }
  expect(result.events.map((event) => event.urgent)).toEqual([true, false]);
});

// check 3
test("a call that is not in the format gives an error", () => {
  const bodies: unknown[] = [
    [],
    "text",
    { alerts: [] },
    { version: "3", alerts: [] },
    { version: "4" },
    { version: "4", alerts: {} },
  ];
  for (const body of bodies) {
    const result = format.read(body);
    expect(result).toEqual({ reason: expect.stringMatching(/\S/) });
    expect(result).not.toHaveProperty("events");
  }
  // The reason holds no value of the body.
  const secret = "secret-value-123";
  expect(JSON.stringify(format.read({ version: secret, alerts: [] }))).not.toContain(secret);
  expect(JSON.stringify(format.read({ version: "4", alerts: secret }))).not.toContain(secret);
});

// intents/work-item-76.md, check 3
test("a call whose alerts is no list gets the reason that names the value", () => {
  for (const alerts of [{}, "text", 5, null]) {
    expect(format.read(call(alerts))).toEqual({ reason: "the value alerts must be a list" });
  }
});

// check 4
test("a faulty alert does not stop the other alerts", () => {
  const faultyItems: unknown[] = [
    "text",
    null,
    alert({ status: "unknown" }),
    alert({ status: undefined }),
    alert({ fingerprint: undefined }),
    alert({ fingerprint: "" }),
    alert({ fingerprint: 7 }),
    alert({ startsAt: undefined }),
    alert({ startsAt: "" }),
    alert({ startsAt: 7 }),
    alert({ labels: undefined }),
    alert({ labels: [] }),
    alert({ labels: "severity" }),
  ];
  for (const faulty of faultyItems) {
    const result = format.read(call([alert(), faulty]));
    expect(result).not.toHaveProperty("reason");
    if ("reason" in result) {
      continue;
    }
    expect(result.events).toEqual([
      { state: "open", identity: "abc123", startTime: "2026-11-20T08:00:00Z", urgent: true },
    ]);
    expect(result.faulty).toHaveLength(1);
    expect(result.faulty[0]?.position).toBe(2);
    expect(result.faulty[0]?.reason).not.toBe("");
  }
});

// check 5
test("a call with an empty list gives no event", () => {
  expect(format.read(call([]))).toEqual({ events: [], faulty: [] });
});
