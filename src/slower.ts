import { changeSpeed } from "./raycast/run";
import { STEP } from "./raycast/speed";

export default () => changeSpeed(() => ({ type: "changeSpeed", delta: -STEP }));
