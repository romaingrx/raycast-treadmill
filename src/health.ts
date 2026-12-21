import { execFile } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { environment, open } from "@raycast/api";
import { HEALTH_FOLDER } from "./protocol/walks";
import { run } from "./raycast/run";

export default () =>
  run("Preparing the shortcut…", async () => {
    mkdirSync(HEALTH_FOLDER, { recursive: true });
    // Shortcuts only takes signed files, so the Mac signs it here.
    const shortcut = join(environment.supportPath, "Log Treadmill Walks.shortcut");
    const source = join(environment.assetsPath, "log-treadmill-walks.wflow");
    await promisify(execFile)("/usr/bin/shortcuts", [
      "sign",
      "--mode",
      "anyone",
      "--input",
      source,
      "--output",
      shortcut,
    ]);
    await open(shortcut);
    return "Add the shortcut, then run it on your iPhone";
  });
