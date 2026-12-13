/* Foto → verkleinertes JPEG (lange Seite höchstens 2000 px, Drehung eingerechnet). */
const LONG = 2000, QUALITY = 0.85;
export const isImage = (f) => /^image\//.test(f.type) || /\.(jpe?g|png|heic|heif|webp)$/i.test(f.name);

export async function photoToJpeg(file) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch { throw new Error("Foto lässt sich nicht öffnen."); }
  const k = Math.min(1, LONG / Math.max(bmp.width, bmp.height)), w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
  const g = cv.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.drawImage(bmp, 0, 0, w, h); bmp.close?.();
  const blob = await new Promise((r) => cv.toBlob(r, "image/jpeg", QUALITY));
  if (!blob) throw new Error("Foto lässt sich nicht umwandeln.");
  const d = new Date(file.lastModified || Date.now()), p = (n) => String(n).padStart(2, "0");
  const generic = !file.name || /^(image|photo|img)[_ -]?\d*\.\w+$/i.test(file.name);
  const base = generic ? `Foto ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}-${p(d.getMinutes())}` : file.name.replace(/\.\w+$/, "");
  return new File([blob], `${base}.jpg`, { type: "image/jpeg" });
}
