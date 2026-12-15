import { execFileSync } from "node:child_process";
import {
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join, relative, sep } from "node:path";

const [baseSha, headSha, siteDir = "_site", outputFile = "changed-pages.txt"] =
  process.argv.slice(2);

if (!baseSha || !headSha) {
  console.error(
    "Usage: node changed-pages.mjs <base-sha> <head-sha> [site-dir] [output-file]",
  );
  process.exit(1);
}

const diff = execFileSync(
  "git",
  ["diff", "--name-only", `${baseSha}...${headSha}`],
  { encoding: "utf8" },
);

const changedFiles = diff
  .split("\n")
  .map((file) => file.trim())
  .filter(Boolean);

const pages = new Set();

function walk(directory) {
  if (!existsSync(directory)) return [];

  return readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

function urlForOutputFile(file) {
  const outputPath = relative(siteDir, file).split(sep).join("/");

  if (outputPath === "index.html") return "/";
  if (outputPath.endsWith("/index.html")) {
    return `/${outputPath.slice(0, -"index.html".length)}`;
  }

  return null;
}

function outputFileForUrl(url) {
  if (url === "/") return join(siteDir, "index.html");
  return join(siteDir, url.replace(/^\//, ""), "index.html");
}

function add(url) {
  if (!url) return;
  if (existsSync(outputFileForUrl(url))) pages.add(url);
}

function addAllPages() {
  for (const file of walk(siteDir)) {
    if (!file.endsWith("index.html")) continue;
    const url = urlForOutputFile(file);
    if (url) pages.add(url);
  }
}

function addAllUnder(prefix) {
  for (const file of walk(siteDir)) {
    if (!file.endsWith("index.html")) continue;
    const url = urlForOutputFile(file);
    if (url?.startsWith(prefix) && url !== prefix) pages.add(url);
  }
}

function frontmatterPermalink(file) {
  if (!existsSync(file)) return null;

  const source = readFileSync(file, "utf8");
  const frontmatter = source.match(/^---\s*\n([\s\S]*?)\n---/);
  if (!frontmatter) return null;

  const permalink = frontmatter[1].match(/^permalink:\s*["']?([^"'\n]+)["']?\s*$/m);
  if (!permalink) return null;

  const value = permalink[1].trim();
  if (!value.startsWith("/")) return null;
  return value.endsWith("/") ? value : `${value}/`;
}

function contentUrl(file, directory) {
  const custom = frontmatterPermalink(file);
  if (custom) return custom;

  const basename = file
    .replace(new RegExp(`^src/${directory}/`), "")
    .replace(/\.(md|njk|html)$/, "");

  if (basename === "index") return `/${directory}/`;
  return `/${directory}/${basename}/`;
}

const changesEverything = changedFiles.some((file) =>
  file === "eleventy.config.js" ||
  file === "deno.json" ||
  file === "deno.lock" ||
  file.startsWith("src/css/") ||
  file.startsWith("src/js/") ||
  file.startsWith("src/fonts/") ||
  file === "src/_includes/layout.njk" ||
  (file.startsWith("src/_includes/") &&
    ![
      "src/_includes/post.njk",
      "src/_includes/postlist.njk",
      "src/_includes/collection-card.njk",
    ].includes(file))
);

if (changesEverything) {
  addAllPages();
} else {
  for (const file of changedFiles) {
    if (file === "src/index.njk") add("/");
    else if (file === "src/about.md") add("/about/");
    else if (file === "src/resume.md") add("/resume/");
    else if (file === "src/posts/index.njk") add("/posts/");
    else if (file === "src/work/index.njk") add("/work/");
    else if (file === "src/lab/index.njk") add("/lab/");
    else if (file === "src/_includes/post.njk") addAllUnder("/posts/");
    else if (file === "src/_includes/postlist.njk") {
      add("/");
      add("/posts/");
    } else if (file === "src/_includes/collection-card.njk") {
      add("/");
      add("/work/");
      add("/lab/");
    } else if (/^src\/posts\/.*\.(md|njk|html)$/.test(file)) {
      add(contentUrl(file, "posts"));
      add("/");
      add("/posts/");
    } else if (/^src\/work\/.*\.(md|njk|html)$/.test(file)) {
      add(contentUrl(file, "work"));
      add("/");
      add("/work/");
    } else if (/^src\/lab\/.*\.(md|njk|html)$/.test(file)) {
      add(contentUrl(file, "lab"));
      add("/");
      add("/lab/");
    }
  }
}

const priority = ["/", "/work/", "/lab/", "/posts/", "/about/", "/resume/"];
const orderedPages = [...pages].sort((a, b) => {
  const aPriority = priority.indexOf(a);
  const bPriority = priority.indexOf(b);

  if (aPriority !== -1 || bPriority !== -1) {
    if (aPriority === -1) return 1;
    if (bPriority === -1) return -1;
    return aPriority - bPriority;
  }

  return a.localeCompare(b);
});

writeFileSync(
  outputFile,
  orderedPages.length ? `${orderedPages.join("\n")}\n` : "",
);

console.log(
  orderedPages.length
    ? `Pages selected for screenshots:\n${orderedPages.join("\n")}`
    : "No rendered pages were affected by this change.",
);
