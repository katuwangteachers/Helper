// Turn a chosen picture into a small PNG data URL (max 256 px) so the logo is cheap to store and print.
const OK = ["image/png", "image/jpeg", "image/webp"];

export async function fileToLogo(file, max = 256) {
  if (!file || !OK.includes(file.type)) throw new Error("Please choose a PNG or JPG picture.");
  if (file.size > 8 * 1024 * 1024) throw new Error("That picture is too big (over 8 MB).");
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale));
  const h = Math.max(1, Math.round(bmp.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d").drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  return canvas.toDataURL("image/png");
}
