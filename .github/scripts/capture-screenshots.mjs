import { mkdir, readFile, writeFile } from "node:fs/promises";
import { chromium } from "playwright";

const [
  baseUrl = "http://127.0.0.1:4173",
  pagesFile = "changed-pages.txt",
  outputDir = "screenshots",
  headSha = "preview",
] = process.argv.slice(2);

const pages = (await readFile(pagesFile, "utf8"))
  .split("\n")
  .map((page) => page.trim())
  .filter(Boolean);

await mkdir(outputDir, { recursive: true });

const browser = await chromium.launch();
const manifest = [];
const revision = headSha.slice(0, 8);

function slugFor(url) {
  if (url === "/") return "home";
  return url
    .replace(/^\//, "")
    .replace(/\/$/, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/-+/g, "-") || "page";
}

async function capture(url, viewport, outputFile, mobile = false) {
  const page = await browser.newPage({
    viewport,
    deviceScaleFactor: 1,
    isMobile: mobile,
    hasTouch: mobile,
    colorScheme: "dark",
    reducedMotion: "reduce",
  });

  await page.goto(new URL(url, baseUrl).href, {
    waitUntil: "networkidle",
    timeout: 30_000,
  });

  await page.evaluate(() => document.fonts?.ready);
  await page.screenshot({
    path: outputFile,
    fullPage: true,
    animations: "disabled",
  });
  await page.close();
}

try {
  for (const url of pages) {
    const slug = slugFor(url);
    const desktop = `${slug}-${revision}-desktop.png`;
    const mobile = `${slug}-${revision}-mobile.png`;

    console.log(`Capturing ${url}`);

    await capture(
      url,
      { width: 1440, height: 1000 },
      `${outputDir}/${desktop}`,
    );
    await capture(
      url,
      { width: 390, height: 844 },
      `${outputDir}/${mobile}`,
      true,
    );

    manifest.push({ url, desktop, mobile });
  }
} finally {
  await browser.close();
}

await writeFile(
  `${outputDir}/manifest.json`,
  JSON.stringify({ revision, pages: manifest }, null, 2),
);

console.log(`Captured ${manifest.length} page(s) in desktop and mobile sizes.`);
