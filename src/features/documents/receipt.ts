import { isImage } from "@/lib/files";
import { checkFile, compressImage, uploadDocument } from "./upload";

/** Puts a receipt in Documents, made smaller when it is a photo. The entry keeps only its id. */
export async function saveReceipt(file: File, date: string): Promise<{ id: string } | { error: string }> {
  const checked = await checkFile(file);
  if ("error" in checked) return checked;
  const smaller = isImage(checked.mimeType) ? await compressImage(file) : null;
  return uploadDocument({
    file: smaller ?? file,
    mimeType: smaller ? "image/jpeg" : checked.mimeType,
    title: `Receipt ${date}`,
    tags: [],
    category: "receipt",
    folder: "",
    expiresOn: "",
    lockWith: null,
  });
}
