# Treadmill for Raycast

Control a Bluetooth treadmill or walking pad from [Raycast](https://raycast.com) on a Mac, and keep your steps per day.

It works with treadmills that support the Bluetooth Fitness Machine Service (FTMS), up to 6 km/h. It is tested with a KingSmith WalkingPad Z3. Older WalkingPads (A1, C1, C2) are not supported.

> **Keep the remote or the safety key at hand.** Bluetooth can drop, and this is not a safety control.

## Install

You need Node.js.

```sh
git clone https://github.com/romaingrx/raycast-treadmill
cd raycast-treadmill
npm install
npm run dev
```

Stop `npm run dev` when the commands show in Raycast: they stay installed. Close the phone app of the treadmill, as it takes one connection at a time.

## Commands

| Command                              | What it does                                                  |
| ------------------------------------ | ------------------------------------------------------------- |
| Treadmill                            | Shows live stats, and controls the belt                       |
| Start / Pause / Stop Treadmill       | A start after a pause on the same day goes back to its speed  |
| Treadmill Faster / Slower, Set Speed | Changes the speed of the running belt                         |
| Toggle Treadmill Sound               | Turns the beeps of a KingSmith pad on or off                  |
| Show Walking History                 | Shows your steps against a daily goal, and exports your walks |
| Set up Apple Health                  | Logs your walks on the iPhone, see below                      |
| Treadmill in Menu Bar                | Shows the speed, and can keep the treadmill connected         |

## When the treadmill sleeps

A WalkingPad turns its Bluetooth off about 20 minutes after a pause, and only its remote or its power button wakes it. Raycast then connects by itself while the **Treadmill** window is open, or within about a minute with **Keep Connected** in the settings of the menu bar command. Your steps and your speed are kept.

## Apple Health

You need iCloud Drive, and iCloud sync in the Shortcuts app on both devices.

1. Run **Set up Apple Health** in Raycast, and add the shortcut that opens.
2. On the iPhone, run **Log Treadmill Walks** once, and allow what it asks for.
3. To log walks without a tap, let a personal automation in Shortcuts run it every day.

## Contribute

See [DEVELOPMENT.md](DEVELOPMENT.md).
