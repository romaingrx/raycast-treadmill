import type { TreadmillAction } from "./raycast/action";
import { faster } from "./faster";
import { pause } from "./pause";
import { slower } from "./slower";
import { start } from "./start";
import { stop } from "./stop";
import { toggleSound } from "./toggle-sound";

/** In the order of the window, where Enter does the first one that is available. */
export const ACTIONS: readonly TreadmillAction[] = [start, stop, pause, faster, slower, toggleSound];
