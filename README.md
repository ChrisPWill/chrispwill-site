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

The site is static-first. Eleventy renders the main experience; small client-side enhancements provide command-palette search, keyboard navigation, mobile navigation, and Mermaid rendering when a page contains a diagram.

- `src/posts/*.md` — writing.
- `src/work/*.md` — engineering case studies.
- `src/lab/*.md` — projects and experiments.
- `src/about.md` — personal introduction.
- `src/resume.md` — detailed résumé.

Work and Lab content is validated during development/PR builds and is derived automatically into indexes, homepage sections, search, and related-content suggestions.

See [docs/content-model.md](docs/content-model.md) for the Work/Lab authoring contract.

The command palette opens with `Cmd+K` / `Ctrl+K`.

## Platform (app.chrispwill.com)

`platform/` holds the logged-in side of the site: an AWS backend with Google and passkey sign-in, where mini-apps will live. It deploys separately from the static site. See [platform/README.md](platform/README.md).
