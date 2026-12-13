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
