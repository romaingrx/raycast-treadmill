# Development

```sh
npm install
npm run dev        # builds the service, installs the extension, and reloads it on changes
npm test           # runs the service against a simulated pad
npm run typecheck
npm run lint       # npm run fix-lint corrects the format
```

`npm run dev` does not rebuild the service when it changes. Run it again, and end the old service: `pkill -f assets/service/service.js`. Only do that while the belt stands.

**Stay off the belt when you try changes on a real treadmill, and keep the remote at hand.** The simulated pad in `controller.test.ts` refuses commands and drops connections as a real one does, so start there.

## How it works

The Bluetooth side knows nothing about Raycast, and the Raycast side knows nothing about Bluetooth. A lint rule keeps it that way.

| Folder          | What it does                                                              |
| --------------- | ------------------------------------------------------------------------- |
| `src/*.ts(x)`   | One file for each Raycast command, and the list of actions                |
| `src/raycast/`  | What the commands share                                                   |
| `src/protocol/` | The typed messages between the two sides, sent as JSON over a Unix socket |
| `src/service/`  | A background process that holds the Bluetooth connection                  |

In the service:

- `connection.ts` keeps the treadmill connected.
- `belt.ts` moves the belt, and makes sure that a stop holds.
- `controller.ts` carries out the requests, with one entry for each in `actions.ts`.
- `record.ts` keeps the walks, and `health.ts` puts them in iCloud for the iPhone.
- `kingsmith/` covers what KingSmith pads do their own way.

The first command starts the service. It leaves two minutes after a stop, or 20 minutes after a pause, when a WalkingPad goes to sleep. Its log is `service.log` in `~/Library/Application Support/com.raycast.macos/extensions/treadmill/`.

A Mac cannot write to Apple Health. So each walk goes as a file to the `Treadmill` folder of Shortcuts in iCloud Drive, about a minute after it ends. The shortcut on the iPhone logs it, then deletes the file.

## Add an action

1. Describe it as a `TreadmillAction` in a file of its own, such as `src/pause.ts`.
2. Add it to the list in `src/actions.ts`, and as a command to `package.json`, which Raycast needs. The window and the menu bar then show it.
3. Only if the service cannot do it yet, add its request to `src/protocol/messages.ts`, and what it does to `src/service/actions.ts`. The types check that no request is without an action.

## Thanks

- [ftms-treadmill](https://www.npmjs.com/package/ftms-treadmill) speaks FTMS, and raises the speed in small steps.
- [noble](https://www.npmjs.com/package/@stoprocent/noble) gives it the Bluetooth of the Mac.
- [walkingpad-controller](https://github.com/mcdax/walkingpad-controller) has the notes on KingSmith pads.
