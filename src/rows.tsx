// Picking rows, moving them by hand, and what can be done to them from a right click.
import { openTab } from './tabs'
import { useEffect, useRef, useState } from 'react'
import { Check, Copy, CornerDownRight, CornerLeftUp, FolderInput, GripVertical, Link2, ListChecks, Maximize2, PanelRight, SquarePlus, SquarePen, Trash2, X } from 'lucide-react'
import { useSnap, type Page, type Prop, type Space, type View } from './space'
import { canRegroup, COMPUTED, hueOf, propsOf, regrouped, sortsOf, valueOf } from './values'
import { Value } from './cells'
import { askWhere } from './move'
import { writeCells } from './sheet'
import { duplicate } from './templates'
import { claim, rowBoxes, typing } from './select'
import { go, linkTo, Menu, openRow, rightClick, startDrag, titleOf, toast } from './ui'

export interface Rows {
  sel: Set<string>; over: { id: string; w: 'before' | 'after' } | { col: string; lane?: string } | null
  toggle: (id: string, range?: boolean) => void
  grab: (e: React.PointerEvent, r: Page, across?: boolean) => void
  menu: (e: React.MouseEvent, r: Page) => void
  /** Marks where a row can be dropped, and its look while picked or dropped on. */ at: (r: Page, col?: string, lane?: string) => { 'data-row': string; 'data-drop': string; 'data-col'?: string; 'data-lane'?: string; onContextMenu: (e: React.MouseEvent) => void }
  look: (r: Page) => string
}

export function useRows(space: Space, db: Page, view: View | undefined, rows: Page[]): Rows & { box: React.RefObject<HTMLDivElement | null>; clear: () => void; picked: Page[] } {
  const box = useRef<HTMLDivElement>(null), [sel, setSel] = useState<Set<string>>(new Set()), [over, setOver] = useState<Rows['over']>(null), [lifted, setLifted] = useState<string[]>([]), last = useRef('')
  const clear = useRef(() => setSel(s => s.size ? new Set() : s)).current, picked = rows.filter(r => sel.has(r.id)), off = space.readOnly, key = db.id + view?.id
  const now = useRef(picked), look = useRef({ db, view }); now.current = picked; look.current = { db, view }
  const put = (ids: string[]) => { claim(clear); setSel(s => s.size === ids.length && ids.every(i => s.has(i)) ? s : new Set(ids)) }
  useEffect(() => { const el = box.current; if (!el || off) return; rowBoxes.set(el, put); return () => { rowBoxes.delete(el) } })
  useEffect(clear, [view?.id, clear])
  useEffect(() => {
    if (!picked.length) return
    const k = (e: KeyboardEvent) => { if (typing(e.target) || document.querySelector('.pop,dialog[open]')) return; if (e.key === 'Escape') clear(); if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); trashRows(space, now.current); clear() } }
    const copy = (e: ClipboardEvent) => { if (typing(e.target) || getSelection()?.toString()) return; const l = now.current, seen = look.current; e.clipboardData?.setData('text/plain', writeCells(space, l, propsOf(seen.db).filter(p => p.type !== 'button' && !seen.view?.hidden?.includes(p.id)))); e.preventDefault(); toast(`${l.length} ${l.length === 1 ? 'item' : 'items'} copied. You can paste into a spreadsheet or another table.`) }
    addEventListener('keydown', k); addEventListener('copy', copy); return () => { removeEventListener('keydown', k); removeEventListener('copy', copy) }
  }, [!picked.length, space])
  const toggle: Rows['toggle'] = (id, range) => {
    const a = rows.findIndex(r => r.id === last.current), b = rows.findIndex(r => r.id === id), next = new Set(picked.map(r => r.id))
    if (range && a >= 0) rows.slice(Math.min(a, b), Math.max(a, b) + 1).forEach(r => next.add(r.id)); else if (!next.delete(id)) next.add(id)
    last.current = id; put([...next])
  }
  const group = db.schema[view?.group ?? ''], lanes = db.schema[view?.lane ?? '']
  const place = (list: Page[], el: HTMLElement, after: boolean, from: DOMStringMap) => {
    const to = space.snap.pages[el.dataset.row ?? ''], { col, lane } = el.dataset, ids = list.map(r => r.id); if (to && ids.includes(to.id)) return
    const nest = view?.type === 'table' && !view.flat && to; if (nest) for (let x: Page | undefined = to, n = 0; x && n < 50; x = space.snap.pages[x.sub ?? ''], n++) if (ids.includes(x.id)) return toast('An item cannot go inside itself.')
    const into = ([[group, col, from.col], [lanes, lane, from.lane]] as const).flatMap(([p, to, was]) => p && to !== undefined && (to !== was || list.length > 1 && !['date', 'number'].includes(p.type)) ? [{ p, to, was }] : []), stuck = into.find(x => !canRegroup(x.p)); if (stuck) return toast(`“${stuck.p.name}” is worked out by itself, so items cannot be moved between its groups.`)
    const moved = into.some(x => x.to !== x.was)
    space.edit(() => {
      for (const r of list) { for (const { p, to, was } of into) space.setProp(r.id, p.id, regrouped(p, valueOf(space.snap, r, p), to, list.length > 1 && r.id !== from.row ? undefined : was)); if (nest && r.sub !== to.sub && !(r.sub && ids.includes(r.sub))) space.set(r.id, { sub: to.sub }) }
      if (to && !sortsOf(view).length) space.place(ids, to.id, after)
    })
    if (to && view && sortsOf(view).length && !moved) toast('This view is sorted, so rows cannot be moved by hand.', { label: 'Clear the sort', run: () => space.setView(db.id, { ...view, sort: undefined, sorts: undefined }) })
  }
  const grab: Rows['grab'] = (e, r, across) => {
    if (off || !e.currentTarget.contains(e.target as Node)) return
    const list = sel.has(r.id) ? picked : [r], from = { ...((e.currentTarget as HTMLElement).closest<HTMLElement>('[data-col]')?.dataset ?? {}) }, mine = (el: HTMLElement | null) => el?.dataset.drop === key ? el : null
    startDrag(e, (el, y, x, done) => { const m = mine(el), id = m?.dataset.row; setLifted(done ? [] : list.map(l => l.id)); setOver(!m || id && list.some(l => l.id === id) ? null : id ? { id, w: (across ? x : y) > 0.5 ? 'after' : 'before' } : { col: m.dataset.col ?? '', lane: m.dataset.lane }) }, (el, y, x) => { if (mine(el)) place(list, el, (across ? x : y) > 0.5, from) }, list.length > 1 ? `${list.length} items` : titleOf(r))
  }
  const menu: Rows['menu'] = (e, r) => {
    if (!e.currentTarget.contains(e.target as Node)) return // a panel opened from this row
    const t = e.target as HTMLElement; if (t instanceof HTMLInputElement && t.selectionStart !== t.selectionEnd) return // keep copy and paste for marked text
    const list = sel.has(r.id) && picked.length > 1 ? picked : [r]
    rightClick(e, 210, close => <RowMenu space={space} rows={list} close={close} pick={() => toggle(r.id)} picked={sel.has(r.id)} nest={view?.type === 'table' && !view.flat} done={clear} />)
  }
  return { sel, over, toggle, grab, menu, box, clear, picked,
    at: (r, col, lane) => ({ 'data-row': r.id, 'data-drop': key, 'data-col': col, 'data-lane': lane, onContextMenu: e => menu(e, r) }),
    look: r => { const hue = hueOf(space.snap, db, view, r); return (hue ? ' hue h-' + hue : '') + (sel.has(r.id) ? ' sel' : '') + (lifted.includes(r.id) ? ' moving' : '') + (over && 'id' in over && over.id === r.id ? ' drop-' + over.w : '') } }
}

function trashRows(space: Space, rows: Page[]) {
  const ids = rows.map(r => r.id); space.edit(() => ids.forEach(id => space.trash(id)))
  toast(ids.length === 1 ? `“${titleOf(rows[0])}” moved to trash.` : `${ids.length} items moved to trash.`, { label: 'Undo', run: () => space.edit(() => ids.forEach(id => space.restore(id))) })
}
async function copyRows(space: Space, rows: Page[]) {
  try { let after = rows[rows.length - 1].id; for (const r of rows) { const n = await duplicate(space, r.id, { parent: r.parent, title: `${titleOf(r)} copy` }); if (r.sub) space.set(n, { sub: r.sub }); space.place([n], after, true); after = n } } catch (e: any) { toast(e.message) }
}
export function RowMenu({ space, rows, close, pick, picked, nest, done }: { space: Space; rows: Page[]; close: () => void; /** Only where rows can be picked. */ pick?: () => void; picked?: boolean; nest?: boolean; done?: () => void }) {
  const r = rows[0], many = rows.length > 1 ? ` ${rows.length} items` : '', off = space.readOnly, act = (f: () => void) => () => { close(); f() }
  return <>{!many && <><button className="item" onClick={act(() => openRow(space.id, r.id))}><PanelRight size={16} />Open</button>
    <button className="item" onClick={act(() => go(space.id, r.id))}><Maximize2 size={16} />Open as a full page</button>
    <button className="item wide-only" onClick={act(() => openTab(`#/${space.id}/${r.id}`))}><SquarePlus size={16} />Open in new tab</button>
    <button className="item" onClick={act(() => void navigator.clipboard?.writeText(linkTo(space.id, r.id)).then(() => toast('Link copied.')))}><Link2 size={16} />Copy link</button></>}
    {!off && <>{!many && pick && <button className="item" onClick={act(pick)}><ListChecks size={16} />{picked ? 'Unselect' : 'Select'}</button>}
      {!many && nest && <button className="item" onClick={act(() => { const id = space.add({ parent: r.parent, kind: 'row', sub: r.id }); setTimeout(() => document.querySelector<HTMLInputElement>(`tr[data-row="${id}"] .name input`)?.focus(), 30) })}><CornerDownRight size={16} />Add a sub-item</button>}
      {!many && r.sub && space.snap.pages[r.sub] && <button className="item" onClick={act(() => { const was = r.sub; space.set(r.id, { sub: undefined }); toast(`“${titleOf(r)}” stands on its own now.`, { label: 'Undo', run: () => space.set(r.id, { sub: was }) }) })}><CornerLeftUp size={16} /><span className="clip">Take out of {titleOf(space.snap.pages[r.sub])}</span></button>}
      <button className="item" onClick={act(() => void copyRows(space, rows))}><Copy size={16} />Duplicate{many}</button>
      <button className="item" onClick={act(() => { askWhere(space, rows.map(r => r.id)); done?.() })}><FolderInput size={16} />Move{many} to</button>
      <button className="item danger" onClick={act(() => { trashRows(space, rows); done?.() })}><Trash2 size={16} />Move{many} to trash</button></>}</>
}

/** The grip and tick box beside a row. */
export function Handle({ row, ctl }: { row: Page; ctl: Rows }) {
  const on = ctl.sel.has(row.id)
  return <span className="row-handle"><button className="row-grip" aria-label={`Move ${titleOf(row)}`} title="Drag to move. Click for more." onPointerDown={e => ctl.grab(e, row)} onClick={e => ctl.menu(e, row)}><GripVertical size={16} /></button>
    <button role="checkbox" aria-checked={on} aria-label={`Select ${titleOf(row)}`} className="row-tick" onClick={e => ctl.toggle(row.id, e.shiftKey)}>{on && <Check size={13} strokeWidth={3} />}</button></span>
}

/** What can be done with every picked row at once. */
export function PickedBar({ space, db, picked, clear }: { space: Space; db: Page; picked: Page[]; clear: () => void }) {
  const props = propsOf(db).filter(p => !COMPUTED.includes(p.type) && p.type !== 'button' && !p.reverse)
  return <div className="picked-bar" role="toolbar" aria-label="Selected items"><b>{picked.length} selected</b>
    {!!props.length && <Menu title="Change a property" width={260} label={<><SquarePen size={16} />Edit</>}>{() => <EditAll space={space} db={db} props={props} ids={picked.map(r => r.id)} />}</Menu>}
    <button onClick={() => void copyRows(space, picked)}><Copy size={16} />Duplicate</button>
    <button onClick={() => { askWhere(space, picked.map(r => r.id)); clear() }}><FolderInput size={16} />Move to</button>
    <button onClick={() => { trashRows(space, picked); clear() }}><Trash2 size={16} />Delete</button>
    <button aria-label="Clear selection" title="Clear selection" onClick={clear}><X size={16} /></button></div>
}
function EditAll({ space, db, props, ids }: { space: Space; db: Page; props: Prop[]; ids: string[] }) {
  const s = useSnap(space)
  return <><h4>Change on all {ids.length}</h4><div className="edit-all">{props.map(p => { const vals = ids.map(i => s.pages[i]?.props[p.id]), same = vals.every(v => JSON.stringify(v) === JSON.stringify(vals[0]))
    return <div key={p.id}><span className="clip muted">{p.name}</span><Value space={space} db={db.id} prop={p} v={same ? vals[0] : undefined} set={v => space.edit(() => ids.forEach(i => space.setProp(i, p.id, v)))} label={`${p.name} of all selected`} /></div> })}</div></>
}
