(() => {
  const navToggle = document.querySelector("[data-nav-toggle]");
  const nav = document.querySelector("[data-nav]");

  navToggle?.addEventListener("click", () => {
    const isOpen = nav?.classList.toggle("open") ?? false;
    navToggle.setAttribute("aria-expanded", String(isOpen));
  });

  const backdrop = document.querySelector("[data-command-palette]");
  const input = document.querySelector("[data-command-input]");
  const resultsRoot = document.querySelector("[data-command-results]");
  const triggers = document.querySelectorAll("[data-command-trigger]");
  const rawIndex = document.getElementById("site-search-data")?.textContent ?? "[]";

  let entries = [];
  try {
    entries = JSON.parse(rawIndex);
  } catch {
    entries = [];
  }

  const aliases = [
    { command: "whoami", title: "About", url: "/about/", type: "Command", summary: "Open the about page" },
    { command: "resume", title: "Résumé", url: "/resume/", type: "Command", summary: "Open the résumé" },
    { command: "work", title: "Work", url: "/work/", type: "Command", summary: "Browse engineering work" },
    { command: "lab", title: "Lab", url: "/lab/", type: "Command", summary: "Browse projects and experiments" },
    { command: "writing", title: "Writing", url: "/posts/", type: "Command", summary: "Browse writing" },
  ];

  let visibleResults = [];
  let activeIndex = 0;

  const normalise = (value) => String(value ?? "").toLowerCase().trim();

  function score(entry, query) {
    if (!query) return entry.url === "/" ? -1 : 1;
    const title = normalise(entry.title);
    const summary = normalise(entry.summary);
    const tags = normalise((entry.tags ?? []).join(" "));
    let value = 0;
    if (title === query) value += 20;
    if (title.startsWith(query)) value += 10;
    if (title.includes(query)) value += 7;
    if (tags.includes(query)) value += 4;
    if (summary.includes(query)) value += 2;
    return value;
  }

  function getResults(query) {
    const q = normalise(query);
    const aliasMatches = aliases
      .filter((entry) => !q || entry.command.includes(q) || normalise(entry.title).includes(q))
      .map((entry) => ({ ...entry, score: q === entry.command ? 30 : 8 }));

    const pageMatches = entries
      .map((entry) => ({ ...entry, score: score(entry, q) }))
      .filter((entry) => entry.score > 0);

    const deduped = new Map();
    [...aliasMatches, ...pageMatches]
      .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
      .forEach((entry) => {
        if (!deduped.has(entry.url)) deduped.set(entry.url, entry);
      });

    return [...deduped.values()].slice(0, 8);
  }

  function render(query = "") {
    if (!resultsRoot) return;
    visibleResults = getResults(query);
    activeIndex = Math.min(activeIndex, Math.max(visibleResults.length - 1, 0));
    resultsRoot.replaceChildren();

    if (!visibleResults.length) {
      const empty = document.createElement("p");
      empty.className = "command-empty";
      empty.textContent = "No matching pages.";
      resultsRoot.append(empty);
      return;
    }

    visibleResults.forEach((entry, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "command-result";
      if (index === activeIndex) button.classList.add("active");

      const copy = document.createElement("span");
      copy.className = "command-result__copy";

      const heading = document.createElement("strong");
      heading.textContent = entry.type === "Command" ? `> ${entry.command}` : entry.title;

      const meta = document.createElement("span");
      meta.textContent = entry.type === "Command"
        ? entry.summary
        : [entry.type, entry.summary].filter(Boolean).join(" · ");

      const arrow = document.createElement("span");
      arrow.className = "command-result__arrow";
      arrow.textContent = "↵";

      copy.append(heading, meta);
      button.append(copy, arrow);

      button.addEventListener("mouseenter", () => {
        activeIndex = index;
        updateActive();
      });
      button.addEventListener("click", () => {
        window.location.href = entry.url;
      });

      resultsRoot.append(button);
    });
  }

  function updateActive() {
    resultsRoot?.querySelectorAll(".command-result").forEach((element, index) => {
      element.classList.toggle("active", index === activeIndex);
    });
  }

  function openPalette() {
    if (!backdrop || !input) return;
    backdrop.hidden = false;
    document.body.classList.add("palette-open");
    input.value = "";
    activeIndex = 0;
    render();
    requestAnimationFrame(() => input.focus());
  }

  function closePalette() {
    if (!backdrop) return;
    backdrop.hidden = true;
    document.body.classList.remove("palette-open");
  }

  triggers.forEach((trigger) => trigger.addEventListener("click", openPalette));

  backdrop?.addEventListener("click", (event) => {
    if (event.target === backdrop) closePalette();
  });

  input?.addEventListener("input", () => {
    activeIndex = 0;
    render(input.value);
  });

  document.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      backdrop?.hidden ? openPalette() : closePalette();
      return;
    }

    if (backdrop?.hidden !== false) return;

    if (event.key === "Escape") {
      event.preventDefault();
      closePalette();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      activeIndex = (activeIndex + 1) % Math.max(visibleResults.length, 1);
      updateActive();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      activeIndex = (activeIndex - 1 + Math.max(visibleResults.length, 1)) % Math.max(visibleResults.length, 1);
      updateActive();
    } else if (event.key === "Enter" && visibleResults[activeIndex]) {
      event.preventDefault();
      window.location.href = visibleResults[activeIndex].url;
    }
  });
})();
