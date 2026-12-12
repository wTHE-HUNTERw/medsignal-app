const key = "medservice.guide.session.v1";
export type GuideSession = { mode: "active" | "paused" | "satisfied"; path: string; index: number };
export function readGuideSession(): GuideSession | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) ?? "null");
    return value &&
      ["active", "paused", "satisfied"].includes(value.mode) &&
      typeof value.path === "string" &&
      Number.isInteger(value.index) &&
      value.index >= 0
      ? value
      : null;
  } catch {
    return null;
  }
}
export function saveGuideSession(value: GuideSession) {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Help also works without storage. */
  }
}
export function guideNavigation(path: string) {
  const current = readGuideSession();
  const newReport = path.startsWith("/r/") || path.startsWith("/serie/");
  if (newReport || current?.mode === "active") {
    saveGuideSession({ mode: "active", path, index: current?.path === path ? current.index : 0 });
    try {
      sessionStorage.removeItem("medservice.mascot.dismissed");
    } catch {
      /* optional */
    }
  }
}
