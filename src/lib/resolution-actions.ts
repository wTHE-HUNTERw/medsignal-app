// Explicit customer actions, shared by the portal and server. A bare "sí" or
// "me quedó claro" must never be interpreted as successful equipment repair.
export const resolutionActions = {
  satisfied: "Confirmo que la falla quedó resuelta y estoy satisfecho con el resultado.",
  continue: "La falla sigue sin resolverse. Necesito otra solución segura.",
  maintenance: "No se resolvió a distancia. Solicito mantenimiento y la cita más próxima.",
} as const;

export function unresolvedFeedback(content: string) {
  return /\b(no funcion[oó]|sigue igual|sigue fallando|sigue sin funcionar|otra soluci[oó]n|no se resolvi[oó])\b/i.test(
    content,
  );
}
