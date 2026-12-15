export const WORK_STATUSES = ["shipped", "ongoing", "completed", "deprecated"];
export const LAB_STATUSES = ["active", "experiment", "paused", "completed", "archived"];
export const LAB_STAGES = ["idea", "prototype", "alpha", "beta", "usable", "mature"];
export const CONFIDENTIALITY = ["normal", "sanitized", "high-level"];
export const VISIBILITY = ["public", "unlisted"];
export const IMPACT_KINDS = [
  "metric",
  "scale",
  "business",
  "reliability",
  "developer-experience",
];
export const TOPICS = [
  "architecture",
  "automation",
  "cost-engineering",
  "data-modelling",
  "databases",
  "developer-experience",
  "developer-tooling",
  "distributed-systems",
  "game-systems",
  "incremental-computation",
  "knowledge-representation",
  "language-learning",
  "observability",
  "parsing",
  "platform-engineering",
  "programming-languages",
  "reliability",
  "simulation",
];

const LINK_FIELDS = ["source", "demo", "external", "talk", "article"];

function fail(item, message) {
  throw new Error(
    `Content validation failed for ${item.inputPath ?? "unknown file"}: ${message}`,
  );
}

function requireString(item, field) {
  const value = item.data?.[field];
  if (typeof value !== "string" || !value.trim()) {
    fail(item, `"${field}" is required and must be a non-empty string`);
  }
}

function requireArray(item, field) {
  const value = item.data?.[field];
  if (!Array.isArray(value) || value.length === 0) {
    fail(item, `"${field}" is required and must contain at least one value`);
  }
}

function validateEnum(item, field, values, required = false) {
  const value = item.data?.[field];
  if (value == null || value === "") {
    if (required) fail(item, `"${field}" is required`);
    return;
  }

  if (!values.includes(value)) {
    fail(item, `"${field}" must be one of: ${values.join(", ")}`);
  }
}

function validateArray(item, field) {
  const value = item.data?.[field];
  if (value == null) return;
  if (
    !Array.isArray(value) ||
    value.some((entry) => typeof entry !== "string" || !entry.trim())
  ) {
    fail(item, `"${field}" must be an array of non-empty strings`);
  }
}

function validateUrl(item, label, value) {
  if (value == null || value === "") return;

  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol)) {
      throw new Error("unsupported protocol");
    }
  } catch {
    fail(item, `"${label}" must be a valid http(s) URL`);
  }
}

function validateDate(item, field) {
  const value = item.data?.[field];
  if (value == null || value === "") return;
  if (value instanceof Date && !Number.isNaN(value.valueOf())) return;

  if (
    typeof value !== "string" ||
    !/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(value)
  ) {
    fail(item, `"${field}" must use YYYY, YYYY-MM, or YYYY-MM-DD`);
  }
}

export function validateStructuredCollection(items, expectedType) {
  const seenSlugs = new Set();

  for (const item of items) {
    const { data = {} } = item;

    if (seenSlugs.has(item.fileSlug)) {
      fail(item, `duplicate slug "${item.fileSlug}"`);
    }
    seenSlugs.add(item.fileSlug);

    requireString(item, "title");
    requireString(item, "summary");
    requireString(item, "type");
    requireString(item, "status");
    requireArray(item, "topics");

    if (data.type !== expectedType) {
      fail(item, `"type" must be "${expectedType}" inside src/${expectedType}/`);
    }

    validateArray(item, "topics");
    validateArray(item, "technologies");
    validateArray(item, "related");
    validateEnum(item, "visibility", VISIBILITY);
    validateDate(item, "date_started");
    validateDate(item, "date_ended");

    for (const topic of data.topics) {
      if (!TOPICS.includes(topic)) {
        fail(
          item,
          `unknown topic "${topic}". Add it deliberately to TOPICS in content-model.js first`,
        );
      }
    }

    if (data.summary.length > 160) {
      console.warn(
        `[content] ${item.inputPath}: summary is ${data.summary.length} characters; aim for <= 160`,
      );
    }

    if (data.order != null && !Number.isFinite(Number(data.order))) {
      fail(item, '"order" must be numeric');
    }
    if (data.featured != null && typeof data.featured !== "boolean") {
      fail(item, '"featured" must be boolean');
    }
    if (data.draft != null && typeof data.draft !== "boolean") {
      fail(item, '"draft" must be boolean');
    }

    if (data.links != null) {
      if (typeof data.links !== "object" || Array.isArray(data.links)) {
        fail(item, '"links" must be an object');
      }

      for (const field of LINK_FIELDS) {
        validateUrl(item, `links.${field}`, data.links?.[field]);
      }
    }

    validateUrl(item, "repository", data.repository);

    if (data.hero?.image && !data.hero?.alt) {
      fail(item, '"hero.alt" is required whenever "hero.image" is set');
    }

    if (data.impact != null) {
      if (typeof data.impact !== "object" || Array.isArray(data.impact)) {
        fail(item, '"impact" must be an object');
      }

      if (!IMPACT_KINDS.includes(data.impact?.kind)) {
        fail(item, `"impact.kind" must be one of: ${IMPACT_KINDS.join(", ")}`);
      }
      if (typeof data.impact?.value !== "string" || !data.impact.value.trim()) {
        fail(item, '"impact.value" is required when "impact" is present');
      }
    }

    if (expectedType === "work") {
      requireString(item, "company");
      requireString(item, "role");
      validateEnum(item, "status", WORK_STATUSES, true);
      validateEnum(item, "confidentiality", CONFIDENTIALITY, true);
    } else {
      validateEnum(item, "status", LAB_STATUSES, true);
      validateEnum(item, "stage", LAB_STAGES, true);
    }

    if (!data.technologies?.length) {
      console.warn(`[content] ${item.inputPath}: no technologies supplied`);
    }
  }

  return items;
}

export function isIndexed(item) {
  return item.data?.visibility !== "unlisted";
}

export function sortStructuredContent(items, statusOrder = []) {
  return [...items].sort((a, b) => {
    const orderA = Number(a.data.order ?? Number.MAX_SAFE_INTEGER);
    const orderB = Number(b.data.order ?? Number.MAX_SAFE_INTEGER);
    if (orderA !== orderB) return orderA - orderB;

    if (statusOrder.length) {
      const statusA = statusOrder.indexOf(a.data.status);
      const statusB = statusOrder.indexOf(b.data.status);
      const normalizedA = statusA === -1 ? Number.MAX_SAFE_INTEGER : statusA;
      const normalizedB = statusB === -1 ? Number.MAX_SAFE_INTEGER : statusB;
      if (normalizedA !== normalizedB) return normalizedA - normalizedB;
    }

    return (b.date?.valueOf?.() ?? 0) - (a.date?.valueOf?.() ?? 0);
  });
}

export function relatedEntries(
  collection,
  inputPath,
  topics = [],
  technologies = [],
  explicit = [],
  limit = 3,
) {
  const topicSet = new Set(topics ?? []);
  const technologySet = new Set(technologies ?? []);
  const explicitSet = new Set(explicit ?? []);

  return collection
    .filter((item) =>
      item.url &&
      item.inputPath !== inputPath &&
      isIndexed(item) &&
      ["work", "lab"].includes(item.data?.type)
    )
    .map((item) => {
      const sharedTopics = (item.data.topics ?? [])
        .filter((topic) => topicSet.has(topic));
      const sharedTechnologies = (item.data.technologies ?? [])
        .filter((technology) => technologySet.has(technology));

      return {
        item,
        score:
          (explicitSet.has(item.fileSlug) ? 100 : 0) +
          (sharedTopics.length * 5) +
          sharedTechnologies.length,
      };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) =>
      b.score - a.score || a.item.data.title.localeCompare(b.item.data.title)
    )
    .slice(0, limit)
    .map(({ item }) => item);
}
