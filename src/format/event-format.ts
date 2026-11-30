// The interface of an event format. A format sits outside the core: it reads the body of one call of a
// detector and gives the events of that call, each with the four values that the core needs.

import type { Event } from "../core/event.ts";

/** An item of a call that the format cannot read: its position in the list, from 1, and the reason. */
export interface FaultyItem {
  position: number;
  reason: string;
}

/** What a format reads from a call that is in its format. */
export interface FormatResult {
  events: Event[];
  faulty: FaultyItem[];
}

/** What a format gives for a call that is not in its format: the reason, as text that holds no value of the body. */
export interface NotInFormat {
  reason: string;
}

/** A format reads a body after the JSON parse. For a call that is not in the format it gives the reason. */
export interface EventFormat {
  read(body: unknown): FormatResult | NotInFormat;
}
