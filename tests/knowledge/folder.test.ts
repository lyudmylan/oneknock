// The source of the knowledge of the kind "folder". intents/work-item-101.md, checks 1, 2, 3, 4, 5, 6 and 10.
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, test } from "vitest";

import type { Channel, Message } from "../../src/core/channel.ts";
import { judgeEvent } from "../../src/core/judge.ts";
import type { ModelInput, ModelSetting } from "../../src/core/model.ts";
import { judgeResult } from "../../src/core/result.ts";
import { folderKnowledge } from "../../src/knowledge/folder.ts";
import { MemoryEventStore } from "../../src/store/memory.ts";

const example = join(dirname(fileURLToPath(import.meta.url)), "example");
const T = new Date("2026-11-20T08:00:00Z");

async function withFolder<T>(files: Record<string, string>, use: (folder: string) => Promise<T>): Promise<T> {
  const folder = await mkdtemp(join(tmpdir(), "oneknock-knowledge-"));
  try {
    for (const [path, text] of Object.entries(files)) {
      await mkdir(dirname(join(folder, path)), { recursive: true });
      await writeFile(join(folder, path), text, "utf8");
    }
    return await use(folder);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/** Judges one result with a model that records its input; gives the inputs and the messages. */
async function judgeOnce(
  knowledge: ModelSetting["knowledge"],
  store = new MemoryEventStore(),
): Promise<{ inputs: ModelInput[]; messages: Message[] }> {
  const inputs: ModelInput[] = [];
  const messages: Message[] = [];
  const channel: Channel = {
    async send(message: Message): Promise<"accepted"> {
      messages.push(message);
      return "accepted";
    },
  };
  const setting: ModelSetting = {
    model: {
      async judge(input) {
        inputs.push(input);
        return { confidence: 0.1, output: "o", cost: 0 };
      },
    },
    instruction: "Judge.",
    threshold: 0.7,
    timeLimitMs: 1000,
    knowledge,
  };
  const identity = `event-${Math.random()}`;
  await judgeEvent({ state: "open", identity, startTime: "s1", urgent: false }, [], channel, store, T);
  await judgeResult({ identity, startTime: "s1", inconclusive: false, text: "the result" }, channel, store, setting);
  return { inputs, messages };
}

test("the model gets each markdown file with its path and its text as it is", async () => {
  const concept = "---\ntype: service\nowner: [a, b]\nunknown_key: 1\n---\n\n# A\r\ntext  \n";
  const files = { "b.md": concept, "a/deep/c.md": "no front matter\n", "a/z.md": "Z" };
  await withFolder(files, async (folder) => {
    const { inputs } = await judgeOnce(folderKnowledge(folder, 10_000));
    expect(inputs).toHaveLength(1);
    expect(inputs[0]?.text).toBe("the result");
    expect(inputs[0]?.identity).toMatch(/^event-/);
    expect(inputs[0]?.startTime).toBe("s1");
    // Sorted by path; the front matter and the line ends stay.
    expect(inputs[0]?.knowledge).toEqual([
      { path: "a/deep/c.md", text: "no front matter\n" },
      { path: "a/z.md", text: "Z" },
      { path: "b.md", text: concept },
    ]);
  });
});

test("index.md, log.md and files that are not markdown are not read", async () => {
  const files = {
    "index.md": "root index",
    "log.md": "root log",
    "sub/index.md": "sub index",
    "sub/log.md": "sub log",
    "sub/readme.txt": "text",
    "sub/data.json": "{}",
    "sub/notes.md.bak": "bak",
    "sub/Upper.MD": "upper",
    "keep.md": "keep",
    "sub/keep-too.md": "keep too",
    "sub/my-index.md": "named like it",
  };
  await withFolder(files, async (folder) => {
    const read = await folderKnowledge(folder, 10_000).read();
    expect(read.map((file) => file.path)).toEqual(["keep.md", "sub/keep-too.md", "sub/my-index.md"]);
  });
});

test("a change of a file reaches the next judgement", async () => {
  await withFolder({ "a.md": "first" }, async (folder) => {
    const source = folderKnowledge(folder, 10_000);
    const store = new MemoryEventStore();
    const before = await judgeOnce(source, store);
    expect(before.inputs[0]?.knowledge).toEqual([{ path: "a.md", text: "first" }]);
    await writeFile(join(folder, "a.md"), "second", "utf8");
    await writeFile(join(folder, "b.md"), "added", "utf8");
    const after = await judgeOnce(source, store);
    expect(after.inputs[0]?.knowledge).toEqual([
      { path: "a.md", text: "second" },
      { path: "b.md", text: "added" },
    ]);
  });
});

test("a folder that cannot be read is a failure", async () => {
  await withFolder({ "a.md": "x" }, async (folder) => {
    const missing = join(folder, "absent");
    await expect(folderKnowledge(missing, 100).read()).rejects.toThrow("the folder of the knowledge cannot be read");
    const { inputs, messages } = await judgeOnce(folderKnowledge(missing, 100));
    expect(inputs).toHaveLength(0);
    expect(messages).toHaveLength(1);
    expect(messages[0]?.level).toBe("knock");
    expect(messages[0]?.rule).toBe(
      "the model gave no judgement: the knowledge was not read: the folder of the knowledge cannot be read",
    );
    // The error holds no path of the machine.
    expect(messages[0]?.rule).not.toContain(folder);
    // A path that is a file, and not a folder.
    await expect(folderKnowledge(join(folder, "a.md"), 100).read()).rejects.toThrow("cannot be read");
  });
});

test.skipIf(process.getuid?.() === 0)("a file that cannot be read is a failure", async () => {
  await withFolder({ "a.md": "x", "b.md": "y" }, async (folder) => {
    await chmod(join(folder, "b.md"), 0o000);
    await expect(folderKnowledge(folder, 100).read()).rejects.toThrow("a file of the knowledge cannot be read");
    const { inputs, messages } = await judgeOnce(folderKnowledge(folder, 100));
    expect(inputs).toHaveLength(0);
    expect(messages).toHaveLength(1);
    expect(messages[0]?.level).toBe("knock");
    expect(messages[0]?.rule).toBe(
      "the model gave no judgement: the knowledge was not read: a file of the knowledge cannot be read",
    );
    expect(messages[0]?.rule).not.toContain(folder);
  });
});

test("the limit is counted in bytes of all the texts, and no file is cut", async () => {
  await withFolder({ "a.md": "12345", "b.md": "é67" }, async (folder) => {
    // The sizes: 5 and 4 bytes.
    expect(await folderKnowledge(folder, 9).read()).toHaveLength(2);
    await expect(folderKnowledge(folder, 8).read()).rejects.toThrow("the knowledge is over its limit of 8 bytes");
  });
});

test("the example folder gives its two concepts", async () => {
  const read = await folderKnowledge(example, 10_000).read();
  expect(read.map((file) => file.path)).toEqual(["databases/orders-db.md", "payments-api.md"]);
  for (const file of read) {
    expect(file.text).toBe(await readFile(join(example, file.path), "utf8"));
    expect(file.text.startsWith("---\ntype: ")).toBe(true);
  }
});
