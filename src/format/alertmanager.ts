// The event format of Alertmanager: one call holds a group of alerts, and each alert is one event.

import type { Event } from "../core/event.ts";
import type { EventFormat, FaultyItem } from "./event-format.ts";

/** The label and the value that mean urgent. */
export interface AlertmanagerOptions {
  urgentLabel: string;
  urgentValue: string;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readText(item: Record<string, unknown>, name: string): string | undefined {
  const value = item[name];
  return typeof value === "string" && value !== "" ? value : undefined;
}

/** Reads one alert. Returns the event, or the reason that the alert is faulty. */
function readAlert(item: unknown, options: AlertmanagerOptions): Event | string {
  if (!isObject(item)) {
    return "the alert is no object";
  }
  const status = item["status"];
  if (status !== "firing" && status !== "resolved") {
    return 'the value status must be "firing" or "resolved"';
  }
  const identity = readText(item, "fingerprint");
  if (identity === undefined) {
    return "the value fingerprint must be text that is not empty";
  }
  const startTime = readText(item, "startsAt");
  if (startTime === undefined) {
    return "the value startsAt must be text that is not empty";
  }
  const labels = item["labels"];
  if (!isObject(labels)) {
    return "the value labels must be an object";
  }
  const urgent = Object.hasOwn(labels, options.urgentLabel) && labels[options.urgentLabel] === options.urgentValue;
  return { state: status === "firing" ? "open" : "closed", identity, startTime, urgent };
}

/** Makes the format of Alertmanager (version 4 of its call) with the label and the value for urgent. */
export function alertmanagerFormat(options: AlertmanagerOptions): EventFormat {
  return {
    read(body) {
      if (!isObject(body)) {
        return { reason: "the body is no object" };
      }
      if (body["version"] !== "4") {
        return { reason: 'the value version must be "4"' };
      }
      if (!Array.isArray(body["alerts"])) {
        return { reason: "the value alerts must be a list" };
      }
      const events: Event[] = [];
      const faulty: FaultyItem[] = [];
      for (const [index, item] of (body["alerts"] as unknown[]).entries()) {
        const read = readAlert(item, options);
        if (typeof read === "string") {
          faulty.push({ position: index + 1, reason: read });
        } else {
          events.push(read);
        }
      }
      return { events, faulty };
    },
  };
}
