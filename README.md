# Treadmill for Raycast

Control a Bluetooth treadmill or walking pad from [Raycast](https://raycast.com) on a Mac: start, stop, change speed and see live speed, time, distance and steps.

It uses the standard Bluetooth Fitness Machine Service (FTMS), so it should work with any treadmill that supports it. It is developed with a KingSmith WalkingPad Z3. The top speed is 6 km/h, also on faster treadmills. Older WalkingPads with KingSmith's own protocol (A1, C1, C2) are not supported.

## Install

You need Node.js.

```sh
git clone https://github.com/romaingrx/raycast-treadmill
cd raycast-treadmill
npm install
npm run dev
```

Stop `npm run dev` when the commands show in Raycast: they stay installed. On first use, macOS asks to let Raycast use Bluetooth.

## Commands

| Command                   | What it does                                                                                               |
| ------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Treadmill                 | Live stats, start, stop and speed presets                                                                  |
| Start Treadmill           | Starts the belt, at a speed if you give one                                                                |
| Pause Treadmill           | Stops the belt, and a start on the same day goes back to its speed                                         |
| Stop Treadmill            | Stops the belt                                                                                             |
| Treadmill Faster / Slower | Changes the speed by 0.5 km/h                                                                              |
| Set Treadmill Speed       | Sets the speed of the running belt                                                                         |
| Toggle Treadmill Sound    | Turns the beeps of a KingSmith pad on or off                                                               |
| Show Walking History      | Shows your steps against a daily goal and the walks of each day, copies all walks as CSV, and resets today |
| Set up Apple Health       | Adds the shortcut that logs your walks on the iPhone                                                       |
| Treadmill in Menu Bar     | Shows the speed while you walk                                                                             |

Give the ones you use most a hotkey in Raycast's settings.

## Good to know

- **Keep the remote or the safety key at hand.** Bluetooth can drop, and this is not a safety control.
- It uses the first treadmill it finds. Where there can be more than one, set yours in the extension's **Bluetooth Name** setting.
- A treadmill takes one connection at a time. Close its phone app first.
- The first command takes a few seconds to connect. A small service then keeps the connection. It leaves two minutes after a stop, or an hour after a pause, and tries to keep the treadmill awake until then.
- The numbers in **Treadmill** are for today, and add up over all pauses and stops. What you walk without Raycast connected counts too, if it connects before the treadmill starts a new session.
- To stay connected, open **Treadmill in Menu Bar** once and turn on **Keep Connected** in its settings. The phone app cannot connect then. A treadmill that sleeps may switch its Bluetooth off: wake it with the remote, and it connects again within a minute or so.

## Apple Health

A Mac cannot write to Apple Health, so a shortcut on the iPhone does it. You need iCloud Drive, and iCloud sync turned on in the Shortcuts app on both devices.

1. Run **Set up Apple Health** in Raycast, and add the shortcut that opens.
2. On the iPhone, run **Log Treadmill Walks** once, and allow what it asks for.
3. To log walks without a tap, make a personal automation in Shortcuts on the iPhone, such as **Time of Day**. Let it run **Log Treadmill Walks** immediately.

Each walk goes to the `Treadmill` folder of Shortcuts in iCloud Drive about a minute after it ends. The shortcut logs a workout and the steps, then deletes the file. To stop this, delete that folder.

## How it works

The Bluetooth side knows nothing about Raycast, and the Raycast side knows nothing about Bluetooth. A lint rule keeps it that way.

| Folder          | What it does                                                              |
| --------------- | ------------------------------------------------------------------------- |
| `src/*.ts(x)`   | One file for each Raycast command                                         |
| `src/raycast/`  | What the commands share: messages on screen, and starting the service     |
| `src/protocol/` | The typed messages between the two sides, sent as JSON over a Unix socket |
| `src/service/`  | A background process that holds the Bluetooth connection                  |

In the service, `connection.ts` keeps the treadmill connected, `belt.ts` moves the belt and makes sure that a stop holds, and `controller.ts` carries out the requests with `actions.ts`. `record.ts` keeps the walks, and `health.ts` hands them to the iPhone. `kingsmith/` covers what KingSmith pads do their own way.

[ftms-treadmill](https://www.npmjs.com/package/ftms-treadmill) speaks FTMS and raises the speed in small steps. [noble](https://www.npmjs.com/package/@stoprocent/noble) gives it the Bluetooth of the Mac.

To add an action to the window, the menu bar and the commands:

1. Describe it as a `TreadmillAction` in a file of its own, such as `src/pause.ts`.
2. Add it to the list in `src/actions.ts`, and as a command to `package.json`, which Raycast needs.
3. Only if the service cannot do it yet, add its request to `src/protocol/messages.ts`, and what it does to `src/service/actions.ts`. The types check that no request is without an action.

`npm test` runs the service against a simulated pad that refuses commands and drops connections. Thanks to [walkingpad-controller](https://github.com/mcdax/walkingpad-controller) for its notes on KingSmith pads.
