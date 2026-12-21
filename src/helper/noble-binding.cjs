// Takes the place of node-gyp-build, which looks for the native part of noble
// in a folder that the bundle does not have.
// eslint-disable-next-line @typescript-eslint/no-require-imports
module.exports = () => require("@stoprocent/noble/prebuilds/darwin-x64+arm64/node.napi.node");
