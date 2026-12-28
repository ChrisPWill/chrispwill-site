// deno-lint-ignore no-import-prefix no-unversioned-import
import { HtmlBasePlugin } from "npm:@11ty/eleventy";
// deno-lint-ignore no-import-prefix no-unversioned-import
import { DateTime } from "npm:luxon";
// deno-lint-ignore no-import-prefix no-unversioned-import
import markdownIt from "npm:markdown-it";
// deno-lint-ignore no-import-prefix no-unversioned-import
import markdownItForInline from "npm:markdown-it-for-inline";
import {
  isIndexed,
  relatedEntries,
  sortStructuredContent,
  validateStructuredCollection,
} from "./content-model.js";

const isDev = Deno.env.get("ELEVENTY_ENV") === "dev";

function escapeHtml(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function formatPartialDate(value) {
  if (!value) return "";
  if (value instanceof Date) return DateTime.fromJSDate(value).toFormat("LLL yyyy");

  const text = String(value);
  if (/^\d{4}$/.test(text)) return text;
  if (/^\d{4}-\d{2}$/.test(text)) {
    return DateTime.fromFormat(text, "yyyy-MM").toFormat("LLL yyyy");
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return DateTime.fromISO(text).toFormat("dd LLL yyyy");
  }
  return text;
}

export default function (eleventyConfig) {
  eleventyConfig.addPlugin(HtmlBasePlugin);

  eleventyConfig.addPassthroughCopy("src/css");
  eleventyConfig.addPassthroughCopy("src/fonts");
  eleventyConfig.addPassthroughCopy("src/js");

  eleventyConfig.addPreprocessor("drafts", "*", (data) => {
    if (data.draft && !isDev) return false;
  });

  const md = markdownIt({ html: true }).use(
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
  );
  eleventyConfig.setLibrary("md", md);

  eleventyConfig.addShortcode("todo", (text) => {
    if (!isDev) {
      throw new Error(`Unresolved content TODO reached a production build: ${text}`);
    }

    return `<aside class="draft-placeholder"><strong>TODO</strong><span>${escapeHtml(text)}</span></aside>`;
  });

  eleventyConfig.addPairedShortcode(
    "disclosure",
    (content, title, open = false) => `
      <details class="technical-disclosure" ${open === true || open === "true" ? "open" : ""}>
        <summary>${escapeHtml(title)}</summary>
        <div class="technical-disclosure__body">${md.render(content.trim())}</div>
      </details>
    `,
  );

  eleventyConfig.addPairedShortcode(
    "decision",
    (content, title, status = "accepted") => `
      <details class="decision-record">
        <summary>
          <span>${escapeHtml(title)}</span>
          <span class="decision-record__status">${escapeHtml(status)}</span>
        </summary>
        <div class="decision-record__body">${md.render(content.trim())}</div>
      </details>
    `,
  );

  eleventyConfig.addPairedShortcode(
    "architecture",
    (content, title, description = "") => `
      <figure class="architecture-diagram" data-architecture-diagram>
        <figcaption>
          <strong>${escapeHtml(title)}</strong>
          ${description ? `<span>${escapeHtml(description)}</span>` : ""}
        </figcaption>
        <pre class="architecture-diagram__source" data-mermaid-source><code>${escapeHtml(content.trim())}</code></pre>
        <div class="architecture-diagram__render" data-mermaid-render hidden aria-label="${escapeHtml(description || title)}"></div>
      </figure>
    `,
  );

  eleventyConfig.addShortcode(
    "architectureImage",
    (src, alt, title = "", description = "") => `
      <figure class="architecture-diagram architecture-diagram--image">
        ${title || description ? `<figcaption>
          ${title ? `<strong>${escapeHtml(title)}</strong>` : ""}
          ${description ? `<span>${escapeHtml(description)}</span>` : ""}
        </figcaption>` : ""}
        <img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" loading="lazy">
      </figure>
    `,
  );

  eleventyConfig.addFilter("readableDate", (dateObj) => {
    return DateTime.fromJSDate(dateObj).toFormat("dd LLL yyyy");
  });

  eleventyConfig.addFilter("dateRange", (start, end, status) => {
    if (!start) return "";
    const startText = formatPartialDate(start);
    const endText = end
      ? formatPartialDate(end)
      : ["ongoing", "active", "experiment"].includes(status)
        ? "Present"
        : "";
    return endText ? `${startText} – ${endText}` : startText;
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

  eleventyConfig.addFilter(
    "relatedEntries",
    (collection, inputPath, topics, technologies, explicit, limit = 3) =>
      relatedEntries(collection, inputPath, topics, technologies, explicit, limit),
  );

  eleventyConfig.addFilter("searchEntries", (collection = []) => {
    return collection
      .filter((item) => item.url && item.data?.title && isIndexed(item))
      .map((item) => {
        const tags = Array.isArray(item.data.tags) ? item.data.tags : [];
        const headings = [...String(item.templateContent ?? "").matchAll(/<h[2-4][^>]*>(.*?)<\/h[2-4]>/gi)]
          .map((match) => match[1].replace(/<[^>]*>/g, "").trim())
          .filter(Boolean);

        let type = "Page";
        if (item.data.type === "work" || tags.includes("work")) type = "Work";
        else if (item.data.type === "lab" || tags.includes("lab")) type = "Lab";
        else if (tags.includes("posts")) type = "Writing";

        return {
          title: item.data.title,
          url: item.url,
          type,
          summary: item.data.summary ?? item.data.description ?? "",
          tags: [
            ...tags.filter((tag) => tag !== "posts"),
            ...(item.data.topics ?? []),
            ...(item.data.technologies ?? []),
            item.data.company,
            item.data.role,
            item.data.status,
            item.data.stage,
            ...headings,
          ].filter(Boolean),
        };
      });
  });

  eleventyConfig.addCollection("posts", function (collectionApi) {
    return collectionApi.getFilteredByGlob("src/posts/*.md")
      .filter((post) => post.data.published || isDev)
      .sort((a, b) => b.date - a.date);
  });

  function workItems(collectionApi) {
    const all = collectionApi.getFilteredByGlob("src/work/*.md");
    validateStructuredCollection(all, "work");
    return sortStructuredContent(all.filter(isIndexed));
  }

  function labItems(collectionApi) {
    const all = collectionApi.getFilteredByGlob("src/lab/*.md");
    validateStructuredCollection(all, "lab");
    return sortStructuredContent(
      all.filter(isIndexed),
      ["active", "experiment", "completed", "paused", "archived"],
    );
  }

  eleventyConfig.addCollection("work", workItems);
  eleventyConfig.addCollection("lab", labItems);

  eleventyConfig.addCollection("featuredWork", function (collectionApi) {
    return workItems(collectionApi).filter((item) => item.data.featured).slice(0, 3);
  });

  eleventyConfig.addCollection("featuredLab", function (collectionApi) {
    return labItems(collectionApi).filter((item) => item.data.featured).slice(0, 4);
  });

  eleventyConfig.addGlobalData("buildTime", Date.now());
  eleventyConfig.addGlobalData("isDev", isDev);

  return {
    dir: {
      input: "src",
      output: "_site",
    },
  };
}
