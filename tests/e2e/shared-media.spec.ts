import { expect, test } from "@playwright/test";
import type { Asset } from "../../lib/dextery-media/dextery-media";
import { fingerprintVideo } from "../../lib/dextery-media/upload";

test.skip(
  process.env.PORTFOLIO_TEST_MEDIA !== "true",
  "Shared media UI fixture is opt-in.",
);

const id = "11111111-2222-3333-4444-555555555555";
const sampleBytes = Buffer.from("source bytes");
const base: Asset = {
  id,
  project: "portfolio",
  filename: "sample.mp4",
  kind: "video",
  contentType: "video/mp4",
  size: sampleBytes.length,
  partSize: sampleBytes.length,
  status: "failed",
};

test.beforeEach(async ({ context }) => {
  await context.route(
    (url) => !["localhost", "127.0.0.1"].includes(url.hostname),
    (route) => route.abort(),
  );
  const login = await context.request.post("/api/admin/photo-graph/login", {
    data: { email: "admin@example.test", password: "test-password" },
  });
  expect(login.ok()).toBe(true);
});

test("owner switches sites, retries managed media, and reads separate legacy inventory", async ({
  page,
}, info) => {
  let retry = false;
  await page.route("**/api/admin/media-owner/*/usage", (route) => {
    if (!route.request().url().includes("/portfolio/"))
      return route.fulfill({ status: 503 });
    return route.fulfill({
      json: {
        assets: 1,
        references: 0,
        originalBytes: 256,
        generatedBytes: 16,
        statuses: {
          uploading: 0,
          processing: 0,
          ready: 0,
          published: 0,
          failed: 1,
        },
        jobs: { queued: 0, running: 0, failed: 1 },
      },
    });
  });
  await page.route("**/api/admin/media-owner/*/assets?**", (route) => {
    return route.fulfill({
      json: {
        items: route.request().url().includes("/portfolio/")
          ? [{ ...base, status: retry ? "processing" : "failed" }]
          : [],
        total: route.request().url().includes("/portfolio/") ? 1 : 0,
      },
    });
  });
  await page.route(
    `**/api/admin/media-owner/portfolio/assets/${id}/retry`,
    (route) => {
      retry = true;
      return route.fulfill({ json: { ...base, status: "processing" } });
    },
  );
  await page.route("**/api/admin/media-owner/*/legacy-assets?**", (route) => {
    return route.request().url().includes("/mybrain/")
      ? route.fulfill({
          json: {
            items: [
              {
                kind: "document",
                filename: "Existing article.pdf",
                size: null,
                status: "listed",
              },
            ],
            total: 1,
          },
        })
      : route.fulfill({ status: 503 });
  });

  await page.goto("/admin/media");
  await expect(
    page.getByRole("heading", { name: "Fleet media" }),
  ).toBeVisible();
  await expect(
    page.getByText("Partial totals: 1 of six sites reported"),
  ).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "Site" }).getByRole("option"),
  ).toHaveCount(6);
  await page
    .getByRole("button", { name: "Retry sample.mp4", exact: true })
    .click();
  await expect(
    page.getByText("Processing queued for sample.mp4."),
  ).toBeVisible();
  await page.getByText("Legacy inventory", { exact: true }).click();
  await expect(
    page.getByText("Legacy inventory is unavailable for this site."),
  ).toBeVisible();
  await page.getByRole("combobox", { name: "Site" }).selectOption("mybrain");
  await expect(page.getByText("Existing article.pdf")).toBeVisible();
  await expect(page.getByText("sample.mp4", { exact: true })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /preview|retry processing/i }),
  ).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: info.outputPath("fleet-media.png"),
    fullPage: true,
  });
});

test("editor resumes the same original without requesting a confirmed part", async ({
  page,
}, info) => {
  let confirmed = false;
  const actions: string[] = [];
  const editor = "**/api/admin/dextery-media/assets";
  await page.route(`${editor}?**`, (route) =>
    route.fulfill({
      json: {
        items: [{ ...base, status: confirmed ? "processing" : "uploading" }],
        total: 1,
      },
    }),
  );
  await page.route(`${editor}/${id}`, async (route) => {
    const lastModified = await page
      .getByLabel("Original file")
      .evaluate(
        (element) => (element as HTMLInputElement).files?.[0].lastModified,
      );
    const file = new File([sampleBytes], "sample.mp4", {
      type: "video/mp4",
      lastModified,
    });
    return route.fulfill({
      json: {
        ...base,
        status: "uploading",
        fingerprint: await fingerprintVideo(file),
        parts: [{ partNumber: 1 }],
      },
    });
  });
  await page.route(`${editor}/${id}/*`, (route) => {
    const action = new URL(route.request().url()).pathname.split("/").at(-1)!;
    actions.push(action);
    if (action !== "complete") return route.fulfill({ status: 500 });
    confirmed = true;
    return route.fulfill({ json: { ...base, status: "processing" } });
  });

  await page.goto("/admin/write-up-media");
  await page.getByRole("button", { name: "Resume this upload" }).click();
  await expect(
    page.getByRole("heading", { name: "Resume an upload" }),
  ).toBeVisible();
  await page.getByLabel("Original file").setInputFiles({
    name: "sample.mp4",
    mimeType: "video/mp4",
    buffer: sampleBytes,
  });
  await page.getByRole("button", { name: "Resume transfer" }).click();
  await expect(page.getByText(/sample\.mp4: transfer finished/)).toBeVisible();
  expect(actions).toEqual(["complete"]);
  await expect(
    page.getByRole("button", { name: "Publish placement" }),
  ).toBeDisabled();
  await page.screenshot({
    path: info.outputPath("write-up-media.png"),
    fullPage: true,
  });
});

test("a write-up embed resolves its placement at playback time and loads HLS without native support", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const native = HTMLMediaElement.prototype.canPlayType;
    HTMLMediaElement.prototype.canPlayType = function (type) {
      return type === "application/vnd.apple.mpegurl"
        ? ""
        : native.call(this, type);
    };
  });
  let reads = 0;
  const hls = "https://video.test/public/portfolio/fixture/master.m3u8";
  await page.route("**/api/write-up-media/*", (route) => {
    reads++;
    return reads === 1
      ? route.fulfill({ json: { playbackUrl: hls } })
      : route.fulfill({
          status: 404,
          json: { error: "Video is unavailable." },
        });
  });
  await page.route(hls, (route) =>
    route.fulfill({
      contentType: "application/vnd.apple.mpegurl",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: "#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:4\n#EXTINF:4.0,\nsegment.ts\n#EXT-X-ENDLIST\n",
    }),
  );
  await page.goto("/test-fixtures/shared-media-video");
  await expect(page.getByText("Test video.")).toBeVisible();
  expect(reads).toBe(0);
  await Promise.all([
    page.waitForRequest(hls, { timeout: 15_000 }),
    page.getByRole("button", { name: "Load video: Test demo" }).click(),
  ]);
  await expect(page.locator("video[controls]")).toBeVisible();
  await page.getByRole("button", { name: "Reload video: Test demo" }).click();
  await expect(
    page.getByText("This video is currently unavailable."),
  ).toBeVisible();
  await expect(page.locator("video")).toHaveCount(0);
});
