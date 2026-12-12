import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HomeShowcase } from "@/components/HomeShowcase";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement | null = null;
let root: Root | null = null;

function renderHome(demo = true) {
  const onNavigate = vi.fn();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root?.render(<HomeShowcase onNavigate={onNavigate} demo={demo} />);
  });
  return { container, onNavigate };
}

function findButton(rootEl: HTMLElement, pattern: RegExp): HTMLButtonElement {
  const button = Array.from(rootEl.querySelectorAll("button")).find((el) =>
    pattern.test(el.textContent || el.getAttribute("aria-label") || ""),
  );
  if (!button) throw new Error(`Button not found: ${pattern}`);
  return button;
}

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  act(() => {
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

afterEach(() => {
  if (root) {
    act(() => {
      root?.unmount();
    });
  }
  container?.remove();
  root = null;
  container = null;
});

describe("HomeShowcase", () => {
  it("renders the start interface with hero highlights, workflow steps, and demo equipment", () => {
    const { container: rootEl } = renderHome(true);

    const h1 = rootEl.querySelector("h1");
    expect(h1).toHaveTextContent(/reporta fallas en equipo médico/i);
    expect(rootEl).toHaveTextContent(/escalamiento automático p1/i);
    expect(rootEl).toHaveTextContent(/cómo funciona medservice/i);
    expect(rootEl).toHaveTextContent(/ultrago 200/i);
  });

  it.each([
    ["Monitor multiparámetro V12", "V12-000112", "demo-monitor-v12-000112"],
    ["RespiraPro S4", "RP4-000111", "demo-respirapro-s4-rp4-000111"],
  ])("abre %s por serie y por QR desde la portada", (name, serialNumber, qrToken) => {
    const { container: rootEl, onNavigate } = renderHome(true);
    const page = within(rootEl);

    act(() => {
      page.getByRole("button", { name: "Reportar " + name + " por serie" }).click();
    });
    expect(onNavigate).toHaveBeenLastCalledWith("/serie/" + serialNumber);
    act(() => {
      page.getByRole("button", { name: "Abrir QR de " + name }).click();
    });
    expect(onNavigate).toHaveBeenLastCalledWith("/r/" + qrToken);
  });

  it("switches hero slides when clicking slide controls", () => {
    const { container: rootEl } = renderHome(true);

    act(() => {
      findButton(rootEl, /siguiente diapositiva/i).click();
    });

    expect(rootEl.querySelector("h1")).toHaveTextContent(/coordina cada visita de servicio/i);
  });

  it("navigates to serial and QR routes from the quick lookup form", () => {
    const { container: rootEl, onNavigate } = renderHome(true);

    const input = rootEl.querySelector<HTMLInputElement>("input[name='serial']");
    if (!input) throw new Error("Lookup input not found");

    setInputValue(input, "UG2-001847");
    act(() => {
      findButton(rootEl, /buscar equipo/i).click();
    });
    expect(onNavigate).toHaveBeenCalledWith("/serie/UG2-001847");

    act(() => {
      findButton(rootEl, /código o enlace qr/i).click();
    });
    setInputValue(input, "https://example.com/r/demo-ultrago-200-ug2-001847");
    act(() => {
      findButton(rootEl, /buscar equipo/i).click();
    });
    expect(onNavigate).toHaveBeenCalledWith("/r/demo-ultrago-200-ug2-001847");
  });
});
