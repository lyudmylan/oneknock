// The hooks of Claude Code: this format reads the body of one call of a hook. It sits outside the core.

/** A call of a hook, read to the values that oneknock needs. */
export type HookCall =
  | { kind: "prompt"; sessionId: string; prompt: string }
  | { kind: "tool"; sessionId: string; call: string; output: string }
  | { kind: "stop"; sessionId: string; text: string };

/** The reason why a body is not a call of one of the four hooks. It holds no value of the body. */
export interface NotAHook {
  reason: string;
}

function asText(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }
  return JSON.stringify(value) ?? "";
}

/** Reads a body after the JSON parse: the kind comes from `hook_event_name`. */
export function readHook(body: unknown): HookCall | NotAHook {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { reason: "the body must be a JSON object" };
  }
  const values = body as Record<string, unknown>;
  const name = values["hook_event_name"];
  if (typeof name !== "string") {
    return { reason: "the value hook_event_name is missing" };
  }
  const sessionId = values["session_id"];
  if (typeof sessionId !== "string" || sessionId === "") {
    return { reason: "the value session_id must be text that is not empty" };
  }
  if (name === "UserPromptSubmit") {
    const prompt = values["prompt"];
    if (typeof prompt !== "string") {
      return { reason: "the value prompt must be text" };
    }
    return { kind: "prompt", sessionId, prompt };
  }
  if (name === "PostToolUse" || name === "PostToolUseFailure") {
    const tool = values["tool_name"];
    if (typeof tool !== "string" || tool === "") {
      return { reason: "the value tool_name must be text that is not empty" };
    }
    const input = values["tool_input"];
    const call = input === undefined ? tool : `${tool} ${asText(input)}`;
    const out = values[name === "PostToolUse" ? "tool_response" : "error"];
    return { kind: "tool", sessionId, call, output: out === undefined ? "" : asText(out) };
  }
  if (name === "Stop") {
    const text = values["last_assistant_message"];
    if (typeof text !== "string") {
      return { reason: "the value last_assistant_message must be text" };
    }
    return { kind: "stop", sessionId, text };
  }
  return { reason: "the value hook_event_name is not one of the four hooks that oneknock accepts" };
}
