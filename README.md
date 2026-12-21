# Treadmill for Raycast

Control a Bluetooth treadmill or walking pad from [Raycast](https://raycast.com) on a Mac: start, stop, change speed and see live speed, time, distance and steps.

It uses the standard Bluetooth Fitness Machine Service (FTMS), so it should work with any treadmill that supports it. It is developed with a KingSmith WalkingPad Z3. Older WalkingPads with KingSmith's own protocol (A1, C1, C2) are not supported.

## Install

You need Node.js and Apple's Command Line Tools (`xcode-select --install`).

```sh
git clone https://github.com/romaingrx/raycast-treadmill
cd raycast-treadmill
npm install
npm run dev
```

Stop `npm run dev` when the commands show in Raycast: they stay installed. On first use, macOS asks to let Raycast use Bluetooth.

## Commands

| Command                   | What it does                                |
| ------------------------- | ------------------------------------------- |
| Treadmill                 | Live stats, start, stop and speed presets   |
| Start Treadmill           | Starts the belt, at a speed if you give one |
| Stop Treadmill            | Stops the belt                              |
| Treadmill Faster / Slower | Changes the speed by 0.5 km/h               |
| Set Treadmill Speed       | Sets the speed of the running belt          |
| Treadmill in Menu Bar     | Shows the speed while you walk              |

Give the ones you use most a hotkey in Raycast's settings.

## Good to know

- **Keep the remote or the safety key at hand.** Bluetooth can drop, and this is not a safety control.
- It uses the first treadmill it finds. Where there can be more than one, set yours in the extension's **Bluetooth Name** setting.
- A treadmill takes one connection at a time. Close its phone app first.
- The first command takes a few seconds to connect. A small helper then keeps the connection, and leaves two minutes after the belt has stopped.

## How it works

`helper/` is a small Swift program that holds the Bluetooth connection and listens on a Unix socket. The Raycast commands in `src/` send it one line, such as `speed 3.5`, and get JSON back. `npm test` checks how it reads the treadmill's data, and that a stop holds against a simulated treadmill that refuses commands.
