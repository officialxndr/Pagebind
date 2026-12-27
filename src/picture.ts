/** A picture made small enough to travel with the page list. It fills a square, or fits inside one with its edges see-through. */
export async function smallPicture(file: Blob, size = 192, fit = false) {
  const url = URL.createObjectURL(file), img = new Image()
  try {
    img.src = url; await img.decode().catch(() => { throw new Error('That file is not a picture this app can read.') })
    const w = img.naturalWidth, h = img.naturalHeight, n = fit ? Math.max(w, h) : Math.min(w, h), c = document.createElement('canvas'); if (!n) throw new Error('That picture has no size. Try a PNG or JPEG.'); c.width = c.height = size
    const g = c.getContext('2d')!, k = size / n; g.imageSmoothingQuality = 'high'; g.drawImage(img, (size - w * k) / 2, (size - h * k) / 2, w * k, h * k)
    return c.toDataURL('image/webp', 0.85)
  } finally { URL.revokeObjectURL(url) }
}
/** An icon is an emoji or a small picture. Anything else that got in is not shown. */
export const isPicture = (icon?: string) => DRAWN.test(icon ?? '') || /^data:image\/(webp|png|jpeg);base64,[\w+/=]+$/.test(icon ?? '')
/** A picture on the web, such as the icons Notion draws, which imported pages may point to. */
export const DRAWN = /^https:\/\/[^\s"'<>\\]{4,600}$/
export const cleanIcon = (icon: unknown) => { const i = String(icon ?? ''); return isPicture(i) && i.length < 60_000 ? i : i.length <= 20 ? i : '' }
