const diagrams = [...document.querySelectorAll("[data-architecture-diagram]")];

if (diagrams.length) {
  try {
    const module = await import(
      "https://cdn.jsdelivr.net/npm/mermaid@12.4.1/+esm"
    );
    const mermaid = module.default;

    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      theme: "dark",
      fontFamily: "Fantasque Sans Mono, monospace",
    });

    for (const [index, figure] of diagrams.entries()) {
      const source = figure.querySelector("[data-mermaid-source]");
      const target = figure.querySelector("[data-mermaid-render]");
      if (!source || !target) continue;

      const diagram = source.textContent.trim();
      const id = `mermaid-${index}-${Math.random().toString(36).slice(2)}`;

      try {
        const { svg, bindFunctions } = await mermaid.render(id, diagram);
        target.innerHTML = svg;
        target.hidden = false;
        source.hidden = true;
        bindFunctions?.(target);
      } catch (error) {
        figure.dataset.diagramError = "true";
        console.warn("Unable to render Mermaid diagram", error);
      }
    }
  } catch (error) {
    console.warn("Unable to load Mermaid; leaving diagram source visible", error);
  }
}
