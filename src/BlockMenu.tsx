// What the handle beside a block offers.
import { toCard } from './blocks'
import { createContext, useContext, useState } from 'react'
import { SideMenuExtension } from '@blocknote/core/extensions'
import { BlockColorsItem, DragHandleMenu, SideMenu, TableColumnHeaderItem, TableRowHeaderItem, useBlockNoteEditor, useComponentsContext, useExtensionState, usePortalElement } from '@blocknote/react'
import { beside } from './select'
import { addTable } from './exchange'
import { inTrash, useSnap } from './space'
import { Here } from './here'
import { Dialog, Icon, linkTo, titleOf, toast } from './ui'

export const TURN: [string, string, object?][] = [['Text', 'paragraph'], ['Heading 1', 'heading', { level: 1 }], ['Heading 2', 'heading', { level: 2 }], ['Heading 3', 'heading', { level: 3 }], ['Bullet list', 'bulletListItem'], ['Numbered list', 'numberedListItem'], ['To-do', 'checkListItem'], ['Toggle list', 'toggleListItem'], ['Quote', 'quote'], ['Callout', 'callout'], ['Code', 'codeBlock']]
export const turnInto = (editor: any, blocks: any[], type: string, props?: object) => editor.transact(() => blocks.forEach(b => { if (!['inline', 'plain'].includes(editor.schema.blockSchema[b.type]?.content)) return; const words = wordsOf(b); editor.updateBlock(b.id, { type, props, ...(type === 'codeBlock' || b.type === 'codeBlock' ? { content: words } : {}) }) }))
/** The menu closes before a page is chosen, so the editor around it does the asking. */
export interface Job { blocks: any[]; editor: any }
export const Ask = createContext<{ move: (j: Job) => void; append: (page: string, blocks: any[]) => Promise<void> }>({ move: () => {}, append: async () => {} })
const wordsOf = (b: any): string => typeof b.content === 'string' ? b.content : (b.content ?? []).map((c: any) => c.text ?? c.content?.map((x: any) => x.text).join('') ?? '').join('')
/** Pages and databases shown by these blocks, however deep. */
const shownIn = (l: any[]): string[] => l.flatMap(b => [...(['pageLink', 'database'].includes(b.type) ? [b.props.page] : []), ...shownIn(b.children ?? [])])
function Items() {
  const ask = useContext(Ask), C = useComponentsContext()!, { space, page } = useContext(Here), editor = useBlockNoteEditor<any, any, any>(), block = useExtensionState(SideMenuExtension, { editor, selector: s => s ? editor.getBlock(s.blockId) : undefined })
  const over = usePortalElement(); if (!block) return null
  // A handle inside a marked stretch of blocks acts on all of them.
  const all = (): any[] => { const l = editor.getSelection()?.blocks; return l?.some(b => b.id === block.id) ? l : [block] }, bare = (b: any): any => ({ type: b.type, props: b.props, content: b.content, children: b.children?.map(bare) })
  const plain = editor.schema.blockSchema[block.type]?.content, Item = ({ run, children }: { run: () => void; children: React.ReactNode }) => <C.Generic.Menu.Item className="bn-menu-item" onClick={run}>{children}</C.Generic.Menu.Item>
  // The line becomes the page's name, and what is indented under it becomes the page's text.
  const toPage = async () => { try { for (const b of all()) { const id = space.add({ parent: space.snap.pages[page]?.kind === 'synced' ? null : page, title: wordsOf(b).trim() }), kids = b.children ?? []; if (kids.length) await ask.append(id, kids); for (const o of shownIn(kids)) if (space.snap.pages[o]?.parent === page) space.move(o, id, 'inside'); if (editor.getBlock(b.id)) editor.replaceBlocks([b.id], [{ type: 'pageLink', props: { page: id } } as any]) } } catch (e: any) { toast(e.message) } }
  // The first line names the columns, and the kind of each is worked out from what is in it.
  const toDb = () => { const cell = (c: any) => wordsOf({ content: Array.isArray(c) ? c : c?.content }).trim(), rows: string[][] = (block.content as any).rows.map((r: any) => r.cells.map(cell)), was = bare(block); if (rows.length < 2) return toast('A table needs a line of names and at least one more to become a database.')
    try { const id = addTable(space, space.snap.pages[page]?.kind === 'synced' ? null : page, 'New database', rows, { first: true }), [now] = editor.replaceBlocks([block.id], [{ type: 'database', props: { page: id } } as any]).insertedBlocks; toast('The table is a database now.', { label: 'Undo', run: () => { if (now && editor.getBlock(now.id)) editor.replaceBlocks([now.id], [was]); space.erase(id) } }) } catch (e: any) { toast(e.message) } }
  const c = block.content as any, lone = Array.isArray(c) && c.filter((x: any) => x.type === 'link' || x.text?.trim()).length === 1 ? c.find((x: any) => x.type === 'link' && /^https?:/i.test(x.href))?.href as string | undefined : undefined // a line with one link and nothing else
  const many = all(), alone = !['column', 'columnList'].includes(editor.getParentBlock(block.id)?.type as string) && block.type !== 'columnList'
  return <DragHandleMenu>
    {alone && many.length > 1 && many.length < 6 && many.every(b => b.type !== 'columnList') && <Item run={() => { const [a, ...rest] = many; editor.transact(() => { editor.removeBlocks(rest.map(b => b.id)); editor.replaceBlocks([a.id], [{ type: 'columnList', children: many.map(b => ({ type: 'column', children: [b] })) } as any]) }) }}>Put side by side</Item>}
    {(plain === 'inline' || plain === 'plain') && <C.Generic.Menu.Root position="right" sub portalElement={over}><C.Generic.Menu.Trigger sub><C.Generic.Menu.Item className="bn-menu-item" subTrigger>Turn into</C.Generic.Menu.Item></C.Generic.Menu.Trigger><C.Generic.Menu.Dropdown sub className="bn-menu-dropdown">{TURN.map(([n, type, props]) => <Item key={n} run={() => turnInto(editor, all(), type, props)}>{n}</Item>)}<Item run={() => void toPage()}>Page</Item>{lone && <Item run={() => toCard(editor, block.id, lone)}>Link card</Item>}{alone && <Item run={() => beside(editor, block.id, [{ type: 'paragraph' }])}>2 columns</Item>}</C.Generic.Menu.Dropdown></C.Generic.Menu.Root>}
    {block.type === 'table' && many.length < 2 && <Item run={toDb}>Turn into a database</Item>}
    <Item run={() => { const l = all(); editor.insertBlocks(l.map(bare), l[l.length - 1].id, 'after') }}>Duplicate</Item>
    <Item run={() => ask.move({ blocks: all(), editor })}>Move to another page</Item>
    <Item run={() => void navigator.clipboard?.writeText(linkTo(space.id, page, block.id)).then(() => toast('Link copied.'))}>Copy link to this block</Item>
    <BlockColorsItem>Colours</BlockColorsItem><TableRowHeaderItem>Header row</TableRowHeaderItem><TableColumnHeaderItem>Header column</TableColumnHeaderItem>
    <Item run={() => editor.removeBlocks(all())}>Delete</Item>
  </DragHandleMenu>
}
export const BlockSide = () => <SideMenu dragHandleMenu={Items} />

/** Asks for a page, then moves the blocks to its end. */
export function MoveBlocks({ job, done, append }: { job: Job; done: () => void; append: (page: string, blocks: any[]) => Promise<void> }) {
  const { space, page } = useContext(Here), snap = useSnap(space), [q, setQ] = useState('')
  const own = new Set(shownIn(job.blocks)), list = Object.values(snap.pages).filter(p => p.id !== page && ['page', 'row'].includes(p.kind) && !p.locked && !inTrash(snap, p.id) && ![...own].some(o => space.under(p.id, o)) && titleOf(p).toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => b.updated - a.updated).slice(0, 30)
  const move = async (to: string) => {
    done()
    try { await append(to, job.blocks); job.editor.removeBlocks(job.blocks.map(b => b.id).filter((i: string) => job.editor.getBlock(i))); for (const o of own) if (snap.pages[o]?.parent === page) space.move(o, to, 'inside'); toast(`Moved to ${titleOf(space.snap.pages[to])}.`, { label: 'Open', run: () => { location.hash = `#/${space.id}/${to}` } }) } catch (e: any) { toast(e.message) }
  }
  return <Dialog className="finder" label="Move to another page" onClose={done}><input aria-label="Page to move to" placeholder="Move to which page?" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && list[0]) void move(list[0].id) }} /><div className="hits">{list.map(p => <button key={p.id} onClick={() => void move(p.id)}><Icon page={p} /><span><b>{titleOf(p)}</b>{p.parent && <small>{titleOf(snap.pages[p.parent])}</small>}</span></button>)}{!list.length && <p className="muted pad">No page matches.</p>}</div></Dialog>
}
