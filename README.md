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

| Command                   | What it does                                 |
| ------------------------- | -------------------------------------------- |
| Treadmill                 | Live stats, start, stop and speed presets    |
| Start Treadmill           | Starts the belt, at a speed if you give one  |
| Stop Treadmill            | Stops the belt                               |
| Treadmill Faster / Slower | Changes the speed by 0.5 km/h                |
| Set Treadmill Speed       | Sets the speed of the running belt           |
| Toggle Treadmill Sound    | Turns the beeps of a KingSmith pad on or off |
| Treadmill in Menu Bar     | Shows the speed while you walk               |

Give the ones you use most a hotkey in Raycast's settings.

## Good to know

- **Keep the remote or the safety key at hand.** Bluetooth can drop, and this is not a safety control.
- It uses the first treadmill it finds. Where there can be more than one, set yours in the extension's **Bluetooth Name** setting.
- A treadmill takes one connection at a time. Close its phone app first.
- The first command takes a few seconds to connect. A small helper then keeps the connection, and leaves two minutes after the belt has stopped.

## How it works

The Raycast commands in `src/` talk to a small helper, `src/helper/`, that holds the Bluetooth connection. They exchange JSON over a Unix socket, as described in `src/shared/protocol.ts`.

- [ftms-treadmill](https://www.npmjs.com/package/ftms-treadmill) speaks FTMS and raises the speed in small steps.
- [noble](https://www.npmjs.com/package/@stoprocent/noble) gives it the Bluetooth of the Mac.
- `kingsmith.ts` covers what KingSmith pads do their own way, such as counting steps and refusing a speed before the belt moves.
- `controller.ts` makes sure that a stop holds: it tries until the belt stands still, also when the pad refuses at first.

`npm test` checks this against a simulated pad that refuses commands and drops connections. Thanks to [walkingpad-controller](https://github.com/mcdax/walkingpad-controller) for its notes on KingSmith pads.
