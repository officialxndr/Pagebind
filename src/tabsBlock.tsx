import { useEffect, useState, useSyncExternalStore } from 'react'
import { createReactBlockSpec } from '@blocknote/react'
import { ArrowLeft, ArrowRight, ChevronDown, Plus, Trash2 } from 'lucide-react'
import { Menu } from './ui'

/** Which tab each person looks at is their own business, so it is kept here and not in the page. */
const shown = new Map<string, string>(), subs = new Set<() => void>(); let n = 0
const show = (list: string, tab: string) => { shown.set(list, tab); n++; subs.forEach(f => f()) }
const useShown = () => useSyncExternalStore(f => (subs.add(f), () => subs.delete(f)), () => n)
/** The list a tab is in, as it is now. */
function useNow<T>(editor: any, read: () => T) { const [, look] = useState(0); useEffect(() => editor.onChange(() => look(n => n + 1)), [editor]); useShown(); return read() }
const current = (list: any): string => list?.children.find((c: any) => c.id === shown.get(list.id))?.id ?? list?.children[0]?.id ?? ''

export const TabList = createReactBlockSpec({ type: 'tabList', propSchema: {}, content: 'none', layoutOnly: true, children: { allow: ['tab'], min: 1, dissolve: false } }, { renderFrame: ({ block, editor, slotRef }) => <div className="tab-box"><Heads editor={editor} id={block.id} /><div ref={slotRef} /></div> })
export const Tab = createReactBlockSpec({ type: 'tab', propSchema: { name: { default: '' } }, content: 'none', layoutOnly: true, placeable: 'namedOnly', children: { allow: 'blocks', exclude: ['tabList'] } }, { renderFrame: ({ block, editor, slotRef }) => <Pane editor={editor} id={block.id} slot={slotRef} /> })

function Pane({ editor, id, slot }: { editor: any; id: string; slot: any }) {
  const [on, name] = useNow(editor, () => { const l = editor.getParentBlock(id); return [!l || current(l) === id, editor.getBlock(id)?.props.name ?? ''] as const })
  return <div className="tab-pane" role="tabpanel" data-name={name || 'Untitled'} hidden={!on} ref={slot} />
}
function Heads({ editor, id }: { editor: any; id: string }) {
  const list = useNow(editor, () => editor.getBlock(id)), tabs: any[] = list?.children ?? [], at = current(list), off = !editor.isEditable
  const focus = (tab: string) => setTimeout(() => { const b = editor.getBlock(tab)?.children[0]; if (b) try { editor.setTextCursorPosition(b.id, 'end'); editor.focus() } catch { /* a block without words */ } }, 30)
  const add = () => { const [t] = editor.insertBlocks([{ type: 'tab', props: { name: `Tab ${tabs.length + 1}` }, children: [{ type: 'paragraph' }] }], tabs.at(-1).id, 'after'); show(id, t.id); focus(t.id) }
  const move = (t: any, by: number) => { const i = tabs.findIndex(x => x.id === t.id), to = tabs[i + by]; if (!to) return; show(id, t.id); editor.transact(() => { editor.removeBlocks([t.id]); editor.insertBlocks([t], to.id, by < 0 ? 'before' : 'after') }); focus(t.id) }
  const remove = (t: any) => { if (tabs.length < 2) editor.removeBlocks([id]); else { const i = tabs.findIndex(x => x.id === t.id), next = tabs[i + 1] ?? tabs[i - 1]; show(id, next.id); editor.removeBlocks([t.id]); focus(next.id) } }
  // Backspace at the top of a tab, or Delete at its end, must not run on into the tab beside it.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const view = editor.prosemirrorView, sel = view?.state.selection; if (e.key !== 'Backspace' && e.key !== 'Delete' || !sel?.empty || !view.dom.contains(e.target as Node) || (e.target as HTMLElement).closest('input,textarea')) return
      const b = editor.getTextCursorPosition().block, tab = editor.getParentBlock(b.id); if (tab?.type !== 'tab' || editor.getParentBlock(tab.id)?.id !== id) return
      const l = tab.children, end = e.key === 'Delete', hit = end ? b.id === l.at(-1).id && !b.children.length && sel.$from.parentOffset === sel.$from.parent.content.size : b.id === l[0].id && b.type === 'paragraph' && sel.$from.parentOffset === 0
      if (!hit) return; e.preventDefault(); e.stopPropagation()
      if (!end && l.length > 1 && !b.children.length && !sel.$from.parent.content.size) { editor.setTextCursorPosition(l[1].id, 'start'); editor.removeBlocks([b.id]) }
    }
    document.addEventListener('keydown', key, true); return () => document.removeEventListener('keydown', key, true)
  }, [editor, id])
  return <div className="tab-heads" role="tablist" contentEditable={false} onKeyDown={e => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d && (e.target as HTMLElement).role === 'tab') { const t = tabs[(tabs.findIndex(x => x.id === at) + d + tabs.length) % tabs.length], box = e.currentTarget; show(id, t.id); setTimeout(() => box.querySelector<HTMLElement>('[aria-selected=true]')?.focus()) } }}>
    {tabs.map((t, i) => <span key={t.id} className={'tab-head' + (t.id === at ? ' on' : '')}><button role="tab" aria-selected={t.id === at} tabIndex={t.id === at ? 0 : -1} onClick={() => show(id, t.id)}>{t.props.name || 'Untitled'}</button>
      {!off && t.id === at && <Menu className="ghost-btn" title={`Options for ${t.props.name || 'this tab'}`} width={230} label={<ChevronDown size={14} />}>{close => <><label className="field">Name<Rename name={t.props.name} save={name => editor.updateBlock(t.id, { props: { name } })} close={close} /></label>
        {i > 0 && <button className="item" onClick={() => { close(); move(t, -1) }}><ArrowLeft size={16} />Move left</button>}{i < tabs.length - 1 && <button className="item" onClick={() => { close(); move(t, 1) }}><ArrowRight size={16} />Move right</button>}
        <button className="item danger" onClick={() => { close(); remove(t) }}><Trash2 size={16} />{tabs.length < 2 ? 'Delete these tabs' : 'Delete this tab'}</button></>}</Menu>}</span>)}
    {!off && <button className="ghost-btn" aria-label="Add a tab" title="Add a tab" onClick={add}><Plus size={16} /></button>}</div>
}
function Rename({ name, save, close }: { name: string; save: (n: string) => void; close: () => void }) {
  const [v, set] = useState(name)
  return <input aria-label="Tab name" autoFocus maxLength={80} value={v} onFocus={e => e.target.select()} onChange={e => { set(e.target.value); save(e.target.value) }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); close() } }} />
}
