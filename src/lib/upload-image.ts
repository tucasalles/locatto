import { supabase } from "@/integrations/supabase/client";

const PROFESSIONAL_PHOTOS_BUCKET = "professional-photos";
const COMPANY_LOGOS_BUCKET = "company-logos";
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp", "gif"]);

function fileExtension(file: File): string {
  const fromName = file.name.split(".").pop()?.toLowerCase();
  if (fromName && ALLOWED_EXTENSIONS.has(fromName)) return fromName === "jpeg" ? "jpg" : fromName;
  if (file.type === "image/png") return "png";
  if (file.type === "image/webp") return "webp";
  if (file.type === "image/gif") return "gif";
  return "jpg";
}

export async function uploadProfessionalPhoto(
  companyId: string,
  professionalId: string,
  file: File,
): Promise<string> {
  const path = `${companyId}/${professionalId}.${fileExtension(file)}`;
  return uploadToBucket(PROFESSIONAL_PHOTOS_BUCKET, path, file);
}

function validateImageFile(file: File) {
  if (!file.type.startsWith("image/")) {
    throw new Error("Selecione um arquivo de imagem (JPG, PNG, WebP ou GIF).");
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error("Imagem muito grande. O limite é 5 MB.");
  }
}

async function uploadToBucket(bucket: string, path: string, file: File): Promise<string> {
  validateImageFile(file);
  const { error } = await supabase.storage.from(bucket).upload(path, file, {
    upsert: true,
    contentType: file.type,
  });
  if (error) throw new Error(`Falha ao enviar imagem: ${error.message}`);
  const { data } = supabase.storage.from(bucket).getPublicUrl(path);
  return `${data.publicUrl}?t=${Date.now()}`;
}

export async function uploadCompanyLogo(companyId: string, file: File): Promise<string> {
  const path = `${companyId}/logo.${fileExtension(file)}`;
  return uploadToBucket(COMPANY_LOGOS_BUCKET, path, file);
}
