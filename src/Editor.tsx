import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import * as Y from 'yjs'
import { BlockNoteEditor, BlockNoteSchema, defaultBlockSpecs, defaultInlineContentSpecs, filterSuggestionItems, insertOrUpdateBlockForSlashMenu } from '@blocknote/core'
import { blocksToYXmlFragment, withCollaboration, yXmlFragmentToBlocks, YjsThreadStore } from '@blocknote/core/yjs'
import { CommentsExtension, DefaultThreadStoreAuth } from '@blocknote/core/comments'
import { FormattingToolbar, FormattingToolbarController, getDefaultReactSlashMenuItems, useBlockNoteEditor, useEditorState, SideMenuController, SuggestionMenuController, useCreateBlockNote } from '@blocknote/react'
import { ThreadsSidebar } from '@blocknote/react/comments'
import { BlockNoteView } from '@blocknote/mantine'
import '@blocknote/core/style.css'
import '@blocknote/react/style.css'
import '@blocknote/mantine/style.css'
import { Bell, Bookmark as BookmarkIcon, AppWindow, CalendarDays, Columns2, Columns3, Database as DbIcon, Copy, FileText, FolderInput, Paintbrush, Shapes, Info, Link2, MousePointerClick, Radical, RefreshCw, Route, SquareArrowOutUpRight, Table2, TableOfContents, Trash2, UserRound, Workflow, X } from 'lucide-react'
import { addFile, colorFor, fileUrl, inTrash, type OpenPage, type Space } from './space'
import { pageState } from './local'
import { config, newId } from './config'
import { isDark, useLook } from './appearance'
import { addDays, clock, dateBucket, iso, readWhen, showDate } from './values'
import { CodeBlock, diagrams, highlight, language } from './code'
import { asMarkdown, copying, isRich, withBoxes } from './clip'
import { OWN } from './exchange'
import { TINT, unsafe, untint } from './notion'
import { Contents, Trail } from './outline'
import { Ask, BlockSide, MoveBlocks, TURN, turnInto, type Job } from './BlockMenu'
import { copyPicked, pickedIds, picking, removePicked, unpick } from './select'
import { follow, goNew, Icon, Menu, ownLink, titleOf } from './ui'
import { Suggestions } from './suggest'
import { PhoneBar } from './PhoneBar'
import { Tab, TabList } from './tabsBlock'
import { useNested } from './nest'
import { Bookmark, toCard, ButtonBlock, Callout, Column, ColumnList, DbBlock, Embed, embedOf, Equation, Here, InlineEquation, Mention, PageLink, Synced } from './blocks'

const schema = BlockNoteSchema.create({
  blockSpecs: { ...defaultBlockSpecs, codeBlock: CodeBlock, contents: Contents(), trail: Trail(), callout: Callout(), pageLink: PageLink(), database: DbBlock(), columnList: ColumnList(), column: Column(), tabList: TabList(), tab: Tab(), equation: Equation(), embed: Embed(), synced: Synced(), button: ButtonBlock(), bookmark: Bookmark() },
  inlineContentSpecs: { ...defaultInlineContentSpecs, mention: Mention, math: InlineEquation },
})

/** Add Markdown to the end of a page, open or not. A line such as {{database ID}} or {{pageLink ID}} becomes that block. */
export async function fill(space: Space, id: string, md: string) {
  const o = space.openPage(id); await o.ready
  try {
    const ed = BlockNoteEditor.create({ schema }), blocks: any[] = []
    // Blocks that Markdown has no words for are held back, with a word in their place that is swapped for them afterwards. That way they can sit inside lists too.
    const known = space.snap.pages, held: any[] = [], hold = (b: any, tag = 'B') => { held.push(b); return `HL${tag}${held.length - 1}E` }
    const words = (l: any[]): any[] => l.flatMap((c): any[] => {
      if (c.type === 'link') { const p = c.href.startsWith(OWN) ? c.href.slice(OWN.length) : ''; return !p ? [{ ...c, content: words(c.content).map(x => x.type === 'math' ? { type: 'text', text: x.props.tex, styles: {} } : x) }] : known[p] ? [{ type: 'mention', props: { kind: 'page', page: p, text: '' } }] : c.content }
      return c.type !== 'text' || !/HLM\d+E/.test(c.text) ? [c] : c.text.split(/(HLM\d+E)/).filter(Boolean).map((x: string) => { const m = /^HLM(\d+)E$/.exec(x); return !m ? { ...c, text: x } : c.styles?.code ? { ...c, text: `$${held[+m[1]].props.tex}$` } : held[+m[1]] })
    })
    const tidy = (l: any[]): any[] => l.flatMap((b): any[] => {
      const children = tidy(b.children ?? []), c = b.content, m = Array.isArray(c) && c.length === 1 && /^\s*HLB(\d+)E\s*$/.exec(c[0].text ?? '')
      if (m) { const h = held[+m[1]]; return b.type === 'paragraph' ? [{ ...h, children: [...(h.children ?? []), ...children] }] : [{ ...b, content: [], children: [h, ...children] }] }
      const look: Record<string, unknown> = {}, line = (l: any[]) => { const w = words(l); return w.some(x => TINT.test(x.text ?? '') || x.type === 'link') ? untint(w, look) : w }
      const content = Array.isArray(c) ? line(c) : c?.rows ? { ...c, rows: c.rows.map((r: any) => ({ ...r, cells: r.cells.map((x: any) => x.content ? { ...x, content: line(x.content) } : Array.isArray(x) ? line(x) : x) })) } : c
      return [{ ...b, props: { ...b.props, ...(b.type === 'codeBlock' ? { language: language(b.props?.language) } : c?.rows ? {} : look) }, children, content }]
    })
    const flat = (t: string, pad: string) => t.split('\n').map(l => l.startsWith(pad) ? l.slice(pad.length) : l).join('\n')
    const build = (t: string): any[] => tidy(ed.tryParseMarkdownToBlocks(t.replace(/^([ \t]*)(```|~~~)[\s\S]*?^\1\2[ \t]*$|^([ \t]*)<(aside|columns|details)( \w+)?>([^\n]*?|[\s\S]*?\n\3)<\/\4\5>[ \t]*$|^([ \t]*)\{\{(\w+)(?: (.+))?\}\}[ \t]*$|^([ \t]*)\$\$([^$]+)\$\$[ \t]*$/gm, (all, _p, fence, p1, tag, key, box, p2, kind, value, p3, tex) => {
      if (fence) return all
      let b: any; const pad = p1 ?? p2 ?? p3
      if (tag === 'columns') {
        const cols = flat(box, pad).split(new RegExp(`^<column${key ?? ''}(?: ([\\d.]+))?>$`, 'm')).slice(1), l = cols.flatMap((c: string, i: number) => i % 2 ? [{ type: 'column', props: { width: Number(cols[i - 1]) || 0 }, children: build(c ?? '').flatMap(b => b.type === 'columnList' ? b.children.flatMap((c: any) => c.children) : [b]) }] : [])
        l.forEach(c => { if (!c.children.length) c.children.push({ type: 'paragraph' }) }); b = l.length > 1 ? { type: 'columnList', children: l } : { type: 'paragraph', content: [], children: l[0]?.children ?? [] }
      } else if (tag === 'details') {
        const m = /^\s*(?:<summary>(.*)<\/summary>)?([\s\S]*)$/.exec(flat(box, pad))!, [first] = build(m[1] ?? ''), children = build(m[2])
        b = first?.type === 'heading' ? { ...first, props: { ...first.props, isToggleable: true }, children } : { type: 'toggleListItem', props: first?.type === 'paragraph' ? first.props : {}, content: Array.isArray(first?.content) ? first.content : [], children }
      } else if (box !== undefined) {
        const m = /^\s*([\ue080-\ue0fe])?((?:https:\/\/\S+(?=\n))|\p{Extended_Pictographic}[\p{Extended_Pictographic}\u200d\ufe0f\u{1f3fb}-\u{1f3ff}]*)?\s*([\s\S]*)$/u.exec(flat(box, pad))!, [first, ...rest] = build(m[3]), props: Record<string, unknown> = { icon: m[2] ?? '' }; if (m[1]) untint([{ type: 'text', text: m[1], styles: {} }], props)
        b = first?.type === 'paragraph' && Array.isArray(first.content) ? { type: 'callout', props, content: first.content, children: [...first.children, ...rest] } : { type: 'callout', props, children: first ? [first, ...rest] : [] }
      } else b = tex ? { type: 'equation', props: { tex: tex.trim().replace(/\s*\n\s*/g, ' ') } } : kind === 'callout' ? { type: 'callout', content: value } : { type: kind, props: !value ? {} : kind === 'bookmark' ? JSON.parse(decodeURIComponent(value)) : kind === 'equation' ? { tex: value } : { page: value.split(' ')[0], ...(kind === 'database' && value.includes(' ') && { own: value.split(' ')[1] }) } }
      return `\n${pad}${hold(b)}\n`
    }).replace(/^([ \t]*)(```|~~~)[\s\S]*?^\1\2[ \t]*$|(`[^`\n]+`)|(?<![\\$\w])\$(?=[^\s$])([^$\n]{1,300}?)(?<=[^\s\\])\$(?![\d$])/gm, (all, _p, fence, code, tex) => fence || code || !(/[\\^_={}]/.test(tex) || /^[^\s$]*[a-z][^\s$]*$/i.test(tex)) || /\]\(|HLB\d/.test(tex) ? all : hold({ type: 'math', props: { tex } }, 'M'))))
    blocks.push(...JSON.parse(JSON.stringify(build(md)), (_, v) => typeof v === 'string' ? unsafe(v) : v))
    await append(space, id, blocks)
  } finally { space.closePage(id) }
}
/** Put blocks at the end of a page, open or not. */
async function append(space: Space, id: string, blocks: any[]) {
  const o = space.openPage(id); await o.ready
  try {
    const ed = BlockNoteEditor.create({ schema }), withIds = (l: any[]): any[] => l.map(b => ({ ...b, id: newId(), children: withIds(b.children ?? []) }))
    const from = new Y.Doc().getXmlFragment('body'); blocksToYXmlFragment(ed as any, withIds(blocks) as any, from)
    const body = o.doc.getXmlFragment('body'), group = body.length ? body.get(0) as Y.XmlElement : null, add = (from.get(0) as Y.XmlElement)
    o.doc.transact(() => { if (group) group.push(add.toArray().map(x => (x as Y.XmlElement).clone())); else body.push([add.clone()]) })
  } finally { space.closePage(id) }
}

/** A web page's text as Markdown, by way of blocks. */
export const fromHtml = (html: string) => { const ed = BlockNoteEditor.create({ schema }); return ed.blocksToMarkdownLossy(ed.tryParseHTMLToBlocks(html)) }

/** A page's text as Markdown. Blocks that Markdown has no words for become the nearest thing it has. */
export async function markdown(space: Space, id: string, to: { ref: (url: string, name?: string) => Promise<string>; link: (page: string) => string }) {
  const refs = new Map<string, string>() // swapped in at the end, or the browser would try to load them
  const ed = BlockNoteEditor.create({ schema }), pages = space.snap.pages, text = (t: string) => ({ type: 'text', text: t, styles: {} }), para = (content: any[], props = {}) => ({ type: 'paragraph', props, content, children: [] as any[] })
  const url = (p: string) => to.link(p) || location.href.replace(/#.*/, '') + `#/${space.id}/${p}`, linkTo = (p: string) => ({ type: 'link', href: url(p), content: [text(titleOf(pages[p]))] })
  const line = (c: any): any => Array.isArray(c) ? c.map(i => i.type === 'mention' ? i.props.kind === 'page' ? linkTo(i.props.page) : text(i.props.kind === 'date' ? showDate(i.props.text) : '@' + i.props.text) : i.type === 'math' ? text(`$${i.props.tex}$`) : i) : c
  const read = async (page: string, seen: string[]): Promise<any[]> => { const o = space.openPage(page); try { await o.ready; const f = o.doc.getXmlFragment('body'); return f.length ? await turn(yXmlFragmentToBlocks(ed, f) as any[], seen) : [] } finally { space.closePage(page) } }
  const turn = async (l: any[], seen: string[]): Promise<any[]> => {
    const out: any[] = []
    for (const b of l) {
      const children = await turn(b.children ?? [], seen), p = b.props
      if (b.type === 'pageLink' || b.type === 'database') { if (pages[p.page]) out.push(para([linkTo(p.page)])) }
      else if (b.type === 'callout') out.push({ type: 'quote', props: {}, content: line(b.content), children })
      else if (b.type === 'equation') out.push(para([text(`$$${p.tex}$$`)]))
      else if (b.type === 'bookmark') out.push(para([{ type: 'link', href: p.url, content: [text(p.title || p.url)] }]))
      else if (b.type === 'embed') { if (p.url) out.push(para([{ type: 'link', href: p.url, content: [text(p.url)] }])) }
      else if (b.type === 'synced') { if (pages[p.page] && !seen.includes(p.page)) out.push(...await read(p.page, [...seen, p.page])) }
      else if (b.type === 'columnList' || b.type === 'column' || b.type === 'tabList') out.push(...children)
      else if (b.type === 'tab') out.push({ type: 'heading', props: { level: 3 }, content: [text(p.name || 'Untitled')], children: [] }, ...children)
      else if (['button', 'contents', 'trail'].includes(b.type)) continue
      else { let u = p?.url; if (u) { const real = await to.ref(u, p.name); if (real !== u) refs.set(u = `data:,hl${refs.size}x`, real) } out.push({ ...b, id: undefined, props: u ? { ...p, url: u } : p, content: line(b.content), children }) }
    }
    return out
  }
  let md = ed.blocksToMarkdownLossy(await turn(await read(id, []), [])); for (const [a, b] of refs) md = md.replaceAll(a, () => b)
  return md
}

/** An older version of a page, to look at only. */
export function Preview({ space, id, data }: { space: Space; id: string; data: Uint8Array }) {
  const here = useMemo(() => ({ space, page: id, inside: [id], Nested }), [space, id])
  return <Here.Provider value={here}><Old data={data} /></Here.Provider>
}
function Old({ data }: { data: Uint8Array }) {
  useLook(); const [doc] = useState(() => { const d = new Y.Doc(); Y.applyUpdate(d, data); return d })
  const editor = useCreateBlockNote(withCollaboration({ schema, extensions: [highlight(), diagrams()], resolveFileUrl: fileUrl, collaboration: { fragment: doc.getXmlFragment('body'), user: { name: '', color: '#000' } } } as any) as any)
  return <BlockNoteView editor={editor as any} editable={false} theme={isDark() ? 'dark' : 'light'} />
}

/** A copy of a page to change freely. Nothing is kept until it is handed in. */
export function Try({ space, id, data, onReady }: { space: Space; id: string; data: Uint8Array; onReady: (text: () => Uint8Array) => void }) {
  useLook(); const [doc] = useState(() => { const d = new Y.Doc(); Y.applyUpdate(d, data); return d }), here = useMemo(() => ({ space, page: id, inside: [id], Nested }), [space, id])
  const editor = useCreateBlockNote(withCollaboration({ domAttributes: { editor: { 'aria-label': 'Your copy of the page' } }, schema, extensions: [highlight(), diagrams()], resolveFileUrl: fileUrl, collaboration: { fragment: doc.getXmlFragment('body'), user: { name: '', color: '#000' } } } as any) as any)
  useEffect(() => onReady(() => Y.encodeStateAsUpdate(doc)), [doc])
  return <Here.Provider value={here}><BlockNoteView editor={editor as any} theme={isDark() ? 'dark' : 'light'} /></Here.Provider>
}

/** People who can only look may read comments but not add or change them. */
class Reader extends DefaultThreadStoreAuth { constructor(id: string) { super(id, 'comment') } canCreateThread = () => false; canAddComment = () => false; canUpdateComment = () => false; canDeleteComment = () => false; canDeleteThread = () => false; canResolveThread = () => false; canUnresolveThread = () => false; canAddReaction = () => false; canDeleteReaction = () => false }

export function Editor({ space, id, talk, still }: { space: Space; id: string; /** Only to read. */ still?: boolean; /** Where to list the comments, while that is open. */ talk?: HTMLElement | null }) {
  const [page, setPage] = useState<OpenPage | null>(null)
  useEffect(() => {
    let live = true
    const o = space.openPage(id)
    void o.ready.then(() => live && setPage(o))
    return () => { live = false; setPage(null); space.closePage(id) }
  }, [space, id])
  const up = useContext(Here), inside = up?.inside
  const here = useMemo(() => ({ space, page: space.snap.pages[id]?.kind === 'synced' ? up?.page ?? id : id, inside: [...(inside ?? []), id], Nested }), [space, id, inside, up?.page])
  return page ? <Here.Provider value={here}><Body key={id} space={space} id={id} page={page} talk={talk} still={still} /></Here.Provider> : <div className="editor-wait" />
}
function Nested({ id }: { id: string }) { return <Editor space={useContext(Here).space} id={id} /> }

/** Puts a block's + and handle level with the middle of its first line, whatever its size. The editor's own distances only fit its own heading sizes. */
const besideLine = { useFloatingOptions: { middleware: [{ name: 'firstLine', fn: ({ x, y, rects, elements }: any) => {
  const block: HTMLElement | undefined = elements.reference.contextElement, box = block?.matches('.bn-block-content') ? block : block?.querySelector<HTMLElement>('.bn-block-content'); if (!block || !box) return { x, y }
  const line = box.querySelector<HTMLElement>('.embed-title,.bn-inline-content,.pagelink,.btn') ?? box, at = line.getBoundingClientRect(), css = getComputedStyle(line), text = line.matches('.bn-inline-content')
  const height = text ? parseFloat(css.lineHeight) || parseFloat(css.fontSize) * 1.5 : Math.min(at.height, 34)
  return { x, y: y + at.top + (text ? parseFloat(css.paddingTop) : 0) + height / 2 - block.getBoundingClientRect().top - rects.floating.height / 2 }
} }] } }

/** A link pasted on an empty line can become a card, and one to a video, song or map can become the thing itself. */
interface Offer { id: string; url: string; embed?: string }
function offer(t: string, ed: any): Offer | undefined {
  const b = ed.getTextCursorPosition().block; if (!/^https?:\/\/\S+$/i.test(t) || !URL.canParse(t) || b.type !== 'paragraph' || b.content.length) return
  const e = embedOf(t); return { id: b.id, url: t, embed: e && e.url !== new URL(t).href ? e.name : undefined }
}
/** Asks how a pasted link should look. It never takes the cursor: typing on, or pressing elsewhere, leaves a plain link. */
function LinkAs({ at, editor, done }: { at: Offer; editor: any; done: () => void }) {
  const box = useRef<HTMLDivElement>(null), shut = useRef(done); shut.current = done
  useLayoutEffect(() => {
    const el = editor.prosemirrorView.dom.querySelector(`[data-id="${at.id}"]`), b = box.current!; if (!el) return shut.current()
    const place = () => { const r = el.getBoundingClientRect(), v = window.visualViewport, end = v ? v.offsetTop + v.height : innerHeight, y = r.bottom + 6 + b.offsetHeight > end - 60 ? r.top - b.offsetHeight - 6 : r.bottom + 6; b.style.left = Math.max(8, Math.min(r.left, innerWidth - b.offsetWidth - 8)) + 'px'; b.style.top = Math.max(8, y) + 'px' }
    place(); const key = (e: KeyboardEvent) => { if (!['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation() } shut.current() } }, down = (e: Event) => { if (!b.contains(e.target as Element)) shut.current() }
    document.addEventListener('keydown', key, true); document.addEventListener('pointerdown', down, true); document.addEventListener('scroll', place, true); addEventListener('resize', place)
    return () => { document.removeEventListener('keydown', key, true); document.removeEventListener('pointerdown', down, true); document.removeEventListener('scroll', place, true); removeEventListener('resize', place) }
  }, [at])
  const run = (f: () => void) => () => { done(); f() }
  return createPortal(<div ref={box} className="link-as" role="toolbar" aria-label="Show this link as" onPointerDown={e => e.preventDefault()} onMouseDown={e => e.preventDefault()}>
    <button onClick={run(() => toCard(editor, at.id, at.url))}><BookmarkIcon size={16} />Card</button>{at.embed && <button onClick={run(() => { if (editor.getBlock(at.id)) editor.replaceBlocks([at.id], [{ type: 'embed', props: { url: at.url } }]) })}><AppWindow size={16} />{at.embed}</button>}<button onClick={done}><Link2 size={16} />Plain link</button></div>, document.body)
}
/** The blocks picked as a whole, leaving out those inside another picked one. */
const taken = (editor: any): any[] => { const l = pickedIds(editor.prosemirrorState); return l.map(i => editor.getBlock(i)).filter(b => { if (!b) return false; for (let p = editor.getParentBlock(b.id); p; p = editor.getParentBlock(p.id)) if (l.includes(p.id)) return false; return true }) }
/** What can be done to marked text. Blocks with an address of their own have their own options, not those of a picture. */
function Marks() { const editor = useBlockNoteEditor<any, any, any>(), type = useEditorState({ editor, selector: ({ editor }) => editor.getSelection()?.blocks.length ? '' : editor.getTextCursorPosition().block.type }); return ['bookmark', 'embed'].includes(type) ? null : <FormattingToolbar /> }
function Body({ space, id, page, talk, still }: { still?: boolean; space: Space; id: string; page: OpenPage; talk?: HTMLElement | null }) {
  useLook()
  const called = (n: any) => { const a = n.attrs, page = a.page && titleOf(space.snap.pages[a.page]); return n.type.name === 'mention' ? a.kind === 'page' ? page : a.kind === 'date' ? showDate(a.text) : '@' + a.text : n.type.name === 'bookmark' ? [a.title, a.url].filter((x, i, l) => x && l.indexOf(x) === i).join('\n') : page || a.tex || a.url || (n.type.name === 'divider' ? '---' : '') }
  const off = still || space.readOnly || !!space.snap.pages[id]?.locked
  const [picked, setPicked] = useState(0), [job, setJob] = useState<Job | null>(null), [pasted, setPasted] = useState<Offer>(), extensions = useMemo(() => { const me = config.me?.id ?? ''; return [picking(setPicked)(), copying(called)(), highlight(), diagrams(), CommentsExtension({ threadStore: new YjsThreadStore(me, space.threads(id), space.readOnly ? new Reader(me) : new DefaultThreadStoreAuth(me, 'editor')), resolveUsers: async ids => ids.map(i => ({ id: i, username: space.snap.people[i]?.name ?? 'Someone', avatarUrl: /^data:image\//.test(space.snap.people[i]?.face ?? '') ? space.snap.people[i].face! : '' })) })] }, [])
  const user = useMemo(() => ({ name: config.me?.name ?? 'Someone', color: config.face?.color ?? colorFor(config.me?.id ?? '') }), []), nested = space.snap.pages[id]?.kind === 'synced'
  const editor = useCreateBlockNote(withCollaboration({
    // The handle shows from anywhere beside a block, not only over its text, so it does not vanish on the way to it.
    domAttributes: { editor: { 'aria-label': 'Text of this page' } }, sideMenu: { hoverMargin: 140 }, schema, extensions, uploadFile: (f: File) => addFile(space.id, f), resolveFileUrl: fileUrl,
    links: { onClick: (e: MouseEvent) => { const a = (e.target as HTMLElement).closest?.('a'); if (!a?.href) return false; follow(a.href) } },
    // A link to a page of this space, pasted by itself, becomes a mention that keeps the page's name.
    pasteHandler: ({ event, editor: ed, defaultPasteHandler }: any) => {
      const t = event.clipboardData?.getData('text/plain').trim() ?? '', own = /^\S+$/.test(t) ? ownLink(t) : null, p = own?.space === space.id && space.snap.pages[own.page]
      if (!p || !ed.prosemirrorState.selection.empty || ed.getTextCursorPosition().block.type === 'codeBlock') {
        const d: DataTransfer = event.clipboardData, html = d.getData('text/html'), words = d.getData('text/plain')
        if (d.types.includes('blocknote/html') || d.types.includes('vscode-editor-data') || ed.getTextCursorPosition().block.type === 'codeBlock') return defaultPasteHandler()
        const link = offer(t, ed); if (link) { const done = defaultPasteHandler(); setTimeout(() => setPasted(link), 50); return done }
        // The layout another app sends along is worth more than its bare text.
        if (isRich(html)) { const boxes = withBoxes(html); if (!boxes) return defaultPasteHandler({ prioritizeMarkdownOverHTML: false }); ed.pasteHTML(boxes); return true }
        if (!words.trim().includes('\n') && !/^\s*\[[ xX]?\]\s/.test(words)) return defaultPasteHandler()
        ed.pasteMarkdown(asMarkdown(words)); return true
      }
      ed.insertInlineContent([own!.block ? { type: 'link', href: t, content: titleOf(p) } : { type: 'mention', props: { kind: 'page', page: p.id, text: '' } }, ' ']); return true
    },
    collaboration: { fragment: page.doc.getXmlFragment('body'), user, provider: page.provider?.awareness ? { awareness: page.provider.awareness } : undefined },
  }))
  useNested(space, id, page, editor)
  const inline = (type: string, props: object) => editor.insertInlineContent([{ type, props }, ' '] as any), link = (kind: string, props: { page?: string; text?: string; remind?: string }) => inline('mention', { kind, page: '', text: '', ...props }), dated = (d: string) => dateBucket(d, 'day').name + (d.length > 10 ? `, ${clock(new Date(d))}` : ''), remind = (d: string) => ({ title: `Remind me: ${dated(d)}`, group: 'Reminders', icon: <Bell size={18} />, onItemClick: () => link('date', { text: d, remind: config.me?.id }) })
  const put = (b: object) => { insertOrUpdateBlockForSlashMenu(editor, b as any) }
  const columns = (n: number) => { const b = insertOrUpdateBlockForSlashMenu(editor, { type: 'columnList', children: Array.from({ length: n }, () => ({ type: 'column', children: [{ type: 'paragraph' }] })) } as any) as any; const first = b?.children?.[0]?.children?.[0]; if (first) editor.setTextCursorPosition(first.id) }
  const group = 'Workspace', slash = async (q: string) => { const pages = Object.values(space.snap.pages).filter(p => !inTrash(space.snap, p.id)); return filterSuggestionItems([
    { title: 'Page', subtext: 'A new page inside this one', group, aliases: ['subpage', 'new'], icon: <FileText size={18} />, onItemClick: () => { const p = space.add({ parent: nested ? null : id }); put({ type: 'pageLink', props: { page: p } }); goNew(space.id, p) } },
    { title: 'Database', subtext: 'Table, board, calendar and more', group, aliases: ['board', 'kanban', 'tracker', 'calendar', 'timeline', 'chart'], icon: <DbIcon size={18} />, onItemClick: () => { const p = space.addDatabase(nested ? null : id, 'New database'); put({ type: 'database', props: { page: p } }) } },
    ...(q.length > 1 ? pages.filter(p => p.kind === 'db').map(p => ({ title: 'Show ' + titleOf(p), subtext: 'An existing database', group, aliases: ['linked'], icon: <Table2 size={18} />, onItemClick: () => put({ type: 'database', props: { page: p.id } }) })) : []),
    { title: 'Table of contents', subtext: 'The headings of this page', group, aliases: ['toc', 'outline', 'headings'], icon: <TableOfContents size={18} />, onItemClick: () => put({ type: 'contents' }) },
    { title: 'Breadcrumb', subtext: 'Where this page is', group, aliases: ['path', 'trail'], icon: <Route size={18} />, onItemClick: () => put({ type: 'trail' }) },
    { title: 'Diagram', subtext: 'A flow chart and more, from text', group, aliases: ['mermaid', 'flowchart', 'graph', 'sequence'], icon: <Workflow size={18} />, onItemClick: () => put({ type: 'codeBlock', props: { language: 'mermaid' }, content: 'flowchart LR\n  Idea --> Plan --> Done' }) },
    { title: 'Callout', subtext: 'Make something stand out', group, aliases: ['note', 'info', 'tip'], icon: <Info size={18} />, onItemClick: () => put({ type: 'callout' }) },
    { title: 'Tabs', subtext: 'Parts of a page, shown one at a time', group, aliases: ['tab', 'sections', 'layout'], icon: <AppWindow size={18} />, onItemClick: () => { const b = insertOrUpdateBlockForSlashMenu(editor, { type: 'tabList', children: [1, 2].map(n => ({ type: 'tab', props: { name: `Tab ${n}` }, children: [{ type: 'paragraph' }] })) } as any) as any, first = b?.children?.[0]?.children?.[0]; if (first) editor.setTextCursorPosition(first.id) } },
    { title: '2 columns', subtext: 'Side by side', group, aliases: ['columns', 'layout', 'split'], icon: <Columns2 size={18} />, onItemClick: () => columns(2) },
    { title: '3 columns', subtext: 'Side by side', group, aliases: ['columns', 'layout', 'split'], icon: <Columns3 size={18} />, onItemClick: () => columns(3) },
    { title: 'Bookmark', subtext: 'A link with its title and picture', group, aliases: ['link', 'card', 'web', 'url', 'website', 'preview'], icon: <BookmarkIcon size={18} />, onItemClick: () => put({ type: 'bookmark' }) },
    { title: 'Embed', subtext: 'A video, map, song or website', group, aliases: ['youtube', 'video', 'spotify', 'map', 'figma', 'website', 'iframe'], icon: <SquareArrowOutUpRight size={18} />, onItemClick: () => put({ type: 'embed' }) },
    { title: 'Equation', subtext: 'Maths on its own line', group, aliases: ['math', 'latex', 'katex', 'formula'], icon: <Radical size={18} />, onItemClick: () => put({ type: 'equation' }) },
    { title: 'Inline equation', subtext: 'Maths inside a sentence', group, aliases: ['math', 'latex', 'formula'], icon: <Radical size={18} />, onItemClick: () => inline('math', { tex: 'x^2' }) },
    { title: 'Button', subtext: 'Add a row, make a page and more', group, aliases: ['action', 'automation'], icon: <MousePointerClick size={18} />, onItemClick: () => put({ type: 'button' }) },
    ...(nested ? [] : [{ title: 'Synced block', subtext: 'The same content on many pages', group, aliases: ['mirror', 'shared'], icon: <RefreshCw size={18} />, onItemClick: () => { const p = space.add({ parent: null, kind: 'synced' }); put({ type: 'synced', props: { page: p } }) } },
      ...(q.length > 2 ? pages.filter(p => p.kind === 'synced' && !p.draft && pageState.get(p.id)?.text?.trim()).map(p => ({ title: 'Synced: ' + pageState.get(p.id)!.text!.trim().slice(0, 40), subtext: 'Show this block here too', group, icon: <RefreshCw size={18} />, onItemClick: () => put({ type: 'synced', props: { page: p.id } }) })) : [])]),
    { title: 'Reminder', subtext: 'A date that brings itself up', group, aliases: ['remind', 'alarm', 'notify'], icon: <Bell size={18} />, onItemClick: () => link('date', { text: readWhen('tomorrow 9am')!, remind: config.me?.id }) },
    { title: 'Today', subtext: 'Mention today’s date', group, aliases: ['date', 'now'], icon: <CalendarDays size={18} />, onItemClick: () => link('date', { text: iso() }) },
    ...getDefaultReactSlashMenuItems(editor).map(i => i.title === 'Code Block' ? { ...i, subtext: 'Code or a command, with a button to copy it', aliases: [...i.aliases ?? [], 'copy', 'snippet', 'command'] } : i),
  ], q) }
  const pageItems = (only?: boolean) => Object.values(space.snap.pages).filter(p => p.id !== id && p.kind !== 'template' && p.kind !== 'synced' && !inTrash(space.snap, p.id)).sort((a, b) => b.updated - a.updated).map(p => ({ title: titleOf(p), group: only ? 'Link to' : 'Pages', icon: <Icon page={p} />, onItemClick: () => link('page', { page: p.id }) }))
  const newPage = (q: string) => q.trim() ? [{ title: `New page “${q.trim()}”`, group: 'Make', icon: <FileText size={18} />, onItemClick: () => link('page', { page: space.add({ parent: nested ? null : id, title: q.trim() }) }) }] : []
  const wiki = async (q: string) => [...filterSuggestionItems(pageItems(true), q).slice(0, 12), ...newPage(q)]
  const mention = async (q: string) => {
    const s = space.snap, typed = q.length > 2 ? readWhen(q) : undefined, ring = /^remind( me)?( |$)/i.exec(q), then = ring && readWhen(q.slice(ring[0].length).replace(/^(on|at) /i, ''))
    if (ring) return then ? [remind(then)] : ['in 1 hour', 'tomorrow 9am', 'next week'].map(t => remind(readWhen(t)!))
    if (/^re?m?i?n?d?$/i.test(q) && q) return [...['in 1 hour', 'tomorrow 9am'].map(t => remind(readWhen(t)!)), ...filterSuggestionItems(pageItems(), q).slice(0, 8)]
    return [...(typed ? [{ title: dated(typed), group: 'Dates', icon: <CalendarDays size={18} />, onItemClick: () => link('date', { text: typed }) }] : []), ...filterSuggestionItems([
      ...[['Today', 0], ['Tomorrow', 1], ['Next week', 7]].filter(([, n]) => addDays(iso(), n as number) !== typed).map(([t, n]) => ({ title: t as string, group: 'Dates', icon: <CalendarDays size={18} />, onItemClick: () => link('date', { text: addDays(iso(), n as number) }) })),
      ...Object.values(s.people).map(p => ({ title: p.name, group: 'People', icon: <UserRound size={18} />, onItemClick: () => link('person', { text: p.name }) })),
      ...pageItems(),
    ], q).slice(0, 14), ...newPage(q)]
  }
  const ask = useMemo(() => ({ move: setJob, append: (p: string, l: any[]) => append(space, p, l) }), [space])
  return <Ask.Provider value={ask}>{!still && <Suggestions space={space} editor={editor} id={id} />}<BlockNoteView editor={editor} editable={!off} theme={isDark() ? 'dark' : 'light'} slashMenu={false} sideMenu={false} formattingToolbar={false}>
    <FormattingToolbarController formattingToolbar={Marks} />
    <SideMenuController sideMenu={BlockSide} floatingUIOptions={besideLine} />
    <SuggestionMenuController triggerCharacter="/" getItems={slash} />
    <SuggestionMenuController triggerCharacter="@" getItems={mention} />
    <SuggestionMenuController triggerCharacter="[[" getItems={wiki} />
    {!off && <PhoneBar editor={editor} />}
    {talk && createPortal(<div className={`bn-root bn-container bn-mantine ${isDark() ? 'dark' : 'light'}`} data-color-scheme={isDark() ? 'dark' : 'light'} data-mantine-color-scheme={isDark() ? 'dark' : 'light'}><ThreadsSidebar filter="all" sort="position" /></div>, talk)}
  </BlockNoteView>
    {pasted && !off && <LinkAs key={pasted.id} at={pasted} editor={editor} done={() => setPasted(undefined)} />}
    {job && <MoveBlocks job={job} done={() => setJob(null)} append={ask.append} />}
    {picked > 0 && !off && <div className="picked-bar" role="toolbar" aria-label="Selected blocks" onPointerDown={e => e.preventDefault()} onMouseDown={e => e.preventDefault()}><b>{picked} selected</b>
      <Menu title="Turn into" width={190} label={<><Shapes size={16} />Turn into</>}>{close => TURN.map(([n, type, props]) => <button key={n} className="item" onMouseDown={e => e.preventDefault()} onClick={() => { close(); turnInto(editor, taken(editor), type, props) }}>{n}</button>)}</Menu>
      <Menu title="Colour" width={230} label={<><Paintbrush size={16} />Colour</>}>{close => (['textColor', 'backgroundColor'] as const).map(k => <div key={k}><h4>{k === 'textColor' ? 'Text' : 'Background'}</h4><div className="inks">{['default', 'gray', 'brown', 'red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink'].map(c => <button key={c} aria-label={`${k === 'textColor' ? 'Text' : 'Background'}: ${c === 'default' ? 'none' : c}`} title={c === 'default' ? 'None' : c[0].toUpperCase() + c.slice(1)} data-ink={k === 'textColor' ? c : undefined} data-paper={k === 'backgroundColor' ? c : undefined} onClick={() => { close(); const l = taken(editor); editor.transact(() => l.forEach(b => k in b.props && editor.updateBlock(b.id, { props: { [k]: c } } as any))) }}>A</button>)}</div></div>)}</Menu>
      <button onClick={() => { const l = taken(editor); unpick(editor as any); setJob({ blocks: l, editor }) }}><FolderInput size={16} />Move to</button><button onClick={() => copyPicked(editor as any)}><Copy size={16} />Duplicate</button><button onClick={() => removePicked(editor as any)}><Trash2 size={16} />Delete</button><button aria-label="Clear selection" title="Clear selection" onClick={() => unpick(editor as any)}><X size={16} /></button></div>}</Ask.Provider>
}
