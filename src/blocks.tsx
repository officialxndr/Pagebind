import { useContext, useEffect, useState } from 'react'
import { createReactBlockSpec, createReactInlineContentSpec } from '@blocknote/react'
import { Bell, Bookmark as Mark, Check, Info, Link2, MousePointerClick, RefreshCw, Settings2, SquareArrowOutUpRight, X } from 'lucide-react'
import { call, config, newId } from './config'
import { inTrash, useSnap, type Action } from './space'
import { Here } from './here'
import { ActionList, runActions } from './actions'
import { Database, firstView } from './Database'
import { EmojiPicker } from './emoji'
import { remindAt } from './inbox'
import { clock, dateBucket, dayOf, isDay, showDate } from './values'
import { Glyph, go, Icon, Menu, TextField, titleOf, toast } from './ui'

export { Here }

function PageChip({ id, block }: { id: string; block?: boolean }) {
  const { space } = useContext(Here), s = useSnap(space), p = s.pages[id], gone = !p || inTrash(s, id)
  return <button className={block ? 'pagelink' : 'mention'} data-page-link={gone ? undefined : id} disabled={gone} contentEditable={false} onClick={() => go(space.id, id)}><Icon page={p} size={block ? 18 : 15} />{gone ? space.guest ? 'A page that is not shared' : 'Deleted page' : titleOf(p)}</button>
}
/** A date in the text. It can be moved, given a time, and bring itself up when it comes. */
function DateChip({ v, remind, set }: { v: string; remind: string; set?: (p: { text?: string; remind?: string }) => void }) {
  const { space } = useContext(Here), t = v.slice(11), late = !!remind && remindAt(v, 'at') < Date.now(), who = remind && remind !== config.me?.id ? space.snap.people[remind]?.name : '', inner = <>{remind ? <Bell size={13} /> : '@'}{dateBucket(v, 'day').name}{t && `, ${clock(new Date(v))}`}</>, look = 'mention date' + (late ? ' late' : '')
  if (!set || !isDay(v)) return <span className={look + ' still'}>{isDay(v) ? inner : '@' + v}</span>
  return <span contentEditable={false}><Menu className={look} title={remind ? `Reminds ${who || 'you'} ${showDate(v)}` : 'Change this date'} width={270} label={inner}>{() => <><label className="field">Date<input type="date" value={dayOf(v)} onChange={e => e.target.value && set({ text: e.target.value + v.slice(10) })} /></label><label className="field">Time<input type="time" value={t} onChange={e => set({ text: dayOf(v) + (e.target.value && 'T' + e.target.value) })} /></label>
    <label className="item"><input type="checkbox" className="check" checked={!!remind} onChange={e => set({ remind: e.target.checked ? config.me?.id ?? '' : '' })} />Remind {who || 'me'}<span className="end muted">{t ? 'at the time' : 'at 9:00'}</span></label></>}</Menu></span>
}
export const Mention = createReactInlineContentSpec(
  { type: 'mention', propSchema: { kind: { default: 'page' }, page: { default: '' }, text: { default: '' }, /** Dates: the person to remind then. */ remind: { default: '' } }, content: 'none' } as const,
  { render: ({ inlineContent: { props }, updateInlineContent, editor }) => props.kind === 'page' ? <PageChip id={props.page} /> : props.kind === 'date' ? <DateChip v={props.text} remind={props.remind} set={editor.isEditable ? p => updateInlineContent({ type: 'mention', props: { ...props, ...p } }) : undefined} /> : <span className="mention still">@{props.text}</span> },
)
function CalloutIcon({ icon, set }: { icon: string; set?: (icon: string) => void }) {
  const shown = icon ? <span className="emo"><Glyph icon={icon} /></span> : <Info size={18} />
  return !set ? shown : <Menu className="callout-icon" title="Change icon" width={328} label={shown}>{close => <><EmojiPicker pick={e => { set(e); close() }} />{icon && <button className="item" onClick={() => { set(''); close() }}><X size={16} />Remove icon</button>}</>}</Menu>
}
export const Callout = createReactBlockSpec({ type: 'callout', propSchema: { icon: { default: '' }, backgroundColor: { default: 'default' }, textColor: { default: 'default' } }, content: 'inline' }, { render: ({ block, editor, contentRef }) => <div className="callout"><span contentEditable={false}><CalloutIcon icon={block.props.icon} set={editor.isEditable ? icon => editor.updateBlock(block, { props: { icon } } as any) : undefined} /></span><div ref={contentRef} /></div> })
export const PageLink = createReactBlockSpec({ type: 'pageLink', propSchema: { page: { default: '' } }, content: 'none' }, { render: ({ block }) => <PageChip id={block.props.page} block /> })
export const DbBlock = createReactBlockSpec({ type: 'database', propSchema: { page: { default: '' }, own: { default: '' } }, content: 'none' }, {
  render: ({ block, editor }) => { const { space } = useContext(Here), s = useSnap(space), id = block.props.page
    const source = (to: string) => { const was = { page: id, own: block.props.own }, own = was.own || newId(), v = firstView(space, s.pages[to], 'table', []); space.setView(to, { ...v, own }); editor.updateBlock(block, { props: { page: to, own } } as any); toast(`Now showing ${titleOf(s.pages[to])}.`, { label: 'Undo', run: () => { if (editor.getBlock(block.id)) editor.updateBlock(block.id, { props: was } as any); space.dropView(to, v.id) } }) }
    return !s.pages[id] || inTrash(s, id) ? <p className="muted">{space.guest ? 'This database is not shared.' : 'This database was deleted.'}</p> : <div className="embed" contentEditable={false}><Database key={id + block.props.own} space={space} id={id} own={block.props.own || undefined} source={source} /></div> },
})

// ---------------------------------------------------------------- columns
export const ColumnList = createReactBlockSpec({ type: 'columnList', propSchema: {}, content: 'none', layoutOnly: true, children: { allow: ['column'], min: 2, dissolve: true } }, { renderFrame: ({ slotRef }) => <div className="columns" ref={slotRef} /> })
/** Between two columns: drag to share the width differently, double-click to make them all the same. */
function ColumnGrip({ editor, id }: { editor: any; id: string }) {
  const all = (): any[] => editor.getParentBlock(id)?.children ?? [], save = (w: number[]) => editor.transact(() => all().forEach((c, i) => editor.updateBlock(c.id, { props: { width: w[i] } })))
  return <div className="column-grip" contentEditable={false} role="separator" aria-orientation="vertical" aria-label="Column width" title="Drag to resize. Double-click to even out." onMouseDown={e => { e.preventDefault(); e.stopPropagation() }} onDoubleClick={() => save(all().map(() => 0))}
    onPointerDown={e => {
      if (e.button) return; e.preventDefault(); e.stopPropagation()
      const grip = e.currentTarget, list = [...grip.closest('.columns')!.querySelectorAll<HTMLElement>('.column')], n = list.indexOf(grip.closest<HTMLElement>('.column')!), px = list.map(c => c.getBoundingClientRect().width), sum = px.reduce((a, b) => a + b, 0), x = e.clientX, was = [...px]; if (n < 0 || n > list.length - 2) return
      let moved = false; grip.setPointerCapture(e.pointerId); grip.classList.add('on')
      const move = (m: PointerEvent) => { const by = Math.max(90 - was[n], Math.min(was[n + 1] - 90, m.clientX - x)); moved = true; px[n] = was[n] + by; px[n + 1] = was[n + 1] - by; list.forEach((c, i) => c.style.setProperty('--w', String(px[i] / sum * 100))) }
      const up = () => { grip.classList.remove('on'); grip.removeEventListener('pointermove', move); grip.removeEventListener('lostpointercapture', up); if (moved) save(px.map(w => Math.round(w / sum * 1000) / 10)) }
      grip.addEventListener('pointermove', move); grip.addEventListener('lostpointercapture', up)
    }} />
}
export const Column = createReactBlockSpec({ type: 'column', propSchema: { width: { default: 0 } }, content: 'none', layoutOnly: true, placeable: 'namedOnly', children: { allow: 'blocks', exclude: ['columnList'] } }, { renderFrame: ({ block, editor, slotRef }) => <div className="column" style={block.props.width ? { '--w': block.props.width } as React.CSSProperties : undefined}><div className="column-in" ref={slotRef} />{editor.isEditable && <ColumnGrip editor={editor} id={block.id} />}</div> })

// ---------------------------------------------------------------- equations
let katex: Promise<typeof import('katex')> | null = null
function Tex({ tex, block }: { tex: string; block?: boolean }) {
  const [html, setHtml] = useState('')
  useEffect(() => { let on = true; katex ??= Promise.all([import('katex'), import('katex/dist/katex.min.css')]).then(([k]) => k); void katex.then(k => on && setHtml(k.default.renderToString(tex, { displayMode: !!block, throwOnError: false }))); return () => { on = false } }, [tex, block])
  return <span dangerouslySetInnerHTML={{ __html: html }} /> // KaTeX escapes what it is given
}
function EquationEdit({ tex, set, block }: { tex: string; set: (t: string) => void; block?: boolean }) {
  const { space } = useContext(Here), [v, setV] = useState(tex)
  const shown = tex ? <Tex tex={tex} block={block} /> : <span className="muted">New equation</span>
  if (space.readOnly) return shown
  return <Menu className={block ? 'equation' : 'equation in'} title="Edit equation" width={340} label={shown}>{close => <><label className="field">Equation, in LaTeX<textarea autoFocus rows={3} spellCheck={false} className="formula" placeholder="e = mc^2" value={v} onChange={e => { setV(e.target.value); set(e.target.value) }} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); close() } }} /></label><button className="item" onClick={close}><Check size={16} />Done</button></>}</Menu>
}
export const Equation = createReactBlockSpec({ type: 'equation', propSchema: { tex: { default: '' } }, content: 'none' }, { render: ({ block, editor }) => <div contentEditable={false} className="equation-box"><EquationEdit block tex={block.props.tex} set={tex => editor.updateBlock(block, { props: { tex } } as any)} /></div> })
export const InlineEquation = createReactInlineContentSpec({ type: 'math', propSchema: { tex: { default: '' } }, content: 'none' } as const, { render: ({ inlineContent, updateInlineContent }) => <span contentEditable={false}><EquationEdit tex={inlineContent.props.tex} set={tex => updateInlineContent({ type: 'math', props: { tex } } as any)} /></span> })

// ---------------------------------------------------------------- embeds
/** Turn an ordinary link into the address its site offers for embedding. */
export function embedOf(raw: string): { url: string; tall?: boolean; name: string } | null {
  let u: URL; try { u = new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw) } catch { return null }
  if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.') && u.hostname !== 'localhost') return null
  const own = [location.host, config.server && new URL(config.server.url).host]; if (own.includes(u.host)) return null // never frame ourselves
  const h = u.hostname.replace(/^(www|m)\./, ''), p = u.pathname, id = p.split('/').filter(Boolean)
  const yt = h === 'youtu.be' ? id[0] : /^(youtube|youtube-nocookie|music\.youtube)\.com$/.test(h) ? u.searchParams.get('v') ?? (['shorts', 'embed', 'live'].includes(id[0]) ? id[1] : null) : null
  if (yt && /^[\w-]{6,20}$/.test(yt)) { const t = /^(\d+)s?$/.exec(u.searchParams.get('t') ?? '')?.[1]; return { url: `https://www.youtube-nocookie.com/embed/${yt}${t ? '?start=' + t : ''}`, name: 'YouTube' } }
  if (h === 'vimeo.com' && /^\d+$/.test(id[0] ?? '')) return { url: `https://player.vimeo.com/video/${id[0]}${/^\w+$/.test(id[1] ?? '') ? '?h=' + id[1] : ''}`, name: 'Vimeo' }
  if (h === 'open.spotify.com' && id[0] !== 'embed') return { url: `https://open.spotify.com/embed/${id.filter(x => !x.startsWith('intl-')).join('/')}`, name: 'Spotify' }
  if (h === 'figma.com') return { url: `https://www.figma.com/embed?embed_host=pagebind&url=${encodeURIComponent(u.href)}`, name: 'Figma', tall: true }
  if (h === 'loom.com' && id[0] === 'share') return { url: `https://www.loom.com/embed/${id[1]}`, name: 'Loom' }
  if (h === 'soundcloud.com') return { url: `https://w.soundcloud.com/player/?url=${encodeURIComponent(u.href)}`, name: 'SoundCloud' }
  if (h === 'codepen.io' && id[1] === 'pen') return { url: `https://codepen.io/${id[0]}/embed/${id[2]}?default-tab=result`, name: 'CodePen', tall: true }
  if (h === 'docs.google.com' && id[1] === 'd') return { url: `https://docs.google.com/${id[0]}/d/${id[2] === 'e' ? 'e/' + id[3] + '/pub?embedded=true' : id[2] + '/preview'}`, name: 'Google Docs', tall: true }
  if (/^(maps\.google\.|google\.)/.test(h) && p.startsWith('/maps') && !p.startsWith('/maps/embed')) { const q = u.searchParams.get('q') ?? (id[1] === 'place' || id[1] === 'search' ? decodeURIComponent((id[2] ?? '').replace(/\+/g, ' ')) : /@(-?[\d.]+,-?[\d.]+)/.exec(p)?.[1]); if (q) return { url: `https://maps.google.com/maps?q=${encodeURIComponent(q)}&output=embed`, name: 'Google Maps', tall: true } }
  return { url: u.href, name: h, tall: true }
}
const SIZES: Record<string, string> = { s: 'Small', m: 'Medium', l: 'Large' }
export const Embed = createReactBlockSpec({ type: 'embed', propSchema: { url: { default: '' }, size: { default: 'm' } }, content: 'none' }, {
  render: ({ block, editor }) => {
    const { space } = useContext(Here), e = block.props.url ? embedOf(block.props.url) : null, [err, setErr] = useState(''), set = (props: object) => editor.updateBlock(block, { props } as any)
    if (!e) return space.readOnly ? <p className="muted">Empty embed</p> : <form contentEditable={false} className="embed-form" onSubmit={ev => { ev.preventDefault(); const v = String(new FormData(ev.currentTarget).get('url')).trim(); if (embedOf(v)) set({ url: /^https?:\/\//i.test(v) ? v : 'https://' + v }); else setErr('That address cannot be shown here.') }}><SquareArrowOutUpRight size={18} /><input name="url" aria-label="Address to embed" placeholder="Paste a link from YouTube, Spotify, Maps, Figma or any site" autoComplete="off" onKeyDown={ev => ev.stopPropagation()} /><button className="btn">Embed</button>{err && <p className="error" role="alert">{err}</p>}</form>
    return <div contentEditable={false} className={`frame ${e.tall ? 'tall' : 'video'} size-${block.props.size}`}><iframe src={e.url} title={e.name} loading="lazy" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" allow="fullscreen; encrypted-media; picture-in-picture; clipboard-write" sandbox="allow-scripts allow-same-origin allow-popups allow-forms allow-presentation" />
      <div className="frame-bar"><a href={block.props.url} target="_blank" rel="noreferrer">{e.name}<SquareArrowOutUpRight size={14} /></a>{!space.readOnly && <><select aria-label="Size" value={block.props.size} onChange={ev => set({ size: ev.target.value })}>{Object.entries(SIZES).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select><button onClick={() => set({ url: '' })}>Change link</button></>}</div></div>
  },
})

// ---------------------------------------------------------------- synced blocks
export const Synced = createReactBlockSpec({ type: 'synced', propSchema: { page: { default: '' } }, content: 'none' }, {
  render: ({ block }) => {
    const h = useContext(Here), s = useSnap(h.space), id = block.props.page
    if (!s.pages[id]) return <p className="muted">{h.space.guest ? 'This part is not shared.' : 'This synced block was deleted.'}</p>
    if (h.inside.includes(id)) return <p className="muted">A synced block cannot show itself.</p>
    const n = Object.values(s.pages).filter(p => p.links?.includes(id) && !inTrash(s, p.id)).length
    return <div className="synced" contentEditable={false}><span className="synced-tag"><RefreshCw size={13} />{n > 1 ? `Synced across ${n} pages` : 'Synced. Copy this block to another page to show it there too.'}</span><h.Nested id={id} /></div>
  },
})

// ---------------------------------------------------------------- buttons
export const ButtonBlock = createReactBlockSpec({ type: 'button', propSchema: { label: { default: 'New button' }, actions: { default: '[]' } }, content: 'none' }, {
  render: ({ block, editor }) => {
    const { space, page } = useContext(Here), snap = useSnap(space); let actions: Action[] = []; try { actions = JSON.parse(block.props.actions) } catch { /* treat as empty */ }
    const me = snap.pages[page], db = me?.kind === 'row' ? snap.pages[me.parent ?? ''] : undefined, set = (props: object) => editor.updateBlock(block, { props } as any)
    return <div className="button-block" contentEditable={false}><button className="btn" disabled={space.readOnly || !actions.length} onClick={() => runActions(space, actions, { page, row: db ? page : undefined })}><MousePointerClick size={17} />{block.props.label}</button>
      {!space.readOnly && <Menu className="soft" title="Set up this button" width={330} label={<><Settings2 size={16} />{!actions.length && 'Choose what it does'}</>}>{() => <><label className="field">Label<TextField value={block.props.label} onSave={v => v.trim() && set({ label: v.trim() })} /></label><h4>When pressed</h4><ActionList space={space} db={db} actions={actions} save={a => set({ actions: JSON.stringify(a) })} /></>}</Menu>}</div>
  },
})
/** Ask the server what a page says about itself, and fill the bookmark in. Without a server it stays a plain card. */
export async function fillBookmark(editor: any, id: string, url: string) {
  if (!config.server) return
  try { const p = await call('POST', 'preview', { url }), b = editor.getBlock(id); if (b?.type === 'bookmark' && b.props.url === url) editor.updateBlock(id, { props: { title: p.title || b.props.title, about: p.about, icon: p.icon, image: p.image } }) } catch { /* the address alone will do */ }
}
export const siteOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return u } }
/** Put a card in the place of a line that holds only a link. */
export function toCard(editor: any, id: string, url: string) { if (!editor.getBlock(id)) return; const n = editor.replaceBlocks([id], [{ type: 'bookmark', props: { url, title: siteOf(url) } }]).insertedBlocks[0]; if (n) void fillBookmark(editor, n.id, url) }
/** A link to a web page, with what that page says about itself. */
export const Bookmark = createReactBlockSpec({ type: 'bookmark', propSchema: { url: { default: '' }, title: { default: '' }, about: { default: '' }, icon: { default: '' }, image: { default: '' } }, content: 'none' }, { render: ({ block, editor }) => {
  const p = block.props, { space } = useContext(Here), [err, setErr] = useState('')
  if (!p.url) return space.readOnly ? <p className="muted">Empty bookmark</p> : <form contentEditable={false} className="embed-form" onSubmit={ev => { ev.preventDefault(); let v = String(new FormData(ev.currentTarget).get('url')).trim(); if (!/^https?:\/\//i.test(v)) v = 'https://' + v; if (!URL.canParse(v) || !/[.:]|localhost/.test(new URL(v).host)) return setErr('That is not a web address.'); editor.updateBlock(block, { props: { url: v, title: siteOf(v) } } as any); void fillBookmark(editor, block.id, v) }}><Mark size={18} /><input name="url" aria-label="Address to bookmark" placeholder="Paste a link to any web page" autoComplete="off" onKeyDown={ev => ev.stopPropagation()} /><button className="btn">Add bookmark</button>{err && <p className="error" role="alert">{err}</p>}</form>
  const safe = /^https?:\/\//i.test(p.url), off = (e: React.SyntheticEvent<HTMLImageElement>) => { e.currentTarget.style.display = 'none' }, pic = (u: string, c: string) => /^https:\/\//.test(u) && <img className={c} src={u} alt="" loading="lazy" referrerPolicy="no-referrer" draggable={false} onError={off} />
  const face = <a className="bookmark" contentEditable={false} draggable={false} href={safe ? p.url : undefined} target="_blank" rel="noreferrer" onClick={e => { e.preventDefault(); e.stopPropagation(); if (safe) window.open(p.url, '_blank', 'noreferrer') }}><span><b>{p.title || p.url}</b>{p.about && <span className="about">{p.about}</span>}<small>{pic(p.icon, 'fav')}{p.url}</small></span>{pic(p.image, 'pic')}</a>
  if (!editor.isEditable) return face
  const put = (props: object) => editor.updateBlock(block, { props } as any)
  return <div className="bookmark-box" contentEditable={false}>{face}<Menu className="ghost-btn" title="Bookmark options" width={320} label={<Settings2 size={15} />}>{close => <><label className="field">Title<TextField value={p.title} onSave={v => put({ title: v.trim() })} /></label><label className="field">Note<TextField value={p.about} placeholder="What this is" onSave={v => put({ about: v.trim() })} /></label><label className="field">Address<TextField value={p.url} onSave={v => /^https?:\/\//i.test(v.trim()) && URL.canParse(v.trim()) && put({ url: v.trim() })} /></label>
    {config.server && <button className="item" onClick={() => { close(); void fillBookmark(editor, block.id, p.url) }}><RefreshCw size={16} />Get the title and picture again</button>}{p.image && <button className="item" onClick={() => { put({ image: '' }); close() }}><X size={16} />Remove the picture</button>}
    <button className="item" onClick={() => { close(); editor.replaceBlocks([block.id], [{ type: 'paragraph', content: [{ type: 'link', href: p.url, content: p.title || p.url }] }] as any) }}><Link2 size={16} />Turn into a plain link</button></>}</Menu></div>
} })
