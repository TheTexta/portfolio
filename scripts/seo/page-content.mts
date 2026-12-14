import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { posix as path } from "node:path";
import { createProcessor } from "@mdx-js/mdx";
import remarkMath from "remark-math";
import ts from "typescript";
import type { ProjectDefinition } from "@/app/components/projects/project-catalog";
import type { PUBLIC_PAGES } from "@/lib/seo";

export type Page = keyof typeof PUBLIC_PAGES;

// Extra destinations read by the individual MDX bodies (not neighbouring
// navigation or content inside an embedded site).
export const articleLinks = {
  portfolio: [],
  photoGraph: ["experienceHref", "sourceHref"],
  elliotMairet: ["liveHref", "sourceHref"],
  bur1alrites: ["liveHref"],
  anyaKasuri: ["liveHref", "sourceHref"],
  grailedPlusEngineering: [],
  tvmDiscordBot: ["sourceHref"],
  botOrNot: ["sourceHref"],
  portfolioDesign: ["sourceHref"],
  grailedPlus: [],
} satisfies Record<Page, (keyof ProjectDefinition)[]>;
export const pages = Object.keys(articleLinks) as Page[];

const projects = "app/components/projects/";
const mdx = createProcessor({ remarkPlugins: [remarkMath] });
const hash = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
const prose = (text: string) => text.replace(/\s+/g, " ").trim();

// Strip parser locations, import declarations and comment-only expressions.
// Keep code/math verbatim, and use the parsed JS expression rather than its formatting.
function clean(value: unknown): unknown {
  if (Array.isArray(value)) {
    const children: unknown[] = [];
    for (const item of value) {
      const child = clean(item);
      if (child === undefined) continue;
      // An inline MDX comment can split a single run of prose.
      if (typeof child === "string" && typeof children.at(-1) === "string")
        children.push(`${children.pop()} ${child}`);
      else children.push(child);
    }
    return children;
  }
  if (!value || typeof value !== "object") return value;
  const node = value as Record<string, unknown>;
  if (node.type === "ImportDeclaration" || node.type === "EmptyStatement")
    return;
  if (node.type === "text") return prose(String(node.value)) || undefined;
  if (
    node.type === "mdxJsxAttribute" &&
    ["className", "style"].includes(String(node.name))
  )
    return;
  const tree = (node.data as { estree?: { body: unknown[] } })?.estree;
  if (tree) {
    const statements = tree.body.filter(
      (s) => (s as { type: string }).type !== "ImportDeclaration",
    );
    return statements.length ? clean(statements) : undefined;
  }
  return Object.fromEntries(
    Object.entries(node)
      .filter(
        ([k]) =>
          ![
            "position",
            "data",
            "start",
            "end",
            "loc",
            "range",
            "raw",
            "comments",
            "spread",
          ].includes(k),
      )
      .map(([k, v]) => [k, clean(v)]),
  );
}

export function article(source: string) {
  const tree = mdx.parse(source);
  const imports = tree.children.flatMap((node) =>
    node.type === "mdxjsEsm"
      ? (node.data?.estree?.body.flatMap((statement) =>
          statement.type === "ImportDeclaration"
            ? [String(statement.source.value)]
            : [],
        ) ?? [])
      : [],
  );
  const content = clean(tree);
  return { imports, content: hash(content), assets: JSON.stringify(content) };
}

function parse(file: string, source: string) {
  return ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
}

// Only inspect syntax. Historical source from a branch must never be executed.
function binding(file: ts.SourceFile, name: string) {
  for (const statement of file.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const decl of statement.declarationList.declarations) {
      if (decl.name.getText() !== name || !decl.initializer) continue;
      let value = decl.initializer;
      while (ts.isAsExpression(value) || ts.isSatisfiesExpression(value))
        value = value.expression;
      return value;
    }
  }
  throw Error(`Review ${file.fileName}: missing ${name}`);
}

function fields(node: ts.Node) {
  assert(ts.isObjectLiteralExpression(node), "Review public object mapping");
  const result: Record<string, ts.Expression> = {};
  for (const prop of node.properties) {
    assert(ts.isPropertyAssignment(prop), "Review computed public fields");
    result[prop.name.getText().replace(/^["']|["']$/g, "")] = prop.initializer;
  }
  return result;
}

function syntax(node: ts.Node, home?: boolean): unknown {
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isJsxText(node)) return prose(node.text);
  if (
    ts.isImportDeclaration(node) ||
    ts.isTypeNode(node) ||
    (ts.isJsxAttribute(node) && /^(className|style)$/.test(node.name.getText()))
  )
    return;
  if (home !== undefined) {
    // Keep public keys and consumed fields, not local variable names.
    if (
      ts.isIdentifier(node) &&
      !(ts.isPropertyAssignment(node.parent) && node.parent.name === node) &&
      !(ts.isPropertyAccessExpression(node.parent) && node.parent.name === node)
    )
      return node.kind;
    if (
      ts.isConditionalExpression(node) &&
      ts.isPropertyAccessExpression(node.condition) &&
      node.condition.name.text === "project"
    )
      return syntax(home ? node.whenFalse : node.whenTrue, home);
  }
  const children: unknown[] = [];
  node.forEachChild((child) => {
    const value = syntax(child, home);
    if (value !== undefined && value !== "") children.push(value);
  });
  return children.length ? [node.kind, ...children] : node.getText();
}

function metadata(read: (file: string) => string) {
  const file = (name: string) => parse(name, read(name));
  const seo = file("lib/seo.ts");
  const site = file("lib/site-config.ts");
  const catalog = file(projects + "project-catalog.ts");
  const routes = fields(
    binding(file(projects + "project-routes.ts"), "PROJECT_ROUTES"),
  );
  const registry = fields(binding(seo, "PUBLIC_PAGES"));
  assert.deepEqual(
    Object.keys(registry).sort(),
    pages
      .filter((key) => key !== "anyaKasuri" || Object.hasOwn(registry, key))
      .sort(),
    "Review page mapping",
  );
  const definitions = binding(catalog, "projectCatalogDefinition");
  assert(ts.isArrayLiteralExpression(definitions));
  const entries = definitions.elements.map(fields);
  const order = binding(catalog, "projectOrder");
  assert(ts.isArrayLiteralExpression(order));
  const resolve = (node?: ts.Expression) => {
    if (!node) return;
    if (
      ts.isPropertyAccessExpression(node) &&
      node.expression.getText() === "PROJECT_ROUTES"
    )
      return syntax(routes[node.name.text]);
    return syntax(node);
  };
  const pick = (
    entry: Record<string, ts.Expression>,
    keys: (keyof ProjectDefinition)[],
  ) => keys.map((name) => resolve(entry[name]));
  const byId = (id: unknown) => {
    const entry = entries.find((item) => resolve(item.id) === id);
    assert(entry, `Review catalogue entry ${id}`);
    return entry;
  };
  const cards = order.elements.map((item) => {
    const entry = byId(resolve(item));
    const card = pick(entry, ["title", "summary", "writeUpHref"]);
    if (entry.showInBrowser?.kind !== ts.SyntaxKind.FalseKeyword)
      card.push(
        ...pick(entry, [
          "number",
          "eyebrow",
          "technologies",
          "posterAlt",
          "sourceHref",
        ]),
        resolve(entry.experienceHref ?? entry.liveHref),
      );
    return {
      card,
      poster: resolve(entry.posterSrc),
      previewPoster: resolve(entry.previewPosterSrc),
    };
  });
  // RootLayout emits site JSON-LD on every canonical page.
  const profile = fields(binding(site, "SITE_PROFILE"));
  const siteData = [
    resolve(binding(site, "SITE_ORIGIN")),
    ...["name", "role", "description", "profiles"].map((k) =>
      resolve(profile[k]),
    ),
  ];
  const shared = (home: boolean) =>
    seo.statements.flatMap((statement) =>
      ts.isFunctionDeclaration(statement) &&
      /^(create.*StructuredData|createPageMetadata)$/.test(
        statement.name?.text ?? "",
      )
        ? [syntax(statement, home)]
        : [],
    );
  const common = [shared(true), shared(false)];
  return {
    routes,
    page(key: Page) {
      if (key === "anyaKasuri" && !Object.hasOwn(registry, key)) return null;
      const home = key === "portfolio";
      const meta = fields(registry[key]);
      // Resolve this tree's registry, even during a partial stage or a push
      // of a different branch. Never import the working copy's page data.
      const route = resolve(meta.path);
      assert(typeof route === "string", `Review route for ${key}`);
      const image = binding(seo, meta.image.getText());
      assert(
        ts.isCallExpression(image) &&
          image.expression.getText() === "getProject",
      );
      const project = byId(resolve(image.arguments[0]));
      const poster = pick(project, [
        "posterSrc",
        "posterAlt",
        "posterWidth",
        "posterHeight",
      ]);
      const details = route.startsWith("/write-ups/")
        ? pick(project, [
            "date",
            "role",
            "status",
            "showInBrowser",
            ...articleLinks[key],
          ])
        : [];
      return {
        route,
        posters: (home
          ? cards.flatMap(({ poster, previewPoster }) =>
              previewPoster ? [poster, previewPoster] : [poster],
            )
          : [poster[0]]
        ).map(String),
        catalogue: hash([
          poster,
          home ? cards : pick(project, ["title", "summary"]),
          details,
        ]),
        metadata: hash([
          siteData,
          common[home ? 0 : 1],
          ...["path", "title", "description", "image", "project"].map((k) =>
            resolve(meta[k]),
          ),
        ]),
      };
    },
  };
}

function component(file: string, source: string) {
  const tree = parse(file, source);
  const imports: string[] = [],
    copy: string[] = [],
    routes: string[] = [];
  function visit(node: ts.Node) {
    if (ts.isImportDeclaration(node)) {
      if (
        !node.importClause?.isTypeOnly &&
        ts.isStringLiteral(node.moduleSpecifier)
      )
        imports.push(node.moduleSpecifier.text);
      return;
    }
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      ts.isStringLiteral(node.arguments[0])
    )
      imports.push(node.arguments[0].text);
    if (ts.isTypeNode(node) || ts.isInterfaceDeclaration(node)) return;
    if (
      (ts.isCallExpression(node) &&
        /^(step|renderFormula)$/.test(node.expression.getText())) ||
      (ts.isTaggedTemplateExpression(node) &&
        node.tag.getText() === "String.raw")
    ) {
      copy.push(hash(syntax(node)));
      return;
    }
    if (
      ts.isPropertyAccessExpression(node) &&
      node.expression.getText() === "PROJECT_ROUTES"
    )
      routes.push(node.name.text);
    if (
      ts.isJsxAttribute(node) &&
      !/^(href|src|alt|title|label|caption|aria-label|poster)$/i.test(
        node.name.getText(),
      )
    )
      return;
    if (ts.isJsxText(node) && prose(node.text)) copy.push(prose(node.text));
    if (ts.isStringLiteralLike(node) || ts.isNumericLiteral(node)) {
      const parent = node.parent;
      if (
        ts.isJsxAttribute(parent) ||
        ts.isJsxExpression(parent) ||
        (ts.isPropertyAssignment(parent) &&
          /^(title|description|label|caption|text|alt|eyebrow|number|href|src|formula|copy|heading)$/i.test(
            parent.name.getText(),
          )) ||
        (ts.isVariableDeclaration(parent) &&
          /LABEL$/.test(parent.name.getText())) ||
        (ts.isArrayLiteralExpression(parent) &&
          file.endsWith("home-page-content.tsx")) ||
        /^https?:\/\//.test(node.text)
      )
        copy.push(node.text);
    }
    node.forEachChild(visit);
  }
  visit(tree);
  return {
    imports,
    routes,
    content: copy.length ? hash(copy) : "",
    assets: JSON.stringify(copy),
    review: hash(syntax(tree)),
  };
}

// Resolve local imports in each Git tree. Identity is content, not a filename:
// moving a component and repairing its import leaves the page unchanged.
export function contentReader(blob: (oid: string) => string) {
  const cache = new Map<string, ReturnType<typeof component>>();
  return (files: Map<string, string>) => {
    const meta = metadata((file) => blob(files.get(file)!));
    return pages.map((key) => {
      const page = meta.page(key);
      // Preserve the slot in older trees so other pages never change indices.
      if (!page) return null;
      const { route, posters, catalogue, metadata } = page;
      const articlePage = route.startsWith("/write-ups/");
      const root = key === "grailedPlus" ? "app" : "app/(portfolio)";
      const entry = path.join(root, route, "page.tsx");
      assert(files.has(entry), `Review missing page: ${entry}`);
      const queue = new Set([entry, ...posters.map((p) => "public" + p)]);
      // ProjectPreview and Gallery are supplied globally by mdx-components.tsx.
      if (
        key === "elliotMairet" ||
        key === "bur1alrites" ||
        key === "anyaKasuri"
      )
        queue.add(projects + "project-write-up-preview.tsx");
      if (key === "anyaKasuri") {
        for (const asset of [
          "folded-stripes.frag",
          "portfolio-wordmark.svg",
          "marbling.webp",
        ])
          queue.add(`public/projects/anya-kasuri/write-up/${asset}`);
      }
      if (key === "photoGraph")
        queue.add(projects + "project-write-up-gallery.tsx");
      if (key === "grailedPlus" || key === "grailedPlusEngineering")
        queue.add(
          "public/projects/grailed-plus/recorded-demo/recorded-comparison.json",
        );
      if (key === "bur1alrites") {
        queue.add("public/projects/bur1alrites/grain-demo/reel.mp4");
        queue.add("public/projects/bur1alrites/grain-demo/reel-poster.webp");
      }
      const body: string[] = [],
        media: string[] = [],
        review: string[] = [];
      for (const file of queue) {
        const oid = files.get(file);
        if (!oid) continue;
        if (!/\.(tsx?|mdx|json)$/.test(file)) {
          media.push(oid);
          continue;
        }
        let part = cache.get(oid);
        if (!part) {
          const source = blob(oid);
          const data = file.endsWith(".json") ? JSON.parse(source) : null;
          const parsed = data
            ? {
                content: hash(data.slides ?? data),
                assets: JSON.stringify(data),
              }
            : file.endsWith(".mdx")
              ? article(source)
              : component(file, source);
          part = { routes: [], review: "", imports: [], ...parsed };
          for (const match of parsed.assets.matchAll(
            /"(\/projects\/[^"]+?\.(?:webp|png|jpg|mp4|json))"/g,
          ))
            part.imports.push("@/public" + match[1]);
          for (const slide of data?.slides ?? [])
            if (slide.file) part.imports.push("./" + slide.file);
          if (file.endsWith("/recorded-comparison.json"))
            for (const image of data.images)
              part.imports.push("." + image.path);
          cache.set(oid, part);
        }
        if (part.content)
          (file.endsWith(".json") ? media : body).push(part.content);
        if (part.review) review.push(part.review);
        for (const name of part.routes)
          body.push(hash(syntax(meta.routes[name])));
        for (const spec of part.imports) {
          if (!spec.startsWith(".") && !spec.startsWith("@/")) continue;
          const base = spec.startsWith("@/")
            ? spec.slice(2)
            : path.join(path.dirname(file), spec);
          if (
            !/^(app\/(components\/(home-|projects\/)|write-ups\/)|lib\/(elliot-mairet|discord-shoot-manager|photo-graph)\/|public\/projects\/)/.test(
              base,
            ) ||
            /\/(project-catalog|project-routes|photo-graph\/PhotoGraphCanvas)$/.test(
              base,
            )
          )
            continue;
          const dependency = [
            base,
            base + ".ts",
            base + ".tsx",
            base + "/index.ts",
          ].find((p) => files.has(p));
          if (dependency && !dependency.endsWith(".css")) queue.add(dependency);
        }
      }
      assert(
        !articlePage || [...queue].some((p) => p.endsWith(".mdx")),
        `Review article import: ${route}`,
      );
      return {
        catalogue,
        metadata,
        body: hash(body.sort()),
        media: hash(media.sort()),
        review: hash(review.sort()),
      };
    });
  };
}
