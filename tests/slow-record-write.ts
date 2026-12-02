// A preload for the test of the process: the write of the recording channel does not end. The wait is a
// timer and not a blocked thread, so the process can still exit when its stop gives up the wait.

import fsPromises from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";

fsPromises.appendFile = () => new Promise<void>(() => {});
syncBuiltinESMExports();
