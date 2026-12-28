// Handing a file to the person. A browser and the Windows app download it. A phone app has no downloads: it offers the share sheet, or saves to the Files app.
import { inPhone } from './config'
import { toast } from './ui'

export async function keepFile(name: string, data: Blob) {
  if (!inPhone) { const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60_000); return }
  const files = [new File([data], name, { type: data.type || 'application/octet-stream' })]
  // The share sheet opens only right after a tap. When making the file took too long, it is saved instead.
  if (navigator.canShare?.({ files })) try { return await navigator.share({ files }) } catch (e: any) { if (e.name === 'AbortError') return }
  try { const as = await (window as any).__TAURI_INTERNALS__.invoke('keep_file', new Uint8Array(await data.arrayBuffer()), { headers: { name: encodeURIComponent(name) } }); toast(`“${as}” is saved in the Files app, under Pagebind.`) }
  catch { toast('The file could not be saved.') }
}
