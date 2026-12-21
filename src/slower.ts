import { changeSpeed } from "./lib/run";
import { STEP } from "./lib/speed";

export default () => changeSpeed(() => ({ type: "changeSpeed", delta: -STEP }));
