// Takes the place of node-gyp-build in the bundle: the build puts noble's
// native part next to it.
import { createRequire } from "node:module";

export default (): unknown => createRequire(__filename)("./noble.node");
