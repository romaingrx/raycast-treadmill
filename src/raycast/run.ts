import { showHUD, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

/** Runs a command that has no window, and says how it went. */
export async function run(title: string, work: () => Promise<string>): Promise<void> {
  await showToast({ style: Toast.Style.Animated, title });
  try {
    await showHUD(await work());
  } catch (error) {
    await showFailureToast(error, { title: "Treadmill" });
  }
}
