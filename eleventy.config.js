// deno-lint-ignore no-import-prefix no-unversioned-import
import { HtmlBasePlugin } from "npm:@11ty/eleventy";
// deno-lint-ignore no-import-prefix no-unversioned-import
import { DateTime } from "npm:luxon";
// deno-lint-ignore no-import-prefix no-unversioned-import
import markdownIt from "npm:markdown-it";
// deno-lint-ignore no-import-prefix no-unversioned-import
import markdownItForInline from "npm:markdown-it-for-inline";

function sortStructuredContent(items) {
  return [...items].sort((a, b) => {
    const orderA = Number(a.data.order ?? Number.MAX_SAFE_INTEGER);
    const orderB = Number(b.data.order ?? Number.MAX_SAFE_INTEGER);
    if (orderA !== orderB) return orderA - orderB;
    return (b.date?.valueOf?.() ?? 0) - (a.date?.valueOf?.() ?? 0);
  });
}

export default function (eleventyConfig) {
  eleventyConfig.addPlugin(HtmlBasePlugin);

  eleventyConfig.addPassthroughCopy("src/css");
  eleventyConfig.addPassthroughCopy("src/fonts");
  eleventyConfig.addPassthroughCopy("src/js");

  eleventyConfig.addFilter("readableDate", (dateObj) => {
    return DateTime.fromJSDate(dateObj).toFormat("dd LLL yyyy");
  });

  eleventyConfig.addFilter("readingTime", (content = "") => {
    const text = content.replace(/<[^>]*>/g, "");
    const words = text.split(/\s+/g).filter(Boolean).length;
    const minutes = Math.max(1, Math.ceil(words / 200));
    return `${minutes} min read`;
  });

  eleventyConfig.addFilter("json", (value) => {
    return JSON.stringify(value).replaceAll("<", "\\u003c");
  });

  eleventyConfig.addFilter("searchEntries", (collection = []) => {
    return collection
      .filter((item) => item.url && item.data?.title)
      .map((item) => {
        const tags = Array.isArray(item.data.tags) ? item.data.tags : [];
        let type = "Page";
        if (tags.includes("work")) type = "Work";
        else if (tags.includes("lab")) type = "Lab";
        else if (tags.includes("posts")) type = "Writing";

        return {
          title: item.data.title,
          url: item.url,
          type,
          summary: item.data.summary ?? item.data.description ?? "",
          tags: [
            ...tags.filter((tag) => tag !== "posts"),
            ...(Array.isArray(item.data.technologies) ? item.data.technologies : []),
          ],
        };
      });
  });

  eleventyConfig.addCollection("posts", function (collectionApi) {
    const isDev = Deno.env.get("ELEVENTY_ENV") === "dev";

    return collectionApi.getFilteredByGlob("src/posts/*.md")
      .filter((post) => post.data.published || isDev)
      .sort((a, b) => b.date - a.date);
  });

  eleventyConfig.addCollection("work", function (collectionApi) {
    return sortStructuredContent(collectionApi.getFilteredByGlob("src/work/*.md"));
  });

  eleventyConfig.addCollection("lab", function (collectionApi) {
    return sortStructuredContent(collectionApi.getFilteredByGlob("src/lab/*.md"));
  });

  const md = markdownIt({ html: true });
  eleventyConfig.setLibrary(
    "md",
    md.use(
      markdownItForInline,
      "url_new_win",
      "link_open",
      function (tokens, idx) {
        const href = tokens[idx].attrGet("href");
        if (href && href.startsWith("http")) {
          tokens[idx].attrPush(["target", "_blank"]);
          tokens[idx].attrPush(["rel", "noopener noreferrer"]);
        }
      },
    ),
  );

  eleventyConfig.addGlobalData("buildTime", Date.now());

  return {
    dir: {
      input: "src",
      output: "_site",
    },
  };
}
