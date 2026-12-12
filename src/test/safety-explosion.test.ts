import { describe, expect, it } from "vitest";
import { safetySignals } from "@/lib/medservice/domain";

describe("señales de seguridad", () => {
  it('reconoce "explotó" en mayúsculas y sin acento como riesgo', () => {
    expect(safetySignals(["TE ESTOY DICIENDO QUE EXPLOTO"]).map((s) => s.code)).toContain(
      "EXPLOSION",
    );
    expect(safetySignals(["El equipo explotó"]).map((s) => s.code)).toContain("EXPLOSION");
  });
  it("no marca riesgo en un reporte sin explosión", () => {
    expect(safetySignals(["No enciende la pantalla"])).toEqual([]);
  });
});
