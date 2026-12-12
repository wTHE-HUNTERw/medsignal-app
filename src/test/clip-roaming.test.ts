import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useClipRoaming } from "@/components/useClipRoaming";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("follows a faraway mouse at a capped speed and stops outside the click target", () => {
  vi.stubGlobal("innerWidth", 1440);
  vi.stubGlobal("innerHeight", 900);
  vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  let pendingFrame: FrameRequestCallback | undefined;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    pendingFrame = callback;
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {
    pendingFrame = undefined;
  });

  const clip = document.createElement("aside");
  Object.defineProperties(clip, {
    offsetWidth: { value: 80 },
    offsetHeight: { value: 90 },
  });
  const container = { current: clip };
  const startDelay = { current: 4_000 };
  const dock = { x: 1344, y: 794 };
  const { rerender } = renderHook(
    ({ paused }: { paused: boolean }) =>
      useClipRoaming({ container, dock, enabled: true, paused, startDelay }),
    { initialProps: { paused: false } },
  );

  let clock = 1;
  function advance(seconds: number) {
    for (let i = 0; i < seconds * 60; i++) {
      clock += 1_000 / 60;
      pendingFrame?.(clock);
    }
  }

  function moveMouse(x: number, y: number) {
    const move = new MouseEvent("pointermove", { clientX: x, clientY: y });
    Object.defineProperty(move, "pointerType", { value: "mouse" });
    window.dispatchEvent(move);
  }

  function gapToMouse(x: number, y: number) {
    const [dx = 0, dy = 0] = (clip.style.translate || "")
      .split(" ")
      .map((value) => parseFloat(value) || 0);
    return Math.hypot(dock.x + 40 + dx - x, dock.y + 45 + dy - y);
  }

  const pointer = { x: 110, y: 130 };
  moveMouse(pointer.x, pointer.y);
  const initialGap = gapToMouse(pointer.x, pointer.y);
  expect(initialGap).toBeGreaterThan(1_000);
  advance(3);
  const distanceCovered = initialGap - gapToMouse(pointer.x, pointer.y);
  expect(distanceCovered).toBeGreaterThan(100);
  expect(distanceCovered).toBeLessThanOrEqual(121);
  advance(40);
  expect(gapToMouse(pointer.x, pointer.y)).toBeCloseTo(57, 1);

  rerender({ paused: true });
  const stopped = clip.style.translate;
  moveMouse(1250, 780);
  advance(3);
  expect(clip.style.translate).toBe(stopped);
});
