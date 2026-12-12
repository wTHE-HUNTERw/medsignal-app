import { useEffect, useRef, type RefObject } from "react";

type Point = { x: number; y: number };
export type ClipTravel = Point & { gaze?: Point };
type Segment = { length: number; pointAt: (progress: number) => Point };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const damp = (value: number, goal: number, rate: number, dt: number) =>
  value + (goal - value) * (1 - Math.exp(-rate * dt));
const pointerRange = 390;
const fullAttentionRange = 150;
const pointerReach = 148;

function perimeter(left: number, top: number, right: number, bottom: number) {
  const radius = Math.min(76, (right - left) * 0.24, (bottom - top) * 0.24);
  const horizontal = right - left - 2 * radius;
  const vertical = bottom - top - 2 * radius;

  function line(x: number, y: number, dx: number, dy: number): Segment {
    return { length: Math.hypot(dx, dy), pointAt: p => ({ x: x + dx * p, y: y + dy * p }) };
  }

  function bend(x: number, y: number, angle: number): Segment {
    return {
      length: radius * Math.PI / 2,
      pointAt: (p) => {
        const theta = angle + p * Math.PI / 2;
        return { x: x + Math.cos(theta) * radius, y: y + Math.sin(theta) * radius };
      },
    };
  }

  const segments = [
    line(right - radius, bottom, -horizontal, 0),
    bend(left + radius, bottom - radius, Math.PI / 2),
    line(left, bottom - radius, 0, -vertical),
    bend(left + radius, top + radius, Math.PI),
    line(left + radius, top, horizontal, 0),
    bend(right - radius, top + radius, Math.PI * 1.5),
    line(right, top + radius, 0, vertical),
    bend(right - radius, bottom - radius, 0),
  ];
  const length = segments.reduce((sum, segment) => sum + segment.length, 0);

  return {
    length,
    at(distance: number) {
      if (!length) return { x: right, y: bottom };
      let remaining = distance % length;
      for (const segment of segments) {
        if (remaining < segment.length) return segment.pointAt(remaining / segment.length);
        remaining -= segment.length;
      }
      return { x: right - radius, y: bottom };
    },
  };
}

/** Moves the closed clip relative to its dock. The guide and dragging own the main transform. */
export function useClipRoaming({
  container,
  dock,
  enabled,
  paused,
  startDelay,
}: {
  container: RefObject<HTMLElement | null>;
  dock: Point | null;
  enabled: boolean;
  paused: boolean;
  startDelay: { current: number };
}) {
  const travel = useRef<ClipTravel>({ x: 0, y: 0 });
  const pausedRef = useRef(paused);
  useEffect(() => { pausedRef.current = paused; }, [paused]);
  const dockX = dock?.x;
  const dockY = dock?.y;

  useEffect(() => {
    const clip = container.current;
    if (!enabled || !clip || dockX === undefined || dockY === undefined) return;
    const element = clip;
    const anchor = { x: dockX, y: dockY };
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const compact = window.innerWidth < 640;
    const width = element.offsetWidth;
    const height = element.offsetHeight;
    const left = 16;
    const right = Math.max(left, window.innerWidth - width - 16);
    const bottom = Math.max(12, window.innerHeight - height - 16);
    const top = Math.min(bottom, compact ? 76 : 88);
    const track = perimeter(left, top, right, bottom);
    const position = { ...anchor };
    const cruisingSpeed = compact ? 46 : clamp(track.length / 55, 50, 78);
    const pointerClearance = Math.max(width, height) / 2 + 16;
    let pointer: Point | undefined;
    let frame = 0;
    let previousTime = 0;
    let remainingDelay = startDelay.current / 1_000;
    let distance = 0;
    let speed = 0;
    startDelay.current = 4000;

    function updateGaze() {
      if (!pointer) {
        travel.current.gaze = undefined;
        return;
      }
      const dx = pointer.x - position.x - width / 2;
      const dy = pointer.y - position.y - height / 2;
      const gap = Math.max(1, Math.hypot(dx, dy));
      const attention = Math.min(gap / 86, 1, 350 / gap);
      travel.current.gaze = { x: dx / gap * attention, y: dy / gap * attention };
    }

    function tick(now: number) {
      if (document.hidden || motion.matches) {
        frame = 0;
        return;
      }
      frame = requestAnimationFrame(tick);
      const dt = previousTime ? clamp((now - previousTime) / 1000, 0.001, 0.05) : 1 / 60;
      previousTime = now;
      const typing = document.activeElement?.matches("input, textarea, select, [contenteditable]");
      if (pausedRef.current || typing) {
        travel.current.x = travel.current.y = 0;
        updateGaze();
        speed = 0;
        return;
      }

      remainingDelay = Math.max(0, remainingDelay - dt);
      const target = remainingDelay ? { ...anchor } : track.at(distance);
      let pace = cruisingSpeed;

      // Slow the tour as the clip approaches the pointer. Use the current
      // clip position for attention so it can stay nearby instead of passing by.
      if (pointer) {
        const pointerDistance = Math.hypot(
          pointer.x - position.x - width / 2,
          pointer.y - position.y - height / 2,
        );
        const falloff = clamp((pointerDistance - fullAttentionRange) / (pointerRange - fullAttentionRange), 0, 1);
        const attention = 1 - falloff * falloff * (3 - 2 * falloff);
        const dx = pointer.x - target.x - width / 2;
        const dy = pointer.y - target.y - height / 2;
        const gap = Math.hypot(dx, dy);
        if (gap > pointerClearance) {
          const reach = Math.min(pointerReach, gap - pointerClearance) * attention;
          target.x += dx / gap * reach;
          target.y += dy / gap * reach;
        }
        pace *= 1 - 0.82 * attention;
      }

      if (!remainingDelay) {
        speed = damp(speed, pace, 2.7, dt);
        distance += speed * dt;
      }

      const lastX = position.x;
      const lastY = position.y;
      const dx = damp(lastX, clamp(target.x, left, right), 3.8, dt) - lastX;
      const dy = damp(lastY, clamp(target.y, top, bottom), 3.8, dt) - lastY;
      const step = Math.hypot(dx, dy);
      const maxStep = (cruisingSpeed + 34) * dt;
      const scale = step > maxStep ? maxStep / step : 1;
      position.x += dx * scale;
      position.y += dy * scale;
      element.style.translate = (position.x - anchor.x).toFixed(2) + "px " +
        (position.y - anchor.y).toFixed(2) + "px";
      travel.current.x = clamp((position.x - lastX) / (dt * 130), -1, 1);
      travel.current.y = clamp((position.y - lastY) / (dt * 130), -1, 1);
      updateGaze();
    }

    function updatePointer(event: PointerEvent) {
      if (event.pointerType === "mouse") pointer = { x: event.clientX, y: event.clientY };
    }

    function clearPointer(event: PointerEvent) {
      if (!event.relatedTarget) pointer = undefined;
    }

    function syncMotion() {
      cancelAnimationFrame(frame);
      frame = 0;
      previousTime = 0;
      if (motion.matches) {
        Object.assign(position, anchor);
        distance = 0;
        speed = 0;
        element.style.removeProperty("translate");
        travel.current = { x: 0, y: 0 };
      } else if (!document.hidden) {
        frame = requestAnimationFrame(tick);
      }
    }

    window.addEventListener("pointermove", updatePointer, { passive: true });
    window.addEventListener("pointerout", clearPointer);
    document.addEventListener("visibilitychange", syncMotion);
    motion.addEventListener("change", syncMotion);
    syncMotion();
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", updatePointer);
      window.removeEventListener("pointerout", clearPointer);
      document.removeEventListener("visibilitychange", syncMotion);
      motion.removeEventListener("change", syncMotion);
      element.style.removeProperty("translate");
      travel.current = { x: 0, y: 0 };
    };
  }, [container, dockX, dockY, enabled, startDelay]);

  return travel;
}
