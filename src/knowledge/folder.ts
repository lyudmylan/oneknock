// The source of the knowledge of the kind "folder": Markdown files in a folder, read again at each call.
// It reads no key of the front matter and checks no rule of the format; the text goes on as it is.

import { readdir, readFile, stat } from "node:fs/promises";
import { join, relative, sep } from "node:path";

import type { KnowledgeFile, KnowledgeSource } from "../core/model.ts";

/** The names that the format reserves, at each level of the folder. */
const RESERVED = ["index.md", "log.md"];

class OverLimit extends Error {}

/** Gives the source of a folder with a limit for the size of all its texts, in bytes. */
export function folderKnowledge(folder: string, limitBytes: number): KnowledgeSource {
  const over = (): Error => new OverLimit(`the knowledge is over its limit of ${limitBytes} bytes`);
  return {
    async read(): Promise<KnowledgeFile[]> {
      let names: string[];
      try {
        const entries = await readdir(folder, { recursive: true, withFileTypes: true });
        names = entries
          .filter((entry) => entry.isFile() && entry.name.endsWith(".md") && !RESERVED.includes(entry.name))
          .map((entry) => join(entry.parentPath, entry.name));
      } catch {
        throw new Error("the folder of the knowledge cannot be read");
      }
      // The path has "/" on each platform, and the order is the same on each machine.
      const files = names
        .map((name) => ({ name, path: relative(folder, name).split(sep).join("/") }))
        .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
      try {
        // The sizes first, so a folder over its limit is not read into memory.
        let size = 0;
        for (const file of files) {
          size += (await stat(file.name)).size;
          if (size > limitBytes) {
            throw over();
          }
        }
        const result: KnowledgeFile[] = [];
        let total = 0;
        for (const file of files) {
          const text = await readFile(file.name, "utf8");
          total += Buffer.byteLength(text, "utf8");
          if (total > limitBytes) {
            throw over();
          }
          result.push({ path: file.path, text });
        }
        return result;
      } catch (error) {
        if (error instanceof OverLimit) {
          throw error;
        }
        throw new Error("a file of the knowledge cannot be read");
      }
    },
  };
}
