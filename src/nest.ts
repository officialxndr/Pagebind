// The line of a page is the page: taking it out of the text trashes the page, and bringing it back brings the page back.
import { useEffect } from 'react'
import { shownBy, type OpenPage, type Page, type Space } from './space'
import { titleOf, toast } from './ui'

type Line = { page: string; spot: NonNullable<Page['spot']> }
/** Pages whose line was taken away on this device, so that pasting it elsewhere takes the page along. */
const cut = new Set<string>()
function lines(doc: any) {
  const all = new Map<string, Line>()
  doc.descendants((n: any, _: number, up: any, i: number) => {
    if (n.isTextblock) return false
    const k = n.type.name === 'blockContainer' ? n.firstChild : null
    if (k && ['pageLink', 'database'].includes(k.type.name) && k.attrs.page) all.set(n.attrs.id, { page: k.attrs.page, spot: { after: i ? up.child(i - 1).attrs.id : doc.firstChild === up ? '' : undefined, ...(k.type.name === 'database' && { db: true as const, own: k.attrs.own || undefined }) } })
  })
  return all
}
export function useNested(space: Space, id: string, page: OpenPage, editor: any) {
  useEffect(() => {
    const tip = editor._tiptapEditor, went = new Map<string, Line>(), came = new Set<string>(); let timer: ReturnType<typeof setTimeout> | undefined
    // A moment later, so a line that was only dragged elsewhere, or a page that moved along with it, is left alone.
    const settle = () => {
      timer = undefined; const has = new Set(shownBy(page.doc.getXmlFragment('body'))), pages = () => space.snap.pages, gone = [...went.values()].filter((l, i, a) => !has.has(l.page) && pages()[l.page]?.parent === id && !pages()[l.page].trashed && a.findIndex(x => x.page === l.page) === i), back = [...came].filter(p => has.has(p) && pages()[p]?.trashed); for (const l of gone) while (went.has(l.spot.after ?? '')) l.spot.after = went.get(l.spot.after!)!.spot.after; went.clear(); came.clear() // next to a line that went along: where that one was
      for (const p of back) if (pages()[p].parent === id) space.restore(p); else if (cut.has(p) && !space.under(id, p)) space.restore(p, pages()[id]?.kind === 'synced' ? null : id)
      if (!gone.length) return
      const name = titleOf(pages()[gone[0].page]); for (const l of gone) { cut.add(l.page); space.trash(l.page, l.spot) }
      toast(gone.length === 1 ? `“${name}” moved to trash.` : `${gone.length} pages moved to trash.`, { label: 'Undo', run: () => [...gone].reverse().forEach(l => { if (pages()[l.page]?.trashed) space.restore(l.page) }) })
    }
    const look = ({ transaction: t }: any) => {
      if (!t.docChanged || space.readOnly) return
      const sync = t.getMeta('y-sync$'); if (sync?.isChangeOrigin && !sync.isUndoRedoOperation) return // someone else, or the app itself
      const was = lines(t.before), now = lines(t.doc); if (!was.size && !now.size) return
      for (const [k, l] of was) if (!now.has(k)) went.set(k, l)
      for (const [k, l] of now) if (!was.has(k)) came.add(l.page)
      if ((went.size || came.size) && !timer) timer = setTimeout(settle, 60)
    }
    tip.on('transaction', look); return () => { tip.off('transaction', look) } // what is still to settle does so after the page is left
  }, [space, id, page, editor])
}
