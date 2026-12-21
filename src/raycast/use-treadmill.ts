import { useEffect, useState } from "react";
import { showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import type { Request, Snapshot } from "../protocol/messages";
import { treadmill } from "./treadmill";
import { withWakeHint } from "./wake-hint";

export type Connection =
  { status: "connecting" } | { status: "connected"; snapshot: Snapshot } | { status: "failed"; message: string };

/** Follows the treadmill while the window is open. */
export function useTreadmill() {
  const [connection, setConnection] = useState<Connection>({ status: "connecting" });
  const [pending, setPending] = useState(0);

  useEffect(() => {
    let timer: NodeJS.Timeout;
    let closed = false;
    async function poll() {
      const next = await treadmill({ type: "status" }).then(
        (snapshot): Connection => ({ status: "connected", snapshot }),
        (error: Error): Connection => ({ status: "failed", message: error.message }),
      );
      if (closed) return;
      setConnection(next);
      timer = setTimeout(poll, 1000);
    }
    poll();
    return () => {
      closed = true;
      clearTimeout(timer);
    };
  }, []);

  async function send(request: Request, title: string) {
    setPending((count) => count + 1);
    const toast = await showToast({ style: Toast.Style.Animated, title });
    try {
      setConnection({ status: "connected", snapshot: await withWakeHint(toast, treadmill(request)) });
      await toast.hide();
    } catch (error) {
      await showFailureToast(error, { title: "Treadmill" });
    } finally {
      setPending((count) => count - 1);
    }
  }

  return { connection, busy: pending > 0, send };
}
