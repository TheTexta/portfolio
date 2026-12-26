import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import {
  offlineEnvironment,
  offlineLayout,
} from "../../scripts/build-offline.mjs";

it("prepares disposable local fonts without changing production source", async () => {
  const source = await readFile(
    new URL("../../app/layout.tsx", import.meta.url),
    "utf8",
  );
  const output = offlineLayout(source);
  expect(output).not.toContain("next/font/google");
  expect(output).toContain('variable: "--font-newsreader"');
  expect(output).toContain('variable: "--font-instrument-serif"');
  expect(output).toContain(
    'src: "./fonts/RedHatText-Italic-VariableFont_wght.ttf"',
  );
  expect(source).toContain("next/font/google");
  expect(() => offlineLayout("changed layout")).toThrow("needs review");
});

it("does not pass application settings, credentials or inherited Node hooks to the build", () => {
  const env = offlineEnvironment(
    {
      PATH: "/bin",
      SUPABASE_SERVICE_ROLE_KEY: "private",
      NEXT_PUBLIC_SUPABASE_URL: "https://private.invalid",
      NODE_OPTIONS: "--trace-warnings",
    },
    "/local/guard.mjs",
  );
  expect(env).toEqual({
    PATH: "/bin",
    NODE_ENV: "production",
    NEXT_TELEMETRY_DISABLED: "1",
    NODE_OPTIONS: '--import "/local/guard.mjs"',
  });
});

it("blocks Node HTTP, socket and fetch calls before they can contact any service", () => {
  const guard = fileURLToPath(
    new URL("../../scripts/offline-network-guard.mjs", import.meta.url),
  );
  const result = spawnSync(
    process.execPath,
    [
      "-e",
      `
    const assert = require("node:assert/strict");
    for (const attempt of [
      () => fetch("https://example.invalid"),
      () => require("node:https").get("https://example.invalid"),
      () => require("node:http").request("http://example.invalid"),
      () => require("node:net").connect(80, "example.invalid"),
      () => require("node:tls").connect(443, "example.invalid"),
      () => require("node:http2").connect("https://example.invalid"),
    ]) assert.throws(attempt, /Network disabled/);
  `,
    ],
    { encoding: "utf8", env: offlineEnvironment(process.env, guard) },
  );
  expect(result.status, result.stderr).toBe(0);
});

it.each([
  ["pool_entry-[turbopack-node]_transforms_postcss_ts_test.js", "1", true],
  ["pool_entry-[turbopack-node]_transforms_postcss_ts_test.js", "0", false],
  ["other.js", "1", false],
] as const)(
  "limits loopback IPC for %s with opt-in %s",
  (entry, enabled, allowed) => {
    const guard = fileURLToPath(
      new URL("../../scripts/offline-network-guard.mjs", import.meta.url),
    );
    const result = spawnSync(
      process.execPath,
      [
        "-e",
        `
      const assert = require("node:assert/strict");
      const net = require("node:net");
      const server = net.createServer(socket => socket.end("local"));
      server.listen(0, "127.0.0.1", async () => {
        const port = server.address().port;
        process.argv[2] = String(port);
        await import(process.env.GUARD);
        assert.throws(() => net.createConnection({host:"127.0.0.1", port:port+1}), /Network disabled/);
        assert.throws(() => net.createConnection({host:"example.invalid", port}), /Network disabled/);
        assert.throws(() => net.connect(port, "127.0.0.1"), /Network disabled/);
        const open = () => net.createConnection({host:"127.0.0.1", port});
        if (!${allowed}) {
          assert.throws(open, /Network disabled/);
          server.close();
          return;
        }
        const client = open();
        let body = "";
        for await (const data of client) body += data;
        assert.equal(body, "local");
        server.close();
      });
      `,
        entry,
      ],
      {
        encoding: "utf8",
        timeout: 5000,
        env: {
          NODE_ENV: "test",
          GUARD: guard,
          PORTFOLIO_TURBOPACK_IPC: enabled,
        },
      },
    );
    expect(result.status, result.stderr).toBe(0);
  },
);
