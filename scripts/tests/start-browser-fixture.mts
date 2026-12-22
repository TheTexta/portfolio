import { spawn, type ChildProcess } from "node:child_process";
import { createHmac } from "node:crypto";
import { once } from "node:events";
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { offlineLayout } from "../build-offline.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const port = Number(process.env.PORTFOLIO_TEST_PORT ?? "3107");
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error("PORTFOLIO_TEST_PORT must be a valid TCP port");
const adminId = "11111111-1111-4111-8111-111111111111";
const user = {
  id: adminId,
  email: "admin@example.test",
  aud: "authenticated",
  role: "authenticated",
  app_metadata: { provider: "email" },
  user_metadata: {},
  created_at: "2026-01-01T00:00:00Z",
};
const header = Buffer.from(
  JSON.stringify({ alg: "HS256", typ: "JWT" }),
).toString("base64url");
const claims = Buffer.from(
  JSON.stringify({
    sub: adminId,
    aud: "authenticated",
    exp: Math.floor(Date.now() / 1000) + 3600,
  }),
).toString("base64url");
const unsigned = `${header}.${claims}`;
const token = `${unsigned}.${createHmac("sha256", "test-only").update(unsigned).digest("base64url")}`;
const member = "22222222-2222-4222-8222-222222222222";
let granted = false;
// No Storage or database writes are implemented. Every backend URL points here.
const auth = createServer(async (request, response) => {
  const path = new URL(request.url ?? "/", "http://localhost").pathname;
  const send = (status: number, body: unknown) => {
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(body));
  };
  if (path === "/auth/v1/token") {
    let body = "";
    for await (const chunk of request) body += chunk;
    const input = JSON.parse(body);
    if (input.email !== user.email || input.password !== "test-password")
      return send(400, { message: "Invalid credentials" });
    return send(200, {
      access_token: token,
      refresh_token: "test-refresh",
      token_type: "bearer",
      expires_in: 3600,
      user,
    });
  }
  if (
    path === "/auth/v1/user" &&
    request.headers.authorization === `Bearer ${token}`
  )
    return send(200, user);
  if (
    path.startsWith("/rest/v1/rpc/cms_") &&
    request.method === "POST" &&
    request.headers.authorization === "Bearer test-service"
  ) {
    let text = "";
    for await (const chunk of request) text += chunk;
    const input = JSON.parse(text);
    if (input.p_actor !== adminId) return send(403, null);
    if (path === "/rest/v1/rpc/cms_operations") {
      return send(200, {
        projects: [
          { project: "anya", registered_at: new Date().toISOString() },
        ],
        reports: [
          {
            project: "anya",
            observed_at: new Date(Date.now() - 360000).toISOString(),
            report: {
              status: "ok",
              queueDepth: 0,
              rawLog: "must-never-reach-browser",
            },
          },
        ],
        members: granted ? [{ project: "anya", user_id: member }] : [],
        audit: [],
      });
    }
    if (
      path === "/rest/v1/rpc/cms_set_access" &&
      input.p_project === "anya" &&
      input.p_user === member &&
      typeof input.p_grant === "boolean"
    ) {
      granted = input.p_grant;
      return send(204, null);
    }
  }
  return send(404, { message: "Unsupported test-only endpoint" });
});
auth.listen(0, "127.0.0.1");
await once(auth, "listening");
const address = auth.address();
if (!address || typeof address === "string")
  throw new Error("Missing test Auth port");
let child: ChildProcess | undefined;
let stopping = false;
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    stopping = true;
    child?.kill(signal);
  });
}

await mkdir(join(root, ".tmp"), { recursive: true });
const fixture = await mkdtemp(join(root, ".tmp", "browser-tests-"));
try {
  await runFixture(address.port);
} finally {
  auth.close();
  await rm(fixture, { recursive: true, force: true, maxRetries: 3 });
}

async function runFixture(authPort: number) {
  for (const path of [
    "app",
    "lib",
    "types",
    "mdx-components.tsx",
    "next.config.ts",
    "proxy.ts",
    "tsconfig.json",
    "postcss.config.mjs",
    "package.json",
    "package-lock.json",
  ]) {
    if (stopping) return;
    await cp(join(root, path), join(fixture, path), {
      recursive: true,
      filter: () => !stopping,
    });
  }
  for (const path of ["node_modules", "public"])
    await symlink(join(root, path), join(fixture, path), "dir");
  if (process.env.PORTFOLIO_TEST_OFFLINE === "1") {
    const layout = join(fixture, "app/layout.tsx");
    await writeFile(layout, offlineLayout(await readFile(layout, "utf8")));
  }
  // The development-only badge can cover real bottom-left controls. Disable it
  // only in this disposable copy; keep the application's own config unchanged.
  const configPath = join(fixture, "next.config.ts");
  const config = await readFile(configPath, "utf8");
  const fixtureConfig = config.replace(
    "const nextConfig: NextConfig = {",
    "const nextConfig: NextConfig = {\n  devIndicators: false,",
  );
  if (fixtureConfig === config)
    throw new Error("Missing fixture Next config anchor");
  await writeFile(configPath, fixtureConfig);
  // Exercise embedded/data-replacement states without shipping a public test route.
  const keyboardFixture = join(
    fixture,
    "app/test-fixtures/photo-graph-keyboard",
  );
  await mkdir(keyboardFixture, { recursive: true });
  await cp(
    join(root, "tests/fixtures/photo-graph-keyboard-page.tsx"),
    join(keyboardFixture, "page.tsx"),
  );
  const animatedTextFixture = join(fixture, "app/test-fixtures/animated-text");
  await mkdir(animatedTextFixture, { recursive: true });
  await cp(
    join(root, "tests/fixtures/animated-text-page.tsx"),
    join(animatedTextFixture, "page.tsx"),
  );
  const comparisonFixture = join(fixture, "app/test-fixtures/photo-comparison");
  await mkdir(comparisonFixture, { recursive: true });
  await cp(
    join(root, "tests/fixtures/photo-comparison-page.tsx"),
    join(comparisonFixture, "page.tsx"),
  );
  if (process.env.PORTFOLIO_TEST_MEDIA === "true") {
    const videoFixture = join(fixture, "app/test-fixtures/shared-media-video");
    await mkdir(videoFixture, { recursive: true });
    await writeFile(
      join(videoFixture, "page.mdx"),
      '<Video reference="write-up:fixture:demo:v1" caption="Test video." />\n',
    );
    const registry = join(fixture, "lib/server/write-up-media.ts");
    const source = await readFile(registry, "utf8");
    const fixtureRegistry = source.replace(
      "readonly Placement[] = [",
      `readonly Placement[] = [
        { reference: "write-up:fixture:demo:v1", assetId: "11111111-2222-3333-4444-555555555555", label: "Test demo" },
      `,
    );
    if (fixtureRegistry === source)
      throw new Error("Missing shared media fixture registry anchor");
    await writeFile(registry, fixtureRegistry);
  }
  if (stopping) return;
  child = spawn(
    process.execPath,
    [
      join(root, "node_modules/next/dist/bin/next"),
      "dev",
      "--webpack",
      "--port",
      String(port),
    ],
    {
      cwd: fixture,
      env: {
        ...process.env,
        NODE_ENV: "development",
        NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${authPort}`,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: "test-anon",
        SUPABASE_SERVICE_ROLE_KEY: "test-service",
        SUPABASE_ADMIN_USER_IDS: adminId,
        CMS_OPERATOR_USER_ID: adminId,
        CMS_ACCESS_MODE: "legacy",
        // UI opt-in fixtures stub the capability and POST; never enable real cleanup.
        CMS_MEDIA_DELETE_ENABLED: "",
        DEXTERY_MEDIA_ENABLED: process.env.PORTFOLIO_TEST_MEDIA,
        DEXTERY_MEDIA_OWNER_USER_IDS:
          process.env.PORTFOLIO_TEST_MEDIA === "true" ? adminId : "",
        DEXTERY_MEDIA_ORIGIN: "",
        DEXTERY_MEDIA_OWNER_TOKENS_JSON: "",
        DEXTERY_MEDIA_CF_ACCOUNT_ID: "",
        DEXTERY_MEDIA_ANALYTICS_TOKEN: "",
        DEXTERY_MEDIA_TOKEN: "",
      },
      stdio: "inherit",
    },
  );
  const [code] = await once(child, "exit");
  process.exitCode = typeof code === "number" ? code : 0;
}
