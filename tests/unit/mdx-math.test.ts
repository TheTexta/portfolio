import { globSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { compile, evaluate } from "@mdx-js/mdx";
import { imageSize } from "image-size";
import type { Nodes, Root } from "mdast";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as runtime from "react/jsx-runtime";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { describe, expect, it } from "vitest";
import { projectCatalog } from "@/app/components/projects/project-catalog";
import remarkWriteUpContents from "@/lib/mdx/remark-write-up-contents.mjs";
import remarkWriteUpBody from "@/lib/mdx/remark-write-up-body.mjs";

const options = {
  remarkPlugins: [remarkMath, remarkWriteUpContents, remarkWriteUpBody],
  rehypePlugins: [rehypeKatex],
};

it("loads the renderer's KaTeX stylesheet in the article layout", async () => {
  const layout = new URL(
    "../../app/(portfolio)/write-ups/layout.tsx",
    import.meta.url,
  );
  const stylesheet = "katex/dist/katex.min.css";
  expect(await readFile(layout, "utf8")).toMatch(
    /^import ["']katex\/dist\/katex\.min\.css["']/m,
  );
  const require = createRequire(import.meta.url);
  const renderer = createRequire(require.resolve("rehype-katex"));
  expect(renderer.resolve(stylesheet)).toBe(
    createRequire(layout).resolve(stylesheet),
  );
});

function assertArticleSource() {
  return async (tree: Root, file: { path: string }) => {
    let header: Nodes | undefined;
    let titles = 0;

    async function visit(node: Nodes, parent?: Nodes) {
      if (node.type === "heading") {
        if (node.depth === 1) {
          titles++;
          expect(
            parent === header,
            `${file.path}: place the title in the article header`,
          ).toBe(true);
          expect(node.children, file.path).toMatchObject([
            { type: "mdxTextExpression", value: "props.project.title" },
          ]);
        } else {
          expect(
            [2, 3],
            `${file.path}: use ## or ### for the contents`,
          ).toContain(node.depth);
        }
      }
      if (
        node.type === "mdxJsxFlowElement" ||
        node.type === "mdxJsxTextElement"
      ) {
        expect(
          node.name ?? "",
          `${file.path}: use Markdown headings for the contents`,
        ).not.toMatch(/^h[1-6]$/);
        if (
          node.name === "header" &&
          node.attributes.some(
            (attr) =>
              attr.type === "mdxJsxAttribute" &&
              attr.name === "data-write-up-header",
          )
        ) {
          expect(
            header,
            `${file.path}: duplicate article header`,
          ).toBeUndefined();
          expect(parent?.type, file.path).toBe("root");
          header = node;
        }
        if (node.name === "Figure") {
          const props = new Map<string, string>();
          for (const attr of node.attributes) {
            if (attr.type !== "mdxJsxAttribute")
              throw new Error(
                `${file.path}: use explicit Figure attributes instead of a spread`,
              );
            if (attr.value != null)
              props.set(
                attr.name,
                typeof attr.value === "string" ? attr.value : attr.value.value,
              );
          }
          const src = props.get("src");
          expect(src, file.path).toMatch(/^\/(?!\/)(?!.*\.\.\/).+/);
          const { width, height } = imageSize(await readFile(`public${src}`));
          expect(
            [Number(props.get("width")), Number(props.get("height"))],
            src,
          ).toEqual([width, height]);
        }
      }
      if ("children" in node)
        for (const child of node.children) await visit(child, node);
    }

    await visit(tree);
    expect(header, `${file.path}: missing article header`).toBeDefined();
    expect(titles, file.path).toBe(1);
  };
}

type HtmlNode = {
  type: string;
  tagName?: string;
  name?: string;
  children?: HtmlNode[];
};

// Markdown paragraphs inside authored <p> or <tr> elements cause hydration repair.
function assertValidParagraphNesting() {
  return (tree: HtmlNode) => {
    function visit(node: HtmlNode, parents: string[]) {
      const tag = node.tagName ?? node.name ?? "";
      if (tag === "p") {
        expect(parents).not.toContain("p");
        expect(parents.at(-1)).not.toBe("tr");
      }
      for (const child of node.children ?? []) visit(child, [...parents, tag]);
    }
    visit(tree, []);
  };
}

describe("MDX mathematics", () => {
  it("renders inline and display LaTeX as HTML and accessible MathML while preserving article transforms", async () => {
    const source = String.raw`<header data-write-up-header>

# Mathematics

</header>

## Comparing $s$

The colour difference is $\Delta E_{00}$.

$$
s = \max\left(0,\min\left(1,1-\frac{d}{\tau}\right)\right)
$$
`;
    const compiledMdx = await evaluate(source, { ...runtime, ...options });
    const markup = renderToStaticMarkup(
      createElement(compiledMdx.default, {
        components: { WriteUpBody: "section" },
      }),
    );
    expect(markup.match(/class="katex"/g)).toHaveLength(3);
    expect(markup).toContain('class="katex-display"');
    expect(markup).toContain('class="katex-mathml"');
    expect(markup).toContain('class="katex-html" aria-hidden="true"');
    expect(markup).toContain('xmlns="http://www.w3.org/1998/Math/MathML"');
    expect(markup).toContain('encoding="application/x-tex"');
    expect(markup).toMatch(/<section><h2[^>]+id="section-comparing-s"/);
    expect(compiledMdx.writeUpContents).toEqual([
      { id: "section-comparing-s", title: "Comparing s", depth: 2 },
    ]);
    expect(markup).not.toContain("katex-error");
    expect(markup).not.toContain("<script");
  });

  it("leaves escaped currency and code examples literal", async () => {
    const compiledMdx = await evaluate(
      "Prices: \\$10 and \\$20. Code: `$x$`.",
      {
        ...runtime,
        ...options,
      },
    );
    const markup = renderToStaticMarkup(createElement(compiledMdx.default));
    expect(markup).toContain("$10 and $20");
    expect(markup).toContain("<code>$x$</code>");
    expect(markup).not.toContain("katex");
  });

  const articles = globSync("app/write-ups/*/write-up.mdx").map((path) =>
    path.replaceAll("\\", "/"),
  );

  it("matches every article to one catalogue write-up URL", () => {
    const expected = projectCatalog.flatMap(({ writeUpHref }) =>
      writeUpHref ? [`app${writeUpHref}/write-up.mdx`] : [],
    );
    expect(articles.toSorted()).toEqual(expected.toSorted());
  });

  it.each(articles)(
    "checks headings, figures and maths in %s",
    async (path) => {
      const result = await compile(
        { value: await readFile(path, "utf8"), path },
        {
          ...options,
          remarkPlugins: [assertArticleSource, ...options.remarkPlugins],
          rehypePlugins: [rehypeKatex, assertValidParagraphNesting],
        },
      );
      expect(result.messages).toEqual([]);
      expect(String(result)).toContain("writeUpContents");
      expect(String(result)).not.toContain("katex-error");
    },
  );
});
