import { useEffect, useRef, type RefObject } from 'react'
import { createExtension, type BlockNoteEditor } from '@blocknote/core'
import { Plugin, PluginKey, Selection, type EditorState } from 'prosemirror-state'
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view'
import { SideMenuExtension } from '@blocknote/core/extensions'

/** Only one thing on the page holds a selection at a time. */
let clearLast: (() => void) | null = null
export function claim(clear: () => void) { if (clearLast !== clear) clearLast?.(); clearLast = clear }
export const typing = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.('input,textarea,select,dialog,.pop,[contenteditable=true]')

/** Databases on the page that can have rows picked: their element, and what to do with the picked rows. */
export const rowBoxes = new Map<HTMLElement, (ids: string[]) => void>()
/** Editors on the page, by their element. */
const editors = new Map<HTMLElement, BlockNoteEditor<any, any, any>>()

// ---------------------------------------------------------------- whole blocks in the editor
const key = new PluginKey<boolean>('picked')
// The editor has its own kind of selection for whole blocks, used when it drags several at once. It is made here by its registered name.
const isBlocks = (s: Selection): s is Selection & { nodes: any[] } => (s.toJSON() as any).type === 'multiple-node'
export const pickedIds = (state: EditorState): string[] => key.getState(state) && isBlocks(state.selection) ? state.selection.nodes.map(n => n.attrs.id).filter(Boolean) : []
const drop = (view: EditorView) => { if (key.getState(view.state)) view.dispatch(view.state.tr.setSelection(Selection.near(view.state.selection.$from)).setMeta(key, false)) }

// The blocks being moved by their handle, marked from the moment it is pressed until they are put down.
const moving = new PluginKey<string[]>('moving')
let lifted: EditorView | null = null
const lift = (view: EditorView, ids: string[]) => { put(); lifted = view; view.dispatch(view.state.tr.setMeta(moving, ids)) }
const put = () => { const v = lifted; lifted = null; if (v && !v.isDestroyed) v.dispatch(v.state.tr.setMeta(moving, [])) }

/** Lets whole blocks be picked, and keeps clicks inside a database or other panel from selecting the block around it. */
export const picking = (told: (n: number) => void) => createExtension(({ editor }: { editor: BlockNoteEditor<any, any, any> }) => ({
  key: 'picking',
  prosemirrorPlugins: [new Plugin<string[]>({
    key: moving, state: { init: () => [], apply: (tr, was) => tr.getMeta(moving) ?? was },
    props: { decorations: s => { const ids = moving.getState(s); if (!ids?.length) return null; const out: Decoration[] = []; s.doc.descendants((n, pos) => { if (n.type.name === 'blockContainer' && ids.includes(n.attrs.id)) { out.push(Decoration.node(pos, pos + n.nodeSize, { class: 'moving' })); return false } return !n.isTextblock }); return DecorationSet.create(s.doc, out) } },
  }), new Plugin<boolean>({
    key,
    state: { init: () => false, apply: (tr, was) => tr.getMeta(key) ?? (was && isBlocks(tr.selection)) },
    view: view => {
      let n = 0; editors.set(view.dom, editor)
      return { update: v => { const now = pickedIds(v.state).length; if (now !== n) told(n = now) }, destroy: () => { editors.delete(view.dom) } }
    },
    props: {
      attributes: (s): Record<string, string> => key.getState(s) ? { class: 'picking' } : {},
      decorations: s => { if (!key.getState(s) || !isBlocks(s.selection)) return null; const out: Decoration[] = []; let at = s.selection.from; for (const n of s.selection.nodes) { out.push(Decoration.node(at, at + n.nodeSize, { class: 'picked' })); at += n.nodeSize } return DecorationSet.create(s.doc, out) },
      handleDOMEvents: { mousedown: (view, e) => { const t = e.target as HTMLElement; return !!t.closest?.('.embed,.synced,.button-block,.embed-form,.frame-bar') && view.dom.contains(t) } },
      handleKeyDown: (view, e) => {
        const ids = pickedIds(view.state); if (!ids.length) return false
        const mod = e.ctrlKey || e.metaKey
        if (e.key === 'Delete' || e.key === 'Backspace') { removePicked(editor); return true }
        if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); copyPicked(editor); return true }
        if (mod || e.key === 'Shift') return false
        if (e.key === 'Escape' || e.key.startsWith('Arrow') || e.key === 'Enter') { drop(view); return true }
        return e.key.length === 1 // a stray key must not replace everything that is picked
      },
    },
  })],
}))
export function removePicked(editor: BlockNoteEditor<any, any, any>) { const v = editor.prosemirrorView, ids = pickedIds(v.state); drop(v); editor.removeBlocks(ids); editor.focus() }
export function copyPicked(editor: BlockNoteEditor<any, any, any>) {
  const ids = pickedIds(editor.prosemirrorView.state), bare = (b: any): any => ({ type: b.type, props: b.props, content: b.content, children: b.children?.map(bare) })
  const blocks = ids.map(id => editor.getBlock(id)).filter(Boolean).map(bare); if (blocks.length) editor.insertBlocks(blocks, ids[ids.length - 1], 'after')
}
export const unpick = (editor: BlockNoteEditor<any, any, any>) => drop(editor.prosemirrorView)

function pickBlocks(view: EditorView, hit: Set<string>) {
  const doc = view.state.doc; let from = Infinity, to = -1
  doc.descendants((n, pos) => { if (n.attrs.id && hit.has(n.attrs.id)) { from = Math.min(from, pos); to = Math.max(to, pos + n.nodeSize) } return !n.isTextblock })
  if (to < 0) return drop(view)
  const range = doc.resolve(from + 1).blockRange(doc.resolve(to - 1), n => n.firstChild?.type.name === 'blockContainer'); if (!range) return
  const s = Selection.fromJSON(doc, { type: 'multiple-node', anchor: range.start, head: range.end })
  if (!key.getState(view.state) || !s.eq(view.state.selection)) view.dispatch(view.state.tr.setSelection(s).setMeta(key, true))
}

// ---------------------------------------------------------------- dragging a box
/**
 * Press on an empty part of the page and drag to pick what the box touches: rows when it starts in a database, blocks otherwise.
 * In a table the cells fill all the space, so there a drag that leaves the row it began in counts too.
 */
export function useBoxSelect(ref: RefObject<HTMLElement | null>, off: boolean) {
  const isOff = useRef(off); isOff.current = off
  useEffect(() => {
    const page = ref.current!, scroller = page.closest<HTMLElement>('.main,.peek-in')!
    const down = (e: PointerEvent) => {
      const t = e.target as HTMLElement
      if (e.button || e.pointerType === 'touch' || isOff.current || t.closest('.pop,dialog,.topbar,.cover-box,.row-handle,.resizer,.tl,.leaflet-container,.form-view,iframe')) return
      if (e.clientX > scroller.getBoundingClientRect().left + scroller.clientWidth) return // the scroll bar
      const db = t.closest<HTMLElement>('.db:not(.page)') ?? page.querySelector<HTMLElement>(':scope>.wide>.db'), row = t.closest<HTMLElement>('tr[data-row],.line-box'), cell = !!row && !t.closest('[type=checkbox],a')
      if (!cell && t.closest('button,input,select,textarea,a,label,summary')) return
      const ed = db ? undefined : t.closest<HTMLElement>('.bn-editor') ?? page.querySelector<HTMLElement>(':scope .bn-editor')
      if (!db && (!ed || t !== ed && ed.contains(t) && t.closest('.bn-block-content') )) return // pressing on text selects text
      const pick = db && rowBoxes.get(db), editor = ed && editors.get(ed); if (!pick && !editor) return
      const x0 = e.clientX + scroller.scrollLeft, y0 = e.clientY + scroller.scrollTop, start = row?.getBoundingClientRect()
      let x = e.clientX, y = e.clientY, box: HTMLElement | null = null, frame = 0
      const draw = () => {
        const l = Math.min(x0 - scroller.scrollLeft, x), r = Math.max(x0 - scroller.scrollLeft, x), top = Math.min(y0 - scroller.scrollTop, y), b = Math.max(y0 - scroller.scrollTop, y)
        Object.assign(box!.style, { left: l + 'px', top: top + 'px', width: r - l + 'px', height: b - top + 'px' })
        const touches = (el: Element) => { const q = el.getBoundingClientRect(); return q.height > 0 && q.left < r && q.right > l && q.top < b && q.bottom > top }
        if (pick) pick([...db!.querySelectorAll<HTMLElement>('[data-row]')].filter(el => el.closest('.db') === db && touches(el)).map(el => el.dataset.row!))
        else pickBlocks(editor!.prosemirrorView, new Set([...ed!.querySelectorAll('.bn-block-content')].filter(el => el.closest('.bn-editor') === ed && touches(el)).map(el => el.closest<HTMLElement>('[data-id]')?.dataset.id ?? '')))
      }
      const tick = () => { const q = scroller.getBoundingClientRect(), by = y < q.top + 40 ? y - q.top - 40 : y > q.bottom - 40 ? y - q.bottom + 40 : 0; if (by) { scroller.scrollTop += by / 3; draw() } frame = requestAnimationFrame(tick) }
      const move = (m: PointerEvent) => {
        x = m.clientX; y = m.clientY
        if (!box) {
          if (start ? y > start.top && y < start.bottom : Math.hypot(x - e.clientX, y - e.clientY) < 6) return
          box = document.createElement('div'); box.className = 'box-select'; document.body.append(box); document.body.classList.add('boxing'); (document.activeElement as HTMLElement | null)?.blur(); getSelection()?.removeAllRanges(); frame = requestAnimationFrame(tick)
          if (editor) claim(() => { if (editors.get(ed!) === editor) unpick(editor) })
        }
        m.preventDefault(); draw()
      }
      const swallow = (c: MouseEvent) => { c.stopPropagation(); c.preventDefault() }
      const up = () => {
        removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true); cancelAnimationFrame(frame)
        if (!box) { if (!t.closest('.bn-editor') || db) { clearLast?.(); clearLast = null } return }
        box.remove(); document.body.classList.remove('boxing'); addEventListener('click', swallow, { capture: true, once: true }); setTimeout(() => removeEventListener('click', swallow, true), 0)
        if (editor && pickedIds(editor.prosemirrorView.state).length) editor.prosemirrorView.focus()
      }
      addEventListener('pointermove', move, true); addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true)
    }
    page.addEventListener('pointerdown', down); return () => page.removeEventListener('pointerdown', down)
  }, [ref])
}

// The editor hides a block's handle as soon as the pointer leaves it. On a quick drag that happens before the browser has begun the drag,
// and nothing moves. So while the handle is pressed the editor is not told that the pointer moved.
let held = false
addEventListener('mousedown', e => { held = !e.button && !!(e.target as Element).closest?.('.bn-side-menu [draggable=true]') }, true)
for (const t of ['mouseup', 'dragstart']) addEventListener(t, () => { held = false }, true)
addEventListener('mousedown', e => {
  const menu = !e.button && (e.target as Element).closest?.('.bn-side-menu [draggable=true]') && (e.target as Element).closest('.bn-container'); if (!menu) return
  for (const [dom, ed] of editors) if (dom.closest('.bn-container') === menu) {
    const id = ed.getExtension(SideMenuExtension)?.store.state?.blockId, all = ed.getSelection()?.blocks.map(b => b.id) ?? []
    if (id) lift(ed.prosemirrorView, all.includes(id) ? all : [id])
  }
}, true)
for (const t of ['mouseup', 'dragend', 'drop']) addEventListener(t, () => { if (lifted) setTimeout(put, 0) }, true)
addEventListener('mousemove', e => { if (held && e.buttons) e.stopPropagation(); else held = false; if (lifted && !e.buttons) put() }, true)

// ---------------------------------------------------------------- columns by dragging
/** Put blocks in a column of their own, to the right of another block. */
export function beside(ed: BlockNoteEditor<any, any, any>, to: string, blocks: any[]) {
  ed.transact(() => {
    const ids = blocks.map(b => b.id).filter((i): i is string => !!i && !!ed.getBlock(i)); if (ids.length) ed.removeBlocks(ids) // an emptied column goes away with them
    const target = ed.getBlock(to), up = target && ed.getParentBlock(to); if (!target) return
    const column = { type: 'column', children: blocks }
    if (up?.type === 'column') { ed.insertBlocks([column as any], up.id, 'after'); ed.getParentBlock(up.id)?.children.forEach((c: any) => ed.updateBlock(c.id, { props: { width: 0 } } as any)) }
    else ed.replaceBlocks([to], [{ type: 'columnList', children: [{ type: 'column', children: [target] }, column] } as any])
  })
}
let bar: HTMLElement | null = null, next = ''
const unbar = () => { bar?.remove(); bar = null; next = ''; document.body.classList.remove('siding') }
/** The block whose right edge the pointer is at, if what is dragged can go beside it. */
function edge(e: DragEvent): HTMLElement | null {
  const view = lifted, ed = view && editors.get(view.dom), ids = view ? moving.getState(view.state) ?? [] : []; if (!view || !ed || !ids.length) return null
  const page = view.dom.getBoundingClientRect(); if (e.clientX > page.right + 60) return null
  let el: HTMLElement | null = null
  for (const x of document.elementsFromPoint(Math.min(e.clientX, page.right - 6), e.clientY)) { const b = x.closest<HTMLElement>('.bn-block-outer'); if (b && b.closest('.bn-editor') === view.dom) { el = b; break } }
  // The whole of a nested list goes together, but a block in a column stays in its column.
  for (let up = el?.parentElement?.closest<HTMLElement>('.bn-block-outer,.column,.tab-pane'); up && !up.matches('.column,.tab-pane') && view.dom.contains(up); up = up.parentElement?.closest<HTMLElement>('.bn-block-outer,.column,.tab-pane')) el = up
  const id = el?.dataset.id ?? el?.querySelector<HTMLElement>('[data-id]')?.dataset.id, block = id && ed.getBlock(id); if (!el || !block || ['columnList', 'tabList'].includes(block.type) || ids.includes(block.id) || ids.some(i => ed.getBlock(i)?.type === 'columnList')) return null
  const r = el.getBoundingClientRect(); if (e.clientX < r.right - Math.min(56, r.width / 4)) return null
  next = block.id; return el
}
addEventListener('dragover', e => {
  const el = lifted && edge(e); if (!el) { if (bar) unbar(); return }
  e.preventDefault(); e.stopPropagation(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
  if (!bar) { bar = document.createElement('div'); bar.className = 'side-drop'; document.body.append(bar); document.body.classList.add('siding'); lifted!.dom.dispatchEvent(new Event('dragleave')) } // takes away the line between blocks
  const r = el.getBoundingClientRect(); Object.assign(bar.style, { left: r.right + 3 + 'px', top: r.top + 'px', height: r.height + 'px' })
}, true)
addEventListener('drop', e => {
  if (!bar || !lifted) return; e.preventDefault(); e.stopPropagation()
  const ed = editors.get(lifted.dom), to = next, ids = moving.getState(lifted.state) ?? []; unbar()
  const blocks = ids.map(i => ed?.getBlock(i)).filter(Boolean); if (ed && blocks.length) beside(ed, to, blocks)
}, true)
addEventListener('dragend', unbar, true)
