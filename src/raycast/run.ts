import { showHUD, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import type { Request } from "../protocol/messages";
import { treadmill } from "./treadmill";
import { formatSpeed } from "./speed";

/** Runs a command that has no window, and says how it went. */
export async function run(title: string, work: () => Promise<string>): Promise<void> {
  await showToast({ style: Toast.Style.Animated, title });
  try {
    await showHUD(await work());
  } catch (error) {
    await showFailureToast(error, { title: "Treadmill" });
  }
}

export const changeSpeed = (request: () => Request): Promise<void> =>
  run("Changing speed…", async () => {
    const { target, speed } = await treadmill(request());
    return `Treadmill at ${formatSpeed(target ?? speed)}`;
  });
