import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { AppError, ensure } from "./domain";
import { hash } from "./crypto.server";

export const mimeTypes = ["image/jpeg", "image/png", "image/webp"] as const;
export const maxImageBytes = 5 * 1024 * 1024;
const bucket = "case-photos";

function sniff(bytes: Buffer) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return "image/png";
  if (
    bytes.subarray(0, 4).toString("latin1") === "RIFF" &&
    bytes.subarray(8, 12).toString("latin1") === "WEBP"
  )
    return "image/webp";
  return null;
}

// Worker runtime has no native image codecs, so photos are checked by signature and stored as uploaded.
export class Attachments {
  async sanitize(bytes: Buffer, expected: string) {
    ensure(
      sniff(bytes) === expected,
      415,
      "INVALID_IMAGE",
      "El archivo no coincide con el formato indicado.",
    );
    return { bytes, digest: hash(bytes), mimeType: expected };
  }

  async put(key: string, bytes: Buffer, mimeType = "image/jpeg") {
    const { error } = await supabaseAdmin.storage
      .from(bucket)
      .upload(key, bytes, { contentType: mimeType, upsert: false });
    if (error) throw new AppError(502, "STORAGE_UNAVAILABLE", "No se pudo guardar la fotografía.");
  }

  async get(key: string) {
    const { data, error } = await supabaseAdmin.storage.from(bucket).download(key);
    ensure(data && !error, 404, "ATTACHMENT_NOT_FOUND", "El archivo no está disponible.");
    return Buffer.from(await data.arrayBuffer());
  }

  async remove(key: string) {
    await supabaseAdmin.storage.from(bucket).remove([key]);
  }
}
