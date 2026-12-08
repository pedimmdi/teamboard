export async function prepareProfileAvatar(file: File): Promise<File> {
  if (file.size < 256 * 1024 || typeof createImageBitmap !== "function") return file;
  try {
    const bitmap = await createImageBitmap(file);
    try {
      const originalSize = Math.max(bitmap.width, bitmap.height);
      if (originalSize > 4096) return file;
      const ratio = Math.min(1, 512 / originalSize);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
      canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
      const context = canvas.getContext("2d");
      if (!context) return file;
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const smaller = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.9));
      return smaller?.type === "image/webp" && smaller.size < file.size
        ? new File([smaller], `${file.name.replace(/\.[^.]+$/, "")}.webp`, { type: smaller.type }) : file;
    } finally { bitmap.close(); }
  } catch { return file; }
}
