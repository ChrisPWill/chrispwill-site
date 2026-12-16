# chrispwill.com

Personal website for Chris Williams, built with Eleventy.

## Development

```sh
deno task serve
```

Production build:

```sh
deno task build
```

## Site structure

The site is intentionally static-first. Eleventy renders the main experience; `src/js/site.js` progressively enhances it with the command palette, keyboard navigation and mobile navigation.

The redesign separates content into a few clear surfaces:

- `src/posts/*.md` — published writing.
- `src/work/*.md` — engineering case studies.
- `src/lab/*.md` — projects and experiments.
- `src/about.md` — short personal introduction.
- `src/resume.md` — detailed résumé.

Work and Lab are wired up but intentionally contain no generated entries yet. Adding those entries is a separate content pass.

A future Work entry can use frontmatter such as:

```yaml
---
title: Example
tags: ["work"]
summary: Short summary.
technologies: ["Example"]
status: Shipped
order: 1
layout: layout.njk
---
```

Lab entries follow the same shape with `tags: ["lab"]`.

The command palette automatically indexes rendered pages and structured content. Open it with `Cmd+K` / `Ctrl+K`.

## Platform (app.chrispwill.com)

`platform/` holds the logged-in side of the site: an AWS backend with Google and passkey sign-in, where mini-apps will live. It deploys separately from the static site. See [platform/README.md](platform/README.md).
