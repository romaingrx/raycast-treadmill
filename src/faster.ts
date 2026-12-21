import { kmh, run, treadmill } from "./helper";

export default () => run("Changing speed…", async () => `Treadmill at ${kmh((await treadmill("faster")).target ?? 0)}`);
