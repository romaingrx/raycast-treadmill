import { showHUD, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

/** Runs a command that has no window, and says how it went. */
export async function run(title: string, work: (toast: Toast) => Promise<string>): Promise<void> {
  const toast = await showToast({ style: Toast.Style.Animated, title });
  try {
    await showHUD(await work(toast));
  } catch (error) {
    await showFailureToast(error, { title: "Treadmill" });
  }
}
