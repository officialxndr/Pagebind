// Bringing pages in from other apps, and taking them out as ordinary files.
import { addFile, COLORS, fileBlob, inTrash, type Option, type Page, type Prop, type PropType, type Space } from './space'
import { newId } from './config'
import { isDay, iso, kindOf, plain, propsOf, readDay, readEmail, readNumber, spanOf, staged, valueOf } from './values'
import { TINT, isNotion, openPage, tablesOf, toMarkdown, unsafe, type Linked, type Read } from './notion'
import { titleOf } from './ui'

// ---------------------------------------------------------------- tables as text
export function readCsv(src: string): string[][] {
  src = src.replace(/^\uFEFF/, ''); const line = src.slice(0, src.search(/\r?\n|$/)), sep = [',', ';', '\t'].map(c => [c, line.split(c).length] as const).sort((a, b) => b[1] - a[1])[0][0]
  const rows: string[][] = []; let row: string[] = [], cell = '', quoted = false
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quoted) { if (c === '"') { if (src[i + 1] === '"') { cell += '"'; i++ } else quoted = false } else cell += c }
    else if (c === '"' && !cell) quoted = true
    else if (c === sep) { row.push(cell); cell = '' }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = '' }
    else cell += c
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return rows.filter(r => r.some(x => x.trim()))
}
const quote = (s: string) => { if (/^[=+@\-][^\d\s]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s } // a leading = would run as a formula in a spreadsheet
export function writeCsv(space: Space, db: Page, rows?: Page[]) {
  const s = space.snap, props = propsOf(db).filter(p => p.type !== 'button'); rows ??= Object.values(s.pages).filter(r => r.parent === db.id && r.kind === 'row' && !r.trashed).sort((a, b) => a.order - b.order)
  const cell = (r: Page, p: Prop) => { const v = valueOf(s, r, p); return p.type === 'created' || p.type === 'edited' ? new Date(p.type === 'created' ? r.created : r.updated).toISOString() : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : p.type === 'checkbox' ? 'No' : plain(s, p, v) }
  return '\uFEFF' + [['Name', ...props.map(p => p.name)], ...rows.map(r => [r.title, ...props.map(p => cell(r, p))])].map(r => r.map(quote).join(',')).join('\r\n')
}
const YES = /^(yes|true|checked|x|✓|☑|1)$/i, YESNO = /^(yes|no|true|false|checked|unchecked)$/i, day = (t: string): string | undefined => {
  // The end of a stretch of time may leave out its year, or its whole day.
  if (t.includes('→')) { const [a, b] = t.split('→').map(x => x.trim()), y = /\d{4}/.exec(a)?.[0] ?? '', s = day(a), e = day(/\d{4}/.test(b) ? b : /^[a-z]+ \d+/i.test(b) ? b.replace(/^[a-z]+ \d+/i, x => `${x}, ${y}`) : `${a.replace(/\s+\d{1,2}:\d\d.*$/, '')} ${b}`); return s && spanOf(s, e) }
  t = t.trim(); if (isDay(t as unknown)) return t
  const m = /^(.+?\d{4}|\d{4}-\d\d-\d\d)[ ,T]+(\d{1,2}):(\d\d)\s*([AP]M)?/i.exec(t), d = readDay(m ? m[1] : t); return d && m && readNumber(m[2])! < 24 ? `${d}T${String(m[4] ? +m[2] % 12 + (/p/i.test(m[4]) ? 12 : 0) : +m[2]).padStart(2, '0')}:${m[3]}` : d }
/** With nothing in a column, its name is all there is to go by. */
const NAMED: [RegExp, PropType][] = [[/\b(date|due|deadline|when|birthday)\b/i, 'date'], [/^(.*\s)?(status|state|stage)$/i, 'status'], [/^tags?$/i, 'multi'], [/e-?mail/i, 'email'], [/^(phone|mobile|telephone)/i, 'phone'], [/\b(url|link|website)$/i, 'url'], [/\b(price|cost|amount|budget|quantity|qty)$/i, 'number'], [/^(done|complete|completed|finished)\??$/i, 'checkbox'], [/^created( time)?$/i, 'created'], [/^last edited( time)?$/i, 'edited']]
function guess(name: string, all: string[]): PropType {
  const l = all.map(x => x.trim()).filter(Boolean), every = (f: (x: string) => unknown) => l.every(f), parts = l.flatMap(x => x.split(/,\s*/)), kinds = new Set(l).size; if (!l.length) return NAMED.find(([r]) => r.test(name))?.[1] ?? 'text'
  if (every(x => YESNO.test(x))) return 'checkbox'; if (every(x => readNumber(x) !== undefined)) return 'number'; if (every(day)) return 'date'; if (every(x => /^https?:\/\/\S+$/.test(x))) return 'url'; if (every(readEmail)) return 'email'
  if (/^(.*\s)?(status|state|stage)$/i.test(name) && kinds <= 20) return 'status'
  if (l.some(x => /,\s*/.test(x)) && new Set(parts).size <= Math.min(30, parts.length / 1.5) && parts.every(x => x.length <= 30)) return 'multi'
  return kinds <= Math.min(20, Math.max(2, l.length / 2)) && l.length > 2 && every(x => x.length <= 40) ? 'select' : 'text'
}
type Hints = Map<string, { kind: string; colors: Map<string, string> }>
const MADE = ['created', 'edited', 'createdBy', 'editedBy']
/** Options written with commas between them, where an option’s own name may have a comma too. */
function pieces(v: string, known: string[] = []) { const out: string[] = []; for (let t = v.trim(); t;) { const k = known.find(k => t === k || t.startsWith(k + ',')) ?? t.split(',')[0]; out.push(k.trim()); t = t.slice(k.length).replace(/^,\s*/, '') } return out }
const KINDS: Record<string, PropType> = { status: 'status', select: 'select', multi_select: 'multi', date: 'date', number: 'number', checkbox: 'checkbox', url: 'url', email: 'email', phone_number: 'phone', text: 'text', person: 'text', auto_increment_id: 'id', created_time: 'created', last_edited_time: 'edited', created_by: 'createdBy', last_edited_by: 'editedBy' }
const HUES: Record<string, string> = { default: 'gray', yellow: 'amber' }
/** Make a database from the rows of a table. The first line holds the column names, and the first column becomes the title. */
export function addTable(space: Space, parent: string | null, title: string, table: string[][], from: { /** What Notion’s web pages say about each property. */ hints?: Hints; /** The first column is the name, whatever it is called. */ first?: boolean; made?: (id: string, cells: string[]) => void } = {}) {
  if (!table.length) throw new Error('That file has no rows in it.')
  const [head, ...body] = table.map(r => [...r])
  const key = from.first ? 0 : Math.max(0, head.findIndex(h => /^(name|title|task|item)$/i.test(h.trim()))), cols = head.map((h, i) => i).filter(i => i !== key), schema: Record<string, Prop> = {}, props: Prop[] = [], names = new Set<string>()
  for (const i of cols) {
    const vals = body.map(r => r[i] ?? ''), hint = from.hints?.get(head[i].trim()), type = (hint && KINDS[hint.kind]) ?? guess(head[i].trim(), vals), id = newId(), known = hint && [...hint.colors.keys()].sort((a, b) => b.length - a.length), kinds = [...new Set([...(hint?.colors.keys() ?? []), ...vals.flatMap(v => type === 'multi' ? pieces(v, known) : v).map(v => v.trim()).filter(Boolean)])]
    let name = head[i].trim() || 'Column ' + (i + 1); while (names.has(name)) name += ' 2'; names.add(name)
    let options: Option[] | undefined = ['select', 'multi', 'status'].includes(type) ? kinds.map((n, j) => ({ id: newId(), name: n, color: hint ? HUES[hint.colors.get(n) ?? 'default'] ?? hint.colors.get(n) ?? 'gray' : COLORS[j % 8] })) : undefined; if (type === 'status') options = staged(options!)
    props.push(schema[id] = { id, name, type, order: props.length + 1, ...(options && { options }), ...(type === 'number' && vals.some(v => /\$/.test(v)) ? { format: 'USD' } : type === 'number' && vals.some(v => /%/.test(v)) ? { format: 'percent' } : {}), ...(type === 'id' && { prefix: vals.map(v => /^(.+)-\d+$/.exec(v.trim())?.[1]).find(Boolean) }), ...(type === 'date' && vals.some(v => day(v)?.includes('T')) && { time: true }), ...(type === 'date' && vals.some(v => day(v)?.includes('/')) && { range: true }) })
  }
  const read = (p: Prop, v: string): any => { v = v.trim(); if (!v) return undefined; const o = (n: string) => p.options!.find(x => x.name === n.trim())?.id; return p.type === 'id' ? readNumber(/\d+$/.exec(v)?.[0] ?? '') : p.type === 'number' ? readNumber(v) : p.type === 'date' ? day(v) : p.type === 'checkbox' ? YES.test(v) || undefined : p.type === 'select' || p.type === 'status' ? o(v) : p.type === 'multi' ? pieces(v, from.hints?.get(p.name) && [...from.hints.get(p.name)!.colors.keys()].sort((a, b) => b.length - a.length)).map(o).filter(Boolean) : MADE.includes(p.type) ? undefined : v }
  const t = newId(), group = props.find(p => p.type === 'status' || p.type === 'select'), b = newId(); let db = ''
  space.quiet++
  try {
    space.edit(() => {
      db = space.add({ parent, kind: 'db', title, schema, views: { [t]: { id: t, name: 'Table', type: 'table', order: 1 }, ...(group && { [b]: { id: b, name: 'Board', type: 'board', order: 2, group: group.id } }) } })
      body.forEach((r, n) => { const id = space.add({ parent: db, kind: 'row', order: n + 1, title: (r[key] ?? '').trim(), props: Object.fromEntries(cols.map((i, j) => [props[j].id, read(props[j], r[i] ?? '')]).filter(([, v]) => v !== undefined)) }), born = +new Date(day(r[cols[props.findIndex(p => p.type === 'created')]] ?? '') ?? NaN); if (born) space.set(id, { created: born }); from.made?.(id, r) })
    })
  } finally { space.quiet-- }
  return db
}

// ---------------------------------------------------------------- bringing in
const bare = (name: string) => name.replace(/\.(md|markdown|txt|csv|html?|docx)$/i, '').replace(/[ _-]?[0-9a-f]{32}(_all)?$/i, '').replace(/_all$/, '').trim() || 'Untitled'
const base = (p: string) => p.slice(p.lastIndexOf('/') + 1), dir = (p: string) => p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : ''
const type = (p: string) => ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', pdf: 'application/pdf', mp4: 'video/mp4', mp3: 'audio/mpeg' })[p.split('.').pop()!.toLowerCase()] ?? 'application/octet-stream'
/** A Markdown link: whether it is a picture, its words, and where it goes. Addresses may have brackets in them. */
const LINK = /(!?)\[((?:[^[\]]|\[[^\]]*\])*)\]\(((?:[^()\s]|\([^()\s]*\))+(?=[) ])|[^\s]+?\.\w{2,5}(?=\)))(?: "[^"]*")?\)/g
/** Marks a link to a page while text is being brought in. The editor turns it into a mention. */
export const OWN = 'https://hl.invalid/page/'
const TINTED = new RegExp(TINT.source, 'g')
export interface Done { pages: number; rows: number; missed: string[]; first?: string; /** Linked databases whose filters Notion exported without what they look for. */ unset?: number; /** From Notion’s Markdown export, which has no icons, covers or columns. */ plain?: boolean }

/** Files from another app: Markdown, text, Word, web pages, tables, or a zip of them such as a Notion or Obsidian export. */
export async function bringIn(space: Space, files: File[], parent: string | null = null, tell?: (n: number, of: number) => void): Promise<Done> {
  let n = 0
  if (space.readOnly) throw new Error('You can only view this space.')
  const { unzipSync } = await import('fflate'), got = new Map<string, Uint8Array>(), done: Done = { pages: 0, rows: 0, missed: [] }; let size = 0
  const open = (data: Uint8Array, depth: number) => {
    let inside: Record<string, Uint8Array>
    try { inside = unzipSync(data, { filter: f => { size += f.originalSize; if (size > 1.5e9) throw new Error('big'); return !f.name.endsWith('/') && !/(^|\/)(__MACOSX|\.)/.test(f.name) } }) } catch (e: any) { throw new Error(e.message === 'big' ? 'That zip file is too large to bring in at once.' : 'That zip file could not be read.') }
    for (const [k, v] of Object.entries(inside)) if (/\.zip$/i.test(k) && depth < 2) open(v, depth + 1); else got.set(k, v)
  }
  for (const f of files) { const data = new Uint8Array(await f.arrayBuffer()); if (/\.zip$/i.test(f.name)) open(data, 0); else got.set(f.name, data) }
  // Everything in one outer folder: that folder is only packaging.
  for (;;) { const tops = new Set([...got.keys()].map(k => k.split('/')[0])); if (tops.size !== 1 || ![...got.keys()].every(k => k.includes('/'))) break; for (const [k, v] of [...got]) { got.delete(k); got.set(k.slice(k.indexOf('/') + 1), v) } }
  const pages = new Map<string, Read>(), read = new Map<string, string>(), pictures = async (p: string, html: string) => { // to Markdown, keeping pictures from loading on the way
    const { fromHtml } = await import('./Editor'), d = new DOMParser().parseFromString(html, 'text/html'), refs: string[] = []; if (isNotion(d)) { pages.set(p, openPage(d)); read.set(p, ''); return }
    const title = (d.querySelector('title, h1')?.textContent ?? '').replace(/\s+/g, ' ').trim(), h = d.querySelector('h1')
    if (title && h?.textContent?.replace(/\s+/g, ' ').trim() === title) h.remove(); d.querySelectorAll('script, style, title, table.properties, .page-header-icon').forEach(x => x.remove())
    d.querySelectorAll('img').forEach(i => { refs.push(i.getAttribute('src') ?? ''); i.setAttribute('src', `https://hl.invalid/r${refs.length - 1}x`) }); d.querySelectorAll('a[href]').forEach(a => { const u = a.getAttribute('href')!; if (!/^(https?:|mailto:|#)/i.test(u)) { refs.push(u); a.setAttribute('href', `https://hl.invalid/r${refs.length - 1}x`) } })
    read.set(p, `# ${title || bare(base(p))}\n${fromHtml(d.body.innerHTML).replace(/https:\/\/hl\.invalid\/r(\d+)x/g, (_, n) => refs[Number(n)].replace(/[\s()]/g, c => '%' + c.charCodeAt(0).toString(16).padStart(2, '0')))}`)
  }
  for (const [p, data] of [...got]) try {
    if (/\.html?$/i.test(p)) await pictures(p, new TextDecoder().decode(data))
    else if (/\.docx$/i.test(p)) { const m = (await import('mammoth')).default; let n = 0; const { value } = await m.convertToHtml({ arrayBuffer: data.slice().buffer }, { convertImage: m.images.imgElement(async (i: any) => { const f = `picture ${++n} of ${bare(base(p))}.${i.contentType.split('/')[1].replace('jpeg', 'jpg')}`; got.set((dir(p) ? dir(p) + '/' : '') + f, new Uint8Array(await i.readAsArrayBuffer())); return { src: encodeURIComponent(f) } }) }); await pictures(p, value) }
  } catch { done.missed.push(base(p)); got.delete(p) }
  if (pages.size) {
    const ids = new Map([...got.keys()].filter(p => /\.csv$/i.test(p)).map(p => [/([0-9a-f]{32})(_all)?\.csv$/i.exec(p)?.[1].toLowerCase(), p]))
    for (const [p, r] of pages) for (const t of tablesOf(r.doc)) {
      const id = t.id || /([0-9a-f]{32})\.html?$/i.exec(p)?.[1].toLowerCase() || ''; if (!id || ids.has(id) || t.rows.length < 1) continue
      let at = t.folder; try { at = decodeURIComponent(at) } catch { /* keep as it is */ }
      const f = r.body ? `${at ? (dir(p) ? dir(p) + '/' : '') + at.replace(/ ?[0-9a-f]{32}$/i, '') : p.replace(/( [0-9a-f]{32})?\.html?$/i, '') + '/' + (t.title.replace(/[\\/:*?"<>|]/g, ' ') || 'Table')} ${id}.csv` : p.replace(/\.html?$/i, '.csv')
      got.set(f, new TextEncoder().encode(t.rows.map(r => r.map(quote).join(',')).join('\n'))); ids.set(id, f)
    }
    const { fromHtml } = await import('./Editor')
    for (const [p, r] of pages) try {
      const rel = (f: string) => '../'.repeat(p.split('/').length - 1) + encodeURI(f).replace(/[()]/g, c => c === '(' ? '%28' : '%29')
      const refs: string[] = [], hide = (el: Element, k: string) => { const u = el.getAttribute(k); if (u && !/^(mailto:|tel:|#|data:)/i.test(u) && (k === 'src' || !/^https?:/i.test(u))) { refs.push(u); el.setAttribute(k, `https://hl.invalid/r${refs.length - 1}x`) } }
      if (!r.body) { read.set(p, `# ${r.title}\n`); continue }
      r.body.querySelectorAll('img.icon,img.bookmark-image').forEach(i => { i.setAttribute('data-src', i.getAttribute('src') ?? ''); i.removeAttribute('src') }); r.body.querySelectorAll('div.collection-content > a[href]').forEach(a => { const i = /([0-9a-f]{32})\.html?$/i.exec(a.getAttribute('href')!)?.[1].toLowerCase(), f = i && ids.get(i); if (i) a.setAttribute('data-linked', ''); if (f) a.setAttribute('href', rel(f)) }) // they point to the database as a page, which is often not in the export
      r.body.querySelectorAll('img[src]').forEach(i => hide(i, 'src')); r.body.querySelectorAll('a[href]').forEach(a => hide(a, 'href'))
      const md = toMarkdown(r.body, fromHtml, (id, title) => { const f = ids.get(id) ?? [...ids.values()].find(f => f.startsWith(p.replace(/( [0-9a-f]{32})?\.html?$/i, '') + '/') && bare(base(f)) === title); return f && rel(f) }, r.linked)
      read.set(p, `# ${r.title || 'Untitled'}\n${md.replace(/https:\/\/hl\.invalid\/r(\d+)x/g, (_, n) => refs[Number(n)].replace(/[\s()]/g, c => '%' + c.charCodeAt(0).toString(16).padStart(2, '0')))}`)
    } catch (e) { console.warn(p, e); read.set(p, `# ${r.title || 'Untitled'}\n${unsafe(r.body?.textContent ?? '').replace(TINTED, '')}`); done.missed.push(`the layout of “${r.title}”`) } // its words are still better than nothing
  }
  const text = (p: string) => read.get(p) ?? new TextDecoder().decode(got.get(p)), paths = [...got.keys()], isText = (p: string) => read.has(p) || /\.(md|markdown|txt)$/i.test(p), isTable = (p: string) => /\.csv$/i.test(p) && !(paths.includes(p.replace(/\.csv$/i, '_all.csv')))
  const made = new Map<string, string>(), folders = new Map<string, string>(), bodies: [id: string, path: string, md: string][] = [], used = new Set<string>()
  const order = paths.filter(p => isText(p) || isTable(p)).sort((a, b) => a.split('/').length - b.split('/').length || +isTable(b) - +isTable(a) || a.localeCompare(b, undefined, { numeric: true }))
  const tables = new Map(order.filter(isTable).map(p => [/([0-9a-f]{32})(_all)?\.csv$/i.exec(p)?.[1].toLowerCase(), p]))
  if (!order.length) throw new Error('There is nothing here that can be brought in. Pagebind reads Markdown, text, Word, HTML, CSV and zip files.')
  const home = (d: string): string | null => {
    if (!d) return parent
    const own = owner(d), known = (own && made.get(own)) ?? folders.get(d) ?? folders.get((dir(d) ? dir(d) + '/' : '') + bare(base(d))); if (known) return known
    const id = space.add({ parent: home(dir(d)), title: bare(base(d)) }); folders.set(d, id); done.pages++; done.first ??= id; return id
  }
  const byName = new Map(paths.map(p => [base(p).toLowerCase(), p]))
  const find = (from: string, ref: string) => { try { ref = decodeURIComponent(ref) } catch { /* keep as it is */ } const out: string[] = dir(from) ? dir(from).split('/') : []; for (const x of ref.split('/')) if (x === '..') out.pop(); else if (x !== '.') out.push(x); const full = out.join('/'); return got.has(full) ? full : made.has(full) ? full : byName.get(base(ref).toLowerCase()) }
  // Notion puts what is inside a page in a folder with the page's name. Where names clash, it adds the ends of the page's id, or leaves it to the links.
  const idOf = (p: string) => / ?([0-9a-f]{32})(_all)?\.\w+$/i.exec(p)?.[1].toLowerCase(), hrefs = (t: string) => [...t.matchAll(LINK)].map(m => m[3])
  const owners = new Map<string, string[]>(); for (const p of order) if (idOf(p)) { const k = (dir(p) ? dir(p) + '/' : '') + bare(base(p)); owners.set(k, [...(owners.get(k) ?? []), p]) }
  const owner = (d: string) => { const m = /^(.*) ([0-9a-f]{4})-([0-9a-f]{4})$/i.exec(d), l = owners.get(d) ?? (m && (owners.get(m[1]) ?? []).filter(p => idOf(p)!.startsWith(m[2]) && idOf(p)!.endsWith(m[3]))) ?? []; return l.length < 2 ? l[0] : l.find(p => isText(p) && hrefs(text(p)).some(h => find(p, h)?.startsWith(d + '/'))) ?? l.find(isTable) ?? l[0] }
  // The pages of a database's items say what kind each property is.
  const hints = new Map<string, Hints>(); for (const [p, r] of pages) if (r.typed.length) { const o = owner(dir(p)), t = o && (isTable(o) ? o : tables.get(idOf(o)!)); if (!t) continue; const h: Hints = hints.get(t) ?? new Map(); hints.set(t, h); for (const f of r.typed) { const x = h.get(f.name) ?? { kind: f.kind, colors: new Map() }; h.set(f.name, x); for (const [n, c] of f.picks) x.colors.set(n, c) } }
  const cells = new Map<string, { head: string[]; rows: Map<string, string[]> }>(), same = (s: string) => s.replace(/\s+/g, ' ').trim() || 'Untitled'
  const claim = (p: string, id: string) => { const f = p.replace(/(_all)?\.\w+$/, ''); folders.set(f, id); folders.set((dir(p) ? dir(p) + '/' : '') + bare(base(p)), id); made.set(p, id); if (/_all\.csv$/i.test(p)) made.set(p.replace(/_all\.csv$/i, '.csv'), id); done.first ??= id }
  const dressed: [string, string][] = [], dress = (p: string, id: string) => { const r = pages.get(p); if (!r) return; if (r.icon || r.font) space.set(id, { ...(r.icon && { icon: r.icon }), ...(r.font && { font: r.font }) }); if (r.cover || r.mark) dressed.push([id, p]) }
  space.quiet++
  try {
    for (const p of order) {
      const up = home(dir(p))
      if (isTable(p)) { const t = readCsv(text(p)); if (t.length) { const rows = new Map<string, string[]>(), kept = t[0].map((h, i) => h === 'Notion Automations Events Data' && t.slice(1).every(r => !r[i]?.trim()) ? -1 : i).filter(i => i >= 0), tidy = t.map(r => kept.map(i => r[i] ?? '')), id = addTable(space, up, bare(base(p)), tidy, { hints: hints.get(p), first: /_all\.csv$/i.test(p) || !!idOf(p), made: (id, c) => rows.set(id, c) }); cells.set(id, { head: tidy[0].map(h => h.trim()), rows }); claim(p, id); done.pages++; done.rows += t.length - 1 } continue }
      const twin = read.has(p) && folders.get(p.replace(/\.\w+$/, '')); if (twin && space.snap.pages[twin]?.kind === 'db') { made.set(p, twin); dress(p, twin); continue } // the same table again, as a web page
      let md = text(p).replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/^---\n[\s\S]*?\n---\n/, ''), title = bare(base(p)); const h = /^\s*# (.+)\n?/.exec(md); if (h) { title = h[1].trim(); md = md.slice(h[0].length) }
      // A database comes as a table and as a page that only points to it. Any words on that page are kept, with the database in it.
      const table = idOf(p) && tables.get(idOf(p)!), its = table ? made.get(table) : undefined
      if (its) { const rest = md.replace(LINK, (all, _b, _t, u) => made.get(find(p, u) ?? '') === its ? '' : all).trim(); if (!rest) { made.set(p, its); dress(p, its); continue } const id = space.add({ parent: up, kind: up && space.snap.pages[up]?.kind === 'db' ? 'row' : 'page', title }); space.set(its, { parent: id, order: 1 }); made.set(p, id); dress(p, id); done.pages++; bodies.push([id, p, md]); continue }
      if (up && space.snap.pages[up]?.kind === 'db') {
        const t = cells.get(up), facts = pages.get(p)?.facts, said = facts?.join('\n') ?? md; md = md.replace(/^\n+/, '')
        // The item's properties come first, and came with the table already. They also tell apart items with the same name.
        const like = Object.values(space.snap.pages).filter(r => r.parent === up && r.kind === 'row' && same(r.title) === same(title) && !used.has(r.id)), fits = (r: Page) => { const c = t?.rows.get(r.id); return c ? t!.head.filter((h, i) => c[i]?.trim() && (said + '\n').includes(`${h}: ${c[i].trim()}\n`)).length - t!.head.filter((h, i) => !c[i]?.trim() && md.startsWith(h + ': ')).length : 0 }
        const best = like.sort((a, b) => fits(b) - fits(a) || a.order - b.order)[0]?.id, mine = best ? t?.rows.get(best) : undefined
        if (facts) { /* they were apart from the text already */ } else if (t) for (let left = [...t.head.keys()]; ;) { const i = left.find(i => t.head[i] && md.startsWith(t.head[i] + ':')); if (i === undefined) break; left = left.filter(x => x !== i); const all = `${t.head[i]}: ${mine?.[i]?.trim() ?? ''}`; md = mine?.[i]?.trim() && (md + '\n').startsWith(all + '\n') ? md.slice(all.length + 1) : md.replace(/^[^\n]*\n?/, '') }
        else md = md.replace(/^(?:[^\n:]{1,60}: [^\n]*(?:\n|$))+/, '')
        const row = best ?? (done.rows++, space.add({ parent: up, kind: 'row', title })); used.add(row); claim(p, row); dress(p, row); for (const f of pages.get(p)?.typed ?? []) if (f.at) { const pr = Object.values(space.snap.pages[up]!.schema).find(x => x.name === f.name); if (pr?.type === 'date') { if (!space.snap.pages[row]?.props[pr.id]?.includes?.('/')) space.setProp(row, pr.id, f.at) } else if (pr?.type === 'created') { const n = +new Date(f.at); if (n) space.set(row, { created: n }) } } bodies.push([row, p, md])
      } else { const id = space.add({ parent: up, title }); done.pages++; claim(p, id); dress(p, id); bodies.push([id, p, md]) }
    }
  } finally { space.quiet-- }
  const { fill } = await import('./Editor'), sent = new Map<string, string>()
  const attach = async (p: string) => { if (!sent.has(p)) try { sent.set(p, await addFile(space.id, new File([got.get(p)! as BlobPart], base(p), { type: type(p) }))) } catch { sent.set(p, ''); done.missed.push(base(p)) } return sent.get(p)! }
  const marks = new Map<string, string>(), { smallPicture } = await import('./picture')
  for (const [id, path] of dressed) { const m = pages.get(path)!.mark, f = m && !/^(https?|data):/i.test(m) ? find(path, m) : ''; if (f && got.has(f)) { if (!marks.has(f)) marks.set(f, await smallPicture(new Blob([got.get(f)! as BlobPart], { type: type(f) }), 108, true).catch(() => '')); if (marks.get(f)) space.set(id, { icon: marks.get(f)! }) } }
  for (const [id, path] of dressed) { const c = pages.get(path)!.cover, f = /^https:\/\//.test(c) ? '' : find(path, c), u = f ? await attach(f) : /^https:\/\//.test(c) ? c : ''; if (u) space.set(id, { cover: /^https:\/\/images\.unsplash\.com\//.test(u) && !/[?&]w=/.test(u) ? `${u}${u.includes('?') ? '&' : '?'}w=1800` : u, coverY: pages.get(path)!.coverY }) }
  if (!pages.size && order.some(p => idOf(p) && /\.md$/i.test(p))) done.plain = true
  const rules = (db: string, l: Linked) => { const s = space.snap.pages[db], head = cells.get(db)?.head[0], prop = (n: string) => n === head ? 'title' : Object.values(s.schema).find(p => p.name === n)?.id; if (l.filters.length) done.unset = (done.unset ?? 0) + 1
    return { filters: l.filters.flatMap(n => { const p = prop(n); return p ? [{ prop: p, op: p === 'title' || kindOf(space.snap, s.schema[p]) === 'text' ? 'has' as const : 'is' as const, ask: true }] : [] }), sorts: l.sorts.flatMap(x => { const p = prop(x.name); return p ? [{ prop: p, ...(x.desc && { desc: true }) }] : [] }) } }
  for (const [p, r] of pages) { const id = made.get(p), db = id && space.snap.pages[id]; if (r.whole && db && db.kind === 'db') { const l = rules(id, r.whole); for (const v of Object.values(db.views)) if (!v.own) space.setView(id, { ...v, ...l }) } }
  /** A linked database has views of its own, that only show where it is. */
  const viewFor = (db: string, at: string, l?: Linked) => {
    if (!l) return ''
    const s = space.snap.pages[db], id = newId(), first = Object.values(s.views).find(v => v.type === 'table')
    space.setView(db, { ...first, id, name: 'Table', type: 'table', order: 1, own: id, ...rules(db, l) })
    return ' ' + id
  }
  for (const [id, path, src] of bodies) {
    let md = src.replace(/!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g, (_, f) => `![](${encodeURI(f)})`).replace(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]/g, (_, f, n) => `[${n ?? f}](${encodeURI(f)}.md)`) // Obsidian links
    const links = [...md.matchAll(LINK)].filter(m => !/^(https?:|mailto:|tel:|#|data:)/i.test(m[3]))
    for (const m of links) {
      const p = find(path, m[3]), page = p && made.get(p)
      if (!p) { if (/\.(md|csv|html?)$/i.test(m[3]) && !m[1]) md = md.replace(m[0], () => m[2]); continue } // a page the other app left out: its name stays
      if (page) { const alone = new RegExp(`^([ \\t]*)${m[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[ \\t]*$`, 'm'), db = space.snap.pages[page]?.kind === 'db' && !m[0].endsWith('"hlp")'); md = alone.test(md) ? md.replace(alone, (_, pad) => `${pad}{{${db ? 'database' : 'pageLink'} ${page}${db ? viewFor(page, id, pages.get(path)?.linked[Number(/"hlv(\d+)"\)$/.exec(m[0])?.[1])]) : ''}}}`) : md.replace(m[0], () => `[${m[2] || titleOf(space.snap.pages[page])}](${OWN}${page})`) }
      else { const u = await attach(p); if (u) md = md.replace(m[0], () => `${m[1]}[${m[2] || base(p)}](${u})`) }
    }
    for (const m of [...md.matchAll(/(<(?:img|video|audio)\b[^>]*?\ssrc=")([^"]+)"/g)]) { const p = /^(https?:|data:)/i.test(m[2]) ? '' : find(path, m[2]), u = p && got.has(p) ? await attach(p) : ''; if (u) md = md.replace(m[0], () => `${m[1]}${u}"`) } // pictures with words under them
    if (md.trim()) await fill(space, id, md); tell?.(++n, bodies.length)
  }
  return done
}

// ---------------------------------------------------------------- taking out
export const fileName = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/\.+$/, '').slice(0, 80) || 'Untitled'
export function save(name: string, data: BlobPart, type: string) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60_000) }

/** A page with everything inside it, or a whole space, as Markdown. One page on its own is a single file, more becomes a zip. */
export async function takeOut(space: Space, id: string | null) {
  const { markdown } = await import('./Editor'), s = space.snap.pages, out: Record<string, Uint8Array> = {}, enc = new TextEncoder(), names = new Map<string, string>(), missed: string[] = []
  const inside = (id: string | null) => Object.values(s).filter(p => p.parent === id && !p.trashed && ['page', 'db', 'row'].includes(p.kind) && !inTrash(space.snap, p.id)).sort((a, b) => a.order - b.order)
  const plan = (p: Page, folder: string) => { let n = fileName(titleOf(p)), i = 2; while ([...names.values()].includes(folder + n)) n = `${fileName(titleOf(p))} ${i++}`; names.set(p.id, folder + n); inside(p.id).forEach(k => plan(k, folder + n + '/')) }
  if (id) plan(s[id], ''); else inside(null).forEach(p => plan(p, '')); if (!names.size) throw new Error('There is nothing here to export yet.')
  const files = new Map<string, string>()
  for (const [pid, path] of names) {
    const p = s[pid], up = '../'.repeat(path.split('/').length - 1), isDb = p.kind === 'db' || Object.keys(p.views).length > 0
    if (isDb) { out[path + '.csv'] = enc.encode(writeCsv(space, p)); continue }
    const ref = async (u: string, name?: string) => { if (!u.startsWith('hl-file:')) return u; if (!files.has(u)) try { const b = await fileBlob(u); let n = fileName(name || `file ${files.size + 1}`); if (!/\.\w+$/.test(n)) n += '.' + (b.type.split('/')[1] ?? 'bin').replace('jpeg', 'jpg').replace(/\+.*/, ''); while (out['files/' + n]) n = '1 ' + n; out['files/' + n] = new Uint8Array(await b.arrayBuffer()); files.set(u, 'files/' + n) } catch { missed.push(name ?? 'a file'); return u } return up + encodeURI(files.get(u)!) }
    const link = (x: string) => names.has(x) ? up + encodeURI(names.get(x)! + (Object.keys(s[x].views).length ? '.csv' : '.md')) : ''
    const db = p.kind === 'row' && p.parent ? s[p.parent] : undefined, facts = db ? propsOf(db).filter(x => x.type !== 'button').map(x => [x.name, plain(space.snap, x, valueOf(space.snap, p, x))]).filter(([, v]) => v).map(([n, v]) => `${n}: ${v}`).join('\n') : ''
    const body = await markdown(space, pid, { ref, link }); if (p.kind === 'row' && pid !== id && !body.trim()) continue
    out[path + '.md'] = enc.encode(`# ${titleOf(p)}\n\n${facts ? facts + '\n\n' : ''}${body}`)
  }
  const all = Object.keys(out), name = fileName(id ? titleOf(s[id]) : space.snap.name)
  if (all.length === 1 && id) save(name + all[0].slice(all[0].lastIndexOf('.')), out[all[0]] as BlobPart, all[0].endsWith('.csv') ? 'text/csv' : 'text/markdown')
  else { const { zipSync } = await import('fflate'); save(`${name} ${iso()}.zip`, zipSync(out) as BlobPart, 'application/zip') }
  return missed
}
