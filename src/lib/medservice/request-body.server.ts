import { ensure } from "./domain";

/** Enforce bytes while streaming, not after allocating an unbounded body. */
export async function boundedBody(request: Request, maxBytes: number): Promise<Uint8Array> {
  const declared = request.headers.get("content-length");
  if (declared !== null)
    ensure(
      /^\d+$/.test(declared) && Number(declared) <= maxBytes,
      413,
      "PAYLOAD_TOO_LARGE",
      "La solicitud excede el límite.",
    );
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        ensure(false, 413, "PAYLOAD_TOO_LARGE", "La solicitud excede el límite.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}
