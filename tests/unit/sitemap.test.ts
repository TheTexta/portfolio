import { describe, expect, it } from "vitest";
import sitemap from "@/app/sitemap";
import {
  LEGACY_WRITE_UP_REDIRECTS,
  PROJECT_ROUTES,
} from "@/app/components/projects/project-routes";
import {
  absoluteUrl,
  createPageMetadata,
  createPageStructuredData,
  createSiteStructuredData,
  PUBLIC_PAGES,
} from "@/lib/seo";
import { SITE_ORIGIN } from "@/lib/site-config";

describe("canonical sitemap URLs", () => {
  it("lists Anya’s article and local cover on the page and homepage", () => {
    const page = PUBLIC_PAGES.anyaKasuri;
    const url = `${SITE_ORIGIN}/write-ups/anya-kasuri`;
    const image = `${SITE_ORIGIN}/projects/anya-kasuri/write-up/cover.webp`;
    const title = "Anya Kasuri — Dexter Young";
    expect(sitemap().filter((row) => row.url === url)).toEqual([
      {
        url,
        images: [image],
        lastModified: expect.stringMatching(/^\d{4}-\d\d-\d\d$/),
      },
    ]);
    expect(
      sitemap().find((row) => row.url === `${SITE_ORIGIN}/`)?.images,
    ).toContain(image);
    expect(createPageMetadata(page)).toMatchObject({
      title,
      alternates: { canonical: url },
      openGraph: {
        title,
        url,
        images: [{ url: image, width: 1344, height: 600 }],
      },
      twitter: { title, images: [{ url: image }] },
    });
    expect(createPageStructuredData(page)["@graph"]).toContainEqual(
      expect.objectContaining({
        "@type": "WebPage",
        url,
        mainEntity: expect.objectContaining({
          "@type": "CreativeWork",
          name: "Anya Kasuri",
        }),
      }),
    );
    expect(
      createPageStructuredData(PUBLIC_PAGES.portfolio)["@graph"],
    ).toContainEqual(
      expect.objectContaining({
        mainEntity: expect.objectContaining({
          itemListElement: expect.arrayContaining([
            expect.objectContaining({ url }),
          ]),
        }),
      }),
    );
  });

  it("includes only unique public pages on the canonical site origin", () => {
    const urls = sitemap().map((entry) => entry.url);

    expect(urls.toSorted()).toEqual(
      Object.values(PUBLIC_PAGES)
        .map((page) => absoluteUrl(page.path))
        .toSorted(),
    );
    expect(new Set(urls).size).toBe(urls.length);
    for (const url of urls) {
      expect(new URL(url).origin).toBe(SITE_ORIGIN);
    }
  });

  it("includes the Nepobabies landing page and excludes aliases and redirect sources", () => {
    const urls = sitemap().map((entry) => entry.url);

    expect(urls).toContain(absoluteUrl(PROJECT_ROUTES.home));
    for (const path of [
      "/portfolio",
      ...LEGACY_WRITE_UP_REDIRECTS.map(([source]) => source),
    ]) {
      expect(urls).not.toContain(absoluteUrl(path));
    }
    const project = absoluteUrl(PROJECT_ROUTES.nepobabies);
    expect(urls).toContain(project);
    expect(urls).not.toContain(`${project}/index.html`);
  });

  it("publishes the domain root as the homepage canonical and section links", () => {
    expect(PROJECT_ROUTES.home).toBe("/");
    expect(PROJECT_ROUTES.portfolioProjects).toBe("/#projects");
    expect(PROJECT_ROUTES.portfolioWriteUps).toBe("/#about");
    expect(PUBLIC_PAGES.portfolio.path).toBe("/");
    expect(sitemap().map((entry) => entry.url)).toContain(`${SITE_ORIGIN}/`);
  });

  it("uses the root in homepage metadata and structured data", () => {
    const canonical = `${SITE_ORIGIN}/`;
    expect(createPageMetadata(PUBLIC_PAGES.portfolio)).toMatchObject({
      alternates: { canonical },
      openGraph: { url: canonical },
    });
    expect(
      createPageStructuredData(PUBLIC_PAGES.portfolio)["@graph"],
    ).toContainEqual(
      expect.objectContaining({
        "@type": "CollectionPage",
        "@id": `${canonical}#webpage`,
        url: canonical,
      }),
    );
    expect(createSiteStructuredData()["@graph"]).toContainEqual(
      expect.objectContaining({ "@type": "Person", url: canonical }),
    );
  });

  it("resolves external links without concatenating two origins", () => {
    expect(absoluteUrl(PROJECT_ROUTES.nepobabiesGithub)).toBe(
      PROJECT_ROUTES.nepobabiesGithub,
    );
    expect(absoluteUrl(PROJECT_ROUTES.home)).toBe(
      `${SITE_ORIGIN}${PROJECT_ROUTES.home}`,
    );
  });
});
