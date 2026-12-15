# Work and Lab content model

Work and Lab entries are Markdown-first and support both short entries and deep technical case studies.

## Publishing lifecycle

- Set `draft: true` while an entry is being written.
- Drafts render during `deno task serve` and PR visual previews.
- Drafts are completely excluded from production builds.
- Use `{% todo "what is missing" %}` inside drafts. If a TODO survives after the page is published, the production build fails.
- `visibility: unlisted` renders a page but removes it from indexes, search, related-content suggestions, and search-engine indexing.

## Work frontmatter

Required:

```yaml
---
layout: work.njk
title: ""
summary: ""
type: work
status: ongoing
company: ""
role: ""
topics: []
confidentiality: sanitized
draft: true
visibility: public
---
```

Work statuses: `shipped`, `ongoing`, `completed`, `deprecated`.

Confidentiality:

- `normal` — publicly describable.
- `sanitized` — implementation details may be generalized.
- `high-level` — only broad problem/approach/outcome information should be shown.

Optional Work metadata: `scope`, `featured`, `order`, dates, technologies, impact, links, hero media, and explicit related slugs.

## Lab frontmatter

Required:

```yaml
---
layout: lab.njk
title: ""
summary: ""
type: lab
status: active
stage: prototype
topics: []
draft: true
visibility: public
---
```

Lab statuses: `active`, `experiment`, `paused`, `completed`, `archived`.

Stages: `idea`, `prototype`, `alpha`, `beta`, `usable`, `mature`.

## Dates

Use quoted partial ISO dates, for example:

```yaml
date_started: "2026-01"
date_ended: "2026-07"
```

Dates appear on detailed pages but are intentionally not prominent on homepage/Lab cards.

## Technologies and topics

Technologies are concrete tools such as `Rust`, `Temporal`, or `DynamoDB`.

Topics are controlled conceptual tags used for discovery and relationships. The canonical list lives in `content-model.js`; add a new topic there deliberately rather than introducing near-duplicates.

## Impact

```yaml
impact:
  kind: metric
  value: "Projected infrastructure cost reduction of more than 50%"
```

Impact kinds: `metric`, `scale`, `business`, `reliability`, `developer-experience`.

## Progressive disclosure

```liquid
{% disclosure "Implementation detail" %}
Markdown goes here.
{% enddisclosure %}
```

Decision records:

```liquid
{% decision "Use durable workflow orchestration", "accepted" %}
### Context
...

### Decision
...

### Trade-offs
...
{% enddecision %}
```

## Architecture diagrams

Mermaid is the default:

```liquid
{% architecture "Compilation flow", "Conceptual architecture; implementation details omitted." %}
flowchart LR
  source --> parser --> ir --> semantic
{% endarchitecture %}
```

The raw Mermaid source is the no-JavaScript fallback. When JavaScript is available, Mermaid is loaded lazily and replaced with SVG.

When Mermaid is not expressive enough, use custom SVG/HTML directly or:

```liquid
{% architectureImage "/img/example.svg", "Accessible description", "Diagram title", "Optional caption" %}
```

## Recommended page shapes

Work: Overview → Problem → Constraints → My role → Approach → Architecture → Key decisions → Outcome → Lessons.

Lab: Why → What it does → Current state → Architecture → Interesting decisions → Roadmap → What I learned.

Only include sections that genuinely add information.

## Automatic behavior

Adding a valid Work/Lab Markdown file automatically updates:

- Work/Lab indexes
- homepage featured sections when `featured: true`
- command-palette search
- related-content suggestions from explicit relationships, shared topics, and shared technologies

Runtime validation in `content-model.js` enforces the contract. JSON Schemas in `schemas/` are provided for editor/tooling support.
