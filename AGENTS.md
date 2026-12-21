# Treadmill for Raycast

Read [DEVELOPMENT.md](DEVELOPMENT.md) for the folders, the commands, and how to add an action.

## Safety

- NEVER start or speed up a real belt without the person's OK and the person off it. Do not install, or end the service, while the belt moves.
- A stop overrides everything else, and only succeeds once the belt stands for sure. Nothing may block it: catch errors from files and logging around it.

## Patterns

- `src/service/` and `src/protocol/` never import Raycast. The commands never import `src/service/`, `ftms-treadmill` or `noble`. They only talk through `src/protocol/messages.ts`.
- One file, one responsibility. An action is one `TreadmillAction` in its own file: never add a special case for it to the window or the menu bar.
- What only KingSmith pads do belongs in `src/service/kingsmith/`.
- Parse everything from outside (socket, files, Bluetooth) with zod or an own parser, then trust the types. No `any`, and no casts.
- Classes get what they need through the constructor, so that tests can use a simulated pad.
- Use the standard library or a package we have before writing code. Leave out what nobody needs yet.
- Comment only a reason that the code cannot show. Write simple US English.

## Before you finish

- Run `npm test`, `npm run typecheck` and `npm run lint`.
- `npm test` rebuilds the service, but plain `vitest` and `ray develop` use the old one.
- For a bug on a real pad, first make the simulated pad in `src/service/controller.test.ts` do the same, and see the test fail.
- Use conventional commits, such as `fix: ...`.
