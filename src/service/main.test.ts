import { type ChildProcess, spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { connect } from "node:net";
import { join } from "node:path";
import { text } from "node:stream/consumers";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

// Its own folder, and so its own socket: a service may be running for Raycast.
const directory = mkdtempSync("/tmp/treadmill-");
let services: ChildProcess[];

beforeAll(() => {
  const start = () =>
    spawn(process.execPath, ["assets/service/service.js", directory], { env: { TMPDIR: directory }, stdio: "inherit" });
  services = [start(), start(), start()];
});
afterAll(() => services.forEach((service) => service.kill()));

async function ask(line: string): Promise<unknown> {
  const socket = connect(join(directory, "raycast-treadmill.sock"));
  socket.write(`${line}\n`);
  return JSON.parse(await text(socket));
}

test("the bundled service starts and answers", async () => {
  const answer = await vi.waitFor(() => ask('{"request":{"type":"peek"}}'), { timeout: 4000 });
  expect(answer).toEqual({ ok: false, error: "Not connected to a treadmill" });
  expect(await ask('{"request":{"type":"jump"}}')).toMatchObject({ ok: false });
});

test("only one service stays, however many start at once", async () => {
  await vi.waitFor(() => expect(services.filter(({ exitCode }) => exitCode === null)).toHaveLength(1), {
    timeout: 4000,
  });
  expect(await ask('{"request":{"type":"peek"}}')).toMatchObject({ ok: false });
});
