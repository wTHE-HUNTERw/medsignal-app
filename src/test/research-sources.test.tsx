import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ResearchSources } from "@/components/ResearchSources";

describe("ResearchSources", () => {
  it("renders citations as safe external links and isolates Google suggestions", () => {
    render(
      <ResearchSources
        research={{
          sources: [
            { title: "IAEA", url: "https://www.iaea.org/" },
            { title: "Invalid", url: "javascript:alert(1)" },
          ],
          searchSuggestions: "<div>Google Search</div><script>alert(1)</script>",
        }}
      />,
    );
    expect(screen.getByRole("link", { name: "[1] IAEA" }).getAttribute("rel")).toBe(
      "noopener noreferrer",
    );
    expect(screen.queryByRole("link", { name: /Invalid/ })).toBeNull();
    const frame = screen.getByTitle("Sugerencias de Google Search");
    expect(frame.getAttribute("sandbox")).not.toContain("allow-scripts");
    expect(frame.getAttribute("sandbox")).not.toContain("allow-same-origin");
    expect(frame.getAttribute("srcdoc")).toContain("Content-Security-Policy");
  });
});
