// A preload for the test of the process: the write of the recording channel does not end. The wait is a
// timer and not a blocked thread, so the process can still exit when its stop gives up the wait.

import fsPromises from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";

// The line on the error output tells the test that a write began, so the test needs no fixed wait.
fsPromises.open = (() => {
  process.stderr.write("slow-record-write: blocked\n");
  return new Promise<never>(() => {});
}) as unknown as typeof fsPromises.open;
syncBuiltinESMExports();
