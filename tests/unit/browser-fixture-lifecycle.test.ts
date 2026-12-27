import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import {
  access,
  cp,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { createServer as createHttpServer } from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const root = fileURLToPath(new URL("../../", import.meta.url));
const shutdownTimeout = 15_000;

async function availablePort() {
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw Error("Missing port");
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  return address.port;
}

async function makeRoot(lineEnding?: "\n" | "\r\n") {
  const dir = await realpath(
    await mkdtemp(join(tmpdir(), "browser-fixture-lifecycle-")),
  );
  for (const path of [
    "scripts/tests",
    "tests/fixtures",
    "app",
    "lib",
    "types",
    "public",
  ])
    await mkdir(join(dir, path), { recursive: true });
  for (const path of [
    "scripts/tests/start-browser-fixture.mts",
    "scripts/build-offline.mjs",
    "playwright.config.ts",
  ])
    await cp(join(root, path), join(dir, path));
  if (lineEnding) {
    const script = join(dir, "scripts/tests/start-browser-fixture.mts");
    const source = (await readFile(script, "utf8")).replace(/\r\n/g, "\n");
    await writeFile(script, source.replace(/\n/g, lineEnding));
  }
  await symlink(join(root, "node_modules"), join(dir, "node_modules"), "dir");
  for (const [path, content] of Object.entries({
    "app/layout.js":
      "export default function Layout({children}) { return <html><body>{children}</body></html> }",
    "app/page.js":
      "export default function Page() { return <p>Fixture ready</p> }",
    "next.config.ts":
      "const nextConfig: NextConfig = {};\nexport default nextConfig;",
    "package.json": JSON.stringify({
      private: true,
      scripts: { "nepobabies:stage": "node --version" },
    }),
    "package-lock.json": "{}",
    "tsconfig.json": "{}",
    "postcss.config.mjs": "export default {};",
    "mdx-components.tsx": "",
    "proxy.ts": "export function proxy() {}",
    "tests/fixtures/photo-graph-keyboard-page.tsx": "",
    "tests/fixtures/animated-text-page.tsx": "",
    "tests/fixtures/photo-comparison-page.tsx": "",
  }))
    await writeFile(join(dir, path), content);
  return dir;
}

function run(dir: string, port: number, args: string[]) {
  const child = spawn(process.execPath, args, {
    cwd: dir,
    detached: true,
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      NODE_ENV: "test",
      PORTFOLIO_TEST_PORT: String(port),
      NEXT_TELEMETRY_DISABLED: "1",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  child.stdout.on("data", (chunk) => (output += chunk));
  child.stderr.on("data", (chunk) => (output += chunk));
  const exit = once(child, "close");
  return { child, exit, output: () => output };
}

async function waitFor<T>(
  check: (remaining: number) => Promise<T | undefined>,
  timeout: number,
) {
  const deadline = Date.now() + timeout;
  let remaining: number;
  while ((remaining = deadline - Date.now()) > 0) {
    const result = await check(remaining);
    if (result !== undefined) return result;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw Error("Timed out waiting for fixture lifecycle");
}

async function finish(child: ChildProcess, exit: Promise<unknown[]>) {
  try {
    return await Promise.race([
      exit,
      new Promise<never>((_, reject) => {
        const timer = setTimeout(
          () => reject(Error("Shutdown timed out")),
          shutdownTimeout,
        );
        timer.unref();
      }),
    ]);
  } finally {
    if (child.exitCode === null && child.signalCode === null && child.pid)
      process.kill(-child.pid, "SIGKILL");
  }
}

async function expectPortReleased(port: number) {
  const server = createServer();
  try {
    server.listen(port, "127.0.0.1");
    await once(server, "listening");
  } finally {
    if (server.listening)
      await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

async function waitForServer(port: number, timeout = 120_000) {
  return waitFor(async (remaining) => {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/`, {
        signal: AbortSignal.timeout(Math.min(remaining, 10_000)),
      });
      await response.body?.cancel();
      if (response.status === 200) return true;
    } catch {}
  }, timeout);
}

function stopGroup(pid: number) {
  try {
    process.kill(-pid, "SIGKILL");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
  }
}

it("times out readiness polling when a server stalls", async () => {
  let requests = 0;
  const server = createHttpServer(() => {
    requests++;
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw Error("Missing port");
    await expect(
      Promise.race([
        waitForServer(address.port, 200),
        new Promise<never>((_, reject) => {
          const timer = setTimeout(
            () => reject(Error("Readiness hung")),
            3_000,
          );
          timer.unref();
        }),
      ]),
    ).rejects.toThrow("Timed out waiting for fixture lifecycle");
    expect(requests).toBeGreaterThan(0);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}, 5_000);

it.skipIf(process.platform === "win32").each([
  ["LF", "\n"],
  ["CRLF", "\r\n"],
] as const)(
  "removes the fixture when interrupted during directory creation (%s)",
  async (_name, lineEnding) => {
    const dir = await makeRoot(lineEnding);
    const port = await availablePort();
    let processUnderTest: ReturnType<typeof run> | undefined;
    try {
      const script = join(dir, "scripts/tests/start-browser-fixture.mts");
      const source = (await readFile(script, "utf8")).replace(/\r\n/g, "\n");
      expect(source).toContain("  mkdtemp,\n");
      await writeFile(
        script,
        `import { mkdtemp } from "./slow-mkdtemp.mjs";\n${source.replace("  mkdtemp,\n", "")}`,
      );
      await writeFile(
        join(dir, "scripts/tests/slow-mkdtemp.mjs"),
        `import { mkdtemp as create, writeFile } from "node:fs/promises";
export async function mkdtemp(prefix) {
  const fixture = await create(prefix);
  await writeFile(${JSON.stringify(join(dir, "mkdtemp-started"))}, "");
  await new Promise(resolve => setTimeout(resolve, 1000));
  return fixture;
}`,
      );
      processUnderTest = run(dir, port, [
        "--import",
        "tsx",
        "scripts/tests/start-browser-fixture.mts",
      ]);
      await waitFor(async () => {
        if (
          await access(join(dir, "mkdtemp-started")).then(
            () => true,
            () => false,
          )
        )
          return true;
      }, 20_000);
      expect(
        (await readdir(join(dir, ".tmp"))).filter((entry) =>
          entry.startsWith("browser-tests-"),
        ),
      ).toHaveLength(1);
      expect(processUnderTest.child.kill("SIGTERM")).toBe(true);
      const [code, signal] = await finish(
        processUnderTest.child,
        processUnderTest.exit,
      );
      expect([code, signal], processUnderTest.output()).toEqual([0, null]);
      expect(await readdir(join(dir, ".tmp"))).toEqual([]);
      await expectPortReleased(port);
    } finally {
      if (processUnderTest?.child.pid) stopGroup(processUnderTest.child.pid);
      await rm(dir, { recursive: true, force: true });
    }
  },
  60_000,
);

it.skipIf(process.platform === "win32")(
  "removes the fixture when interrupted during copying",
  async () => {
    const dir = await makeRoot();
    const port = await availablePort();
    let processUnderTest: ReturnType<typeof run> | undefined;
    try {
      const bulk = join(dir, "app", "bulk");
      await mkdir(bulk);
      for (let i = 0; i < 3000; i++)
        await writeFile(join(bulk, `${i}.txt`), "fixture");
      processUnderTest = run(dir, port, [
        "--import",
        "tsx",
        "scripts/tests/start-browser-fixture.mts",
      ]);
      const fixture = await waitFor(async () => {
        const entries = await readdir(join(dir, ".tmp")).catch(() => []);
        const name = entries.find((entry) =>
          entry.startsWith("browser-tests-"),
        );
        if (!name) return;
        const path = join(dir, ".tmp", name);
        const copied = await readdir(join(path, "app", "bulk")).catch(() => []);
        if (copied.length > 0 && copied.length < 3000) return path;
      }, 20_000);
      expect(processUnderTest.child.kill("SIGTERM")).toBe(true);
      const [code, signal] = await finish(
        processUnderTest.child,
        processUnderTest.exit,
      );
      expect([code, signal], processUnderTest.output()).toEqual([0, null]);
      await expect(access(fixture)).rejects.toMatchObject({ code: "ENOENT" });
      await expectPortReleased(port);
    } finally {
      if (processUnderTest?.child.pid) stopGroup(processUnderTest.child.pid);
      await rm(dir, { recursive: true, force: true });
    }
  },
  60_000,
);

it.skipIf(process.platform === "win32").each([
  ["LF", "\n"],
  ["CRLF", "\r\n"],
] as const)(
  "stops a slow recursive copy within the shutdown timeout (%s)",
  async (_name, lineEnding) => {
    const dir = await makeRoot(lineEnding);
    const port = await availablePort();
    let processUnderTest: ReturnType<typeof run> | undefined;
    try {
      const bulk = join(dir, "app", "bulk");
      await mkdir(bulk);
      for (let i = 0; i < 80; i++)
        await writeFile(join(bulk, `${i}.txt`), "fixture");
      const script = join(dir, "scripts/tests/start-browser-fixture.mts");
      const source = (await readFile(script, "utf8")).replace(/\r\n/g, "\n");
      expect(source).toContain("  cp,\n");
      await writeFile(
        script,
        `import { cp } from "./slow-copy.mjs";\n${source.replace("  cp,\n", "")}`,
      );
      await writeFile(
        join(dir, "scripts/tests/slow-copy.mjs"),
        `import { cp as copy, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
export function cp(source, destination, options) {
  return copy(source, destination, {
    ...options,
    async filter(path, target) {
      const accepted = options?.filter ? await options.filter(path, target) : true;
      if (accepted && dirname(path) === ${JSON.stringify(bulk)}) {
        await writeFile(${JSON.stringify(join(dir, "copy-started"))}, "");
        await new Promise(resolve => setTimeout(resolve, 300));
      }
      return accepted;
    },
  });
}`,
      );
      processUnderTest = run(dir, port, [
        "--import",
        "tsx",
        "scripts/tests/start-browser-fixture.mts",
      ]);
      await waitFor(async () => {
        if (
          await access(join(dir, "copy-started")).then(
            () => true,
            () => false,
          )
        )
          return true;
      }, 20_000);
      const entries = await readdir(join(dir, ".tmp"));
      expect(
        entries.filter((entry) => entry.startsWith("browser-tests-")),
      ).toHaveLength(1);
      expect(processUnderTest.child.kill("SIGTERM")).toBe(true);
      const [code, signal] = await finish(
        processUnderTest.child,
        processUnderTest.exit,
      );
      expect([code, signal], processUnderTest.output()).toEqual([0, null]);
      expect(await readdir(join(dir, ".tmp"))).toEqual([]);
      await expectPortReleased(port);
    } finally {
      if (processUnderTest?.child.pid) stopGroup(processUnderTest.child.pid);
      await rm(dir, { recursive: true, force: true });
    }
  },
  60_000,
);

it.skipIf(process.platform === "win32")(
  "removes the fixture when setup throws",
  async () => {
    const dir = await makeRoot();
    const port = await availablePort();
    let processUnderTest: ReturnType<typeof run> | undefined;
    try {
      await writeFile(join(dir, "next.config.ts"), "export default {};");
      processUnderTest = run(dir, port, [
        "--import",
        "tsx",
        "scripts/tests/start-browser-fixture.mts",
      ]);
      const [code, signal] = await finish(
        processUnderTest.child,
        processUnderTest.exit,
      );
      expect(code, processUnderTest.output()).not.toBe(0);
      expect(signal).toBeNull();
      expect(processUnderTest.output()).toContain(
        "Missing fixture Next config anchor",
      );
      expect(await readdir(join(dir, ".tmp"))).toEqual([]);
      await expectPortReleased(port);
    } finally {
      if (processUnderTest?.child.pid) stopGroup(processUnderTest.child.pid);
      await rm(dir, { recursive: true, force: true });
    }
  },
  60_000,
);

it.skipIf(process.platform === "win32")(
  "removes the fixture and stops the server on normal Playwright teardown",
  async () => {
    const dir = await makeRoot();
    const port = await availablePort();
    let processUnderTest: ReturnType<typeof run> | undefined;
    try {
      await mkdir(join(dir, "lifecycle"));
      await writeFile(
        join(dir, "lifecycle/config.ts"),
        `import config from "../playwright.config";
export default {
  ...config,
  testDir: ".",
  testMatch: "lifecycle.spec.ts",
  projects: [{ name: "lifecycle" }],
  webServer: { ...config.webServer, cwd: ${JSON.stringify(dir)}, command: "echo $$ > owner.pid; " + config.webServer.command },
};`,
      );
      await writeFile(
        join(dir, "lifecycle/lifecycle.spec.ts"),
        `import { test, expect } from "@playwright/test";
import { readdir, writeFile } from "node:fs/promises";
test("finish normally", async ({ request }) => {
  expect((await request.get("/")).status()).toBe(200);
  const entries = (await readdir(".tmp")).filter(name => name.startsWith("browser-tests-"));
  expect(entries).toHaveLength(1);
  await writeFile("observed.json", JSON.stringify({ fixture: entries[0] }));
});`,
      );
      processUnderTest = run(dir, port, [
        join(root, "node_modules/@playwright/test/cli.js"),
        "test",
        "--config",
        "lifecycle/config.ts",
      ]);
      const [code, signal] = await Promise.race([
        processUnderTest.exit,
        new Promise<never>((_, reject) => {
          const timer = setTimeout(
            () => reject(Error("Playwright timed out")),
            180_000,
          );
          timer.unref();
        }),
      ]);
      expect([code, signal], processUnderTest.output()).toEqual([0, null]);
      const observed = JSON.parse(
        await readFile(join(dir, "observed.json"), "utf8"),
      );
      await expect(
        access(join(dir, ".tmp", observed.fixture)),
      ).rejects.toMatchObject({ code: "ENOENT" });
      const owner = Number(await readFile(join(dir, "owner.pid"), "utf8"));
      expect(() => process.kill(owner, 0)).toThrow();
      await expectPortReleased(port);
    } finally {
      const owner = Number(
        await readFile(join(dir, "owner.pid"), "utf8").catch(() => 0),
      );
      if (Number.isInteger(owner) && owner > 0) stopGroup(owner);
      if (processUnderTest?.child.pid) stopGroup(processUnderTest.child.pid);
      await rm(dir, { recursive: true, force: true });
    }
  },
  200_000,
);

it.skipIf(process.platform === "win32")(
  "forwards SIGTERM to the running server and cleans up the fixture",
  async () => {
    const dir = await makeRoot();
    const port = await availablePort();
    let processUnderTest: ReturnType<typeof run> | undefined;
    try {
      processUnderTest = run(dir, port, [
        "--import",
        "tsx",
        "scripts/tests/start-browser-fixture.mts",
      ]);
      await waitForServer(port);
      const fixture = await waitFor(async () => {
        const entries = await readdir(join(dir, ".tmp")).catch(() => []);
        const name = entries.find((entry) =>
          entry.startsWith("browser-tests-"),
        );
        if (name) return join(dir, ".tmp", name);
      }, 20_000);

      expect(processUnderTest.child.kill("SIGTERM")).toBe(true);
      const [code, signal] = await finish(
        processUnderTest.child,
        processUnderTest.exit,
      );
      expect([code, signal], processUnderTest.output()).toEqual([0, null]);
      await expect(access(fixture)).rejects.toMatchObject({ code: "ENOENT" });
      await expectPortReleased(port);
    } finally {
      if (processUnderTest?.child.pid) stopGroup(processUnderTest.child.pid);
      await rm(dir, { recursive: true, force: true });
    }
  },
  200_000,
);
