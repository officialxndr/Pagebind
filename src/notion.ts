// Reading the web pages of a Notion export. Unlike its Markdown, they keep icons, covers, columns, toggles and colours.

import { DRAWN } from './picture'

export const TINTS = ['gray', 'brown', 'red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink']
// Markdown has no colours, so they travel as characters that no text uses: on, off, and one at the start for a whole block.
const ON = 0xe000, OFF = '\ue0ff', WHOLE = 0xe080
export const TINT = /[\ue000-\ue0ff]/
const tint = (name: string) => { const m = /^(\w+?)(_background)?$/.exec(name), i = TINTS.indexOf(m?.[1] === 'teal' ? 'green' : m?.[1] ?? ''); return i < 0 ? -1 : i + (m![2] ? 32 : 0) }
const props = (n: number) => n >= 32 ? { backgroundColor: TINTS[n - 32] } : { textColor: TINTS[n] }
/** Turn the colour characters in a line into styles, and into props for the whole block. */
export function untint(line: any[], look: Record<string, unknown> = {}): any[] {
  let now: Record<string, unknown> = {}
  const walk = (l: any[]): any[] => l.flatMap((c): any[] => c.type === 'link' ? [{ ...c, content: walk(c.content) }] : c.type !== 'text' ? [c] : c.text.split(/([\ue000-\ue0ff])/).flatMap((t: string): any[] => {
    const n = t.length === 1 ? t.charCodeAt(0) : 0
    if (n < ON || n > 0xe0ff) return t ? [{ ...c, text: t, styles: { ...c.styles, ...now } }] : []
    if (t === OFF) now = {}; else if (n >= WHOLE) Object.assign(look, props(n - WHOLE)); else now = props(n - ON)
    return []
  }))
  return walk(line)
}

export interface Fact { name: string; kind: string; /** Picked options and their colours. */ picks: [string, string][]; /** A date, with its time if it has one. */ at?: string; text: string }
export interface Linked { filters: string[]; sorts: { name: string; desc?: boolean }[] }
export interface Read { title: string; icon: string; /** The address of an icon that is a picture. */ mark: string; cover: string; /** Its properties, as "Name: value" lines. */ facts: string[]; typed: Fact[]; /** Linked databases on it: which properties they filter and sort by. The export leaves out by what. */ linked: Linked[]; /** The same for the database this page is. */ whole?: Linked; font?: 'serif' | 'mono'; /** How far down the cover is shown, in percent. */ coverY?: number; body: Element | null; doc: Document }
const words = (el?: Element | null) => unsafe(el?.textContent ?? '').replace(/\s+/g, ' ').trim()
/** What Notion writes about the filters and sorts of a database, in a small table. */
const rulesOf = (x: Element): Linked => { const l = [...x.querySelectorAll('table tr')].map(r => [...r.querySelectorAll('td')].map(words)).filter(r => r.length === 3 && /^(Filter|Sort)$/.test(r[1])); return { filters: l.filter(r => r[1] === 'Filter').map(r => r[0]), sorts: l.filter(r => r[1] === 'Sort').map(r => ({ name: r[0], ...(/^desc/i.test(r[2]) && { desc: true }) })) } }
export const isNotion = (d: Document) => !!d.querySelector('article.page h1.page-title')
/** An address inside the export, or a cover on the web. */
export function openPage(d: Document): Read {
  d.querySelectorAll('[data-emoji]').forEach(x => { if (!x.textContent) x.textContent = x.getAttribute('data-emoji') }) // the emoji is only drawn, so the text lacks it
  const icon = d.querySelector('.page-header-icon .icon'), emoji = icon && icon.tagName !== 'IMG' && !icon.querySelector('img') ? words(icon) : ''
  const about = [...d.querySelectorAll('.page-body > div:not([class])')].find(x => /^Metadata: Filters/.test(words(x.querySelector(':scope > b')))), whole = about && rulesOf(about); about?.remove()
  const main = d.querySelector('article.page'), src = (icon?.tagName === 'IMG' ? icon : icon?.querySelector('img'))?.getAttribute('src') ?? d.querySelector('.page-header-icon img.icon')?.getAttribute('src') ?? '', y = /object-position:\s*center ([\d.]+)%/.exec(d.querySelector('img.page-cover-image')?.getAttribute('style') ?? '')
  return { title: words(d.querySelector('h1.page-title')), icon: drawn(src) || ([...emoji].length <= 10 ? emoji : ''), mark: drawn(src) ? '' : src, linked: [], whole, font: main?.classList.contains('mono') ? 'mono' : main?.classList.contains('serif') ? 'serif' : undefined, coverY: y && +y[1] !== 50 ? Math.round(+y[1]) : undefined, typed: [...d.querySelectorAll('table.properties tr.property-row')].map(fact), cover: d.querySelector('img.page-cover-image')?.getAttribute('src') ?? '', body: d.querySelector('.page-body'), doc: d,
    facts: [...d.querySelectorAll('table.properties tr')].map(r => `${label(r.querySelector('th'))}: ${value(r.querySelector('td'))}`) }
}
const drawn = (src: string) => { const u = /^https:\/\/(app\.notion\.com|www\.notion\.so)\//.test(src) ? src.replace(/\?.*$/, '') : src; return DRAWN.test(u) ? u : '' }
const fact = (r: Element): Fact => { const td = r.querySelector('td'); return { name: label(r.querySelector('th')), kind: /property-row-(\w+)/.exec(r.className)?.[1] ?? '', text: value(td), at: td?.querySelector('time')?.getAttribute('datetime')?.slice(0, 16),
  picks: [...(td?.querySelectorAll('.selected-value,.status-value') ?? [])].map(x => [words(x), /select-value-color-(\w+)/.exec(x.className)?.[1] ?? 'default']) } }
const label = (th: Element | null) => { const t = th?.cloneNode(true) as Element | undefined; t?.querySelectorAll('.icon,svg').forEach(x => x.remove()); return words(t) }
function value(td: Element | null): string {
  if (!td) return ''
  const box = td.querySelector('.checkbox'); if (box) return box.classList.contains('checkbox-on') ? 'Yes' : 'No'
  const picked = [...td.querySelectorAll('.selected-value,.status-value,.user')]; if (picked.length) return picked.map(words).join(', ')
  const t = td.cloneNode(true) as Element; t.querySelectorAll('.icon').forEach(x => x.remove()); return words(t).replace(/^@(?=\w+ \d|\d)/, '')
}
/** The databases shown as tables on a page. Only used for those that did not come as a CSV file too. */
export const tablesOf = (d: Document) => [...d.querySelectorAll('table.collection-content')].map(t => {
  const box = t.closest('div.collection-content') ?? t.closest('article')!, first = t.querySelector('tbody a[href]')?.getAttribute('href') ?? ''
  return { id: (box.id || t.id).replace(/-/g, ''), title: words(box.querySelector('.collection-title') ?? d.querySelector('h1.page-title')), folder: first.includes('/') ? first.slice(0, first.lastIndexOf('/')) : '', rows: [...t.querySelectorAll('tr')].map(r => [...r.children].map(c => c.tagName === 'TH' ? label(c) : value(c))).filter(r => r.length) }
})

/** Stands for a $ that is not the start of an equation. */
/** Keeps an empty list item a list item. */
const EMPTY = '\ue101', SIGNS = '$*_`~#[]|<>\\{}&-+.)', SAFE = 0xe110
const sign = (c: string) => String.fromCharCode(SAFE + SIGNS.indexOf(c))
/** Swap what Markdown would read as formatting for characters it does not know. `unsafe` turns them back. */
const asText = (t: string) => t.replace(/[$*_`~#[\]|<>\\{}&]/g, sign).replace(/(^|\n)([ \t\u00a0]*\d*)([-+.)])(?=[\s-]|$)/g, (_, a, b, c) => a + b + sign(c))
export const unsafe = (t: string) => t.replace(/[\ue101\ue110-\ue122]/g, c => c === EMPTY ? '' : SIGNS[c.charCodeAt(0) - SAFE])
const SPECIAL = 'figure.image,.column-list,.callout,details,figure.equation,.katex,div.collection-content,figure.link-to-page,a.bookmark,nav.table_of_contents,pre.code'
const TITLE = [[1.8, '# '], [1.4, '## '], [1.2, '### ']] as const
/** The text of a page as Markdown, with the few extra marks that the editor's fill() knows. */
export function toMarkdown(root: Element, plain: (html: string) => string, table: (id: string, title: string) => string | undefined, linked: Linked[] = []): string {
  let n = 0; const d = root.ownerDocument
  root.querySelectorAll('a .icon').forEach(x => x.remove())
  root.querySelectorAll('a > img:only-child').forEach(i => i.parentElement!.replaceWith(i))
  root.querySelectorAll('.checkbox:not(input)').forEach(x => { const i = d.createElement('input'); i.type = 'checkbox'; if (x.classList.contains('checkbox-on')) i.setAttribute('checked', ''); x.replaceWith(i) })
  root.querySelectorAll('li').forEach(l => { if (![...l.childNodes].some(c => !/^(UL|OL|DIV)$/.test(c.nodeName) && (c.nodeName === 'INPUT' || c.nodeName === 'IMG' || c.textContent?.trim())) && !l.querySelector(':scope > details,:scope > figure')) l.prepend(EMPTY) })
  root.querySelectorAll('li > input[type=checkbox]').forEach(i => { const l = i.parentElement!, s = l.querySelector(':scope > span[class^=to-do-children]'); if (s && !s.textContent?.trim() && !s.querySelector('img')) s.prepend(EMPTY) })
  // Markdown does not end bold after a colon or a space with a letter right behind it, so its edges get a character that will do.
  root.querySelectorAll('strong,b,em,i,del,s').forEach(b => { const t = b.textContent ?? ''; if (!t.trim() || b.closest('pre')) return; if (!/^[\p{L}\p{N}]/u.test(t)) b.prepend(EMPTY); if (!/[\p{L}\p{N}]$/u.test(t)) b.append(EMPTY) })
  // Text is only ever text: a star or a # someone typed is not formatting, and equations are marked as such.
  const all = d.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let t = all.nextNode(); t; t = all.nextNode()) if (!t.parentElement?.closest('pre,.katex,figure.equation')) t.nodeValue = asText(t.nodeValue!)
  root.querySelectorAll('time').forEach(t => { t.textContent = (t.textContent ?? '').replace(/^@/, '') })
  root.querySelectorAll('mark').forEach(m => { const c = tint([...m.classList].find(x => x.startsWith('highlight-'))?.slice(10) ?? ''); if (c >= 0) { m.prepend(String.fromCharCode(ON + c)); m.append(OFF) } m.replaceWith(...m.childNodes) })
  const hue = (b: Element) => tint([...b.classList].find(x => x.startsWith('block-color-'))?.slice(12) ?? '')
  root.querySelectorAll('p,h1,h2,h3,h4,li,blockquote,ul,ol,details').forEach(b => { const c = hue(b); if (c < 0) return; for (const x of b.matches('ul,ol') ? [...b.children] : b.matches('details') ? [b.querySelector('summary > *') ?? b.querySelector('summary') ?? b] : [b]) (x.querySelector(':scope > span[class^=to-do-children]') ?? x).prepend(String.fromCharCode(WHOLE + c)) })
  const conv = (el: Element): string => {
    const parts: string[] = [], inline: string[] = []
    for (const x of [...el.querySelectorAll(SPECIAL)]) {
      if (!el.contains(x)) continue // it went along with what it was in
      const above = x.parentElement!.closest(SPECIAL); if (above && el.contains(above) && above !== el) continue
      if (x.matches('.katex')) { const s = d.createElement('span'); s.textContent = `HLY${inline.push(`$${tex(x)}$`) - 1}Y`; (x.closest('style') ?? x).replaceWith(s); continue }
      const md = special(x), p = d.createElement('p'), list = x.parentElement?.parentElement; p.textContent = `HLX${parts.push(md) - 1}X`
      ;(x.tagName === 'DETAILS' && list?.matches('ul.toggle') && list.children.length === 1 && x.parentElement!.children.length === 1 ? list : x).replaceWith(p)
    }
    const put = (i: string, pad: string) => '\n' + parts[+i].split('\n').map(l => l && pad + l).join('\n') + '\n'
    return plain(el.innerHTML).replace(/^([ \t]*)(?:(?:[-*+]|\d+\.)[ \t]+)?HLX(\d+)X[ \t\\]*$/gm, (_, pad, i) => put(i, pad)).replace(/HLX(\d+)X/g, (_, i) => '\n' + put(i, '')).replace(/HLY(\d+)Y/g, (_, i) => inline[+i])
  }
  const tex = (x: Element) => (x.querySelector('annotation')?.textContent ?? words(x)).replace(/\s*\n\s*/g, ' ').trim()
  /** Shown here, but at home on another page. */
  const own = (x: Element) => !!x.querySelector('a[data-linked]')
  const special = (x: Element): string => {
    const key = ++n
    if (x.matches('.column-list')) return `<columns c${key}>\n${[...x.children].filter(c => c.matches('.column')).map(c => `<column c${key} ${parseFloat((c as HTMLElement).style.width) || 0}>\n${conv(c)}`).join('\n')}\n</columns c${key}>`
    if (x.matches('.callout')) { const i = x.querySelector('.icon'), own = i?.closest('.callout') === x ? i : null, inside = x.lastElementChild ?? x, pic = own?.tagName === 'IMG' ? own : own?.querySelector('img'), icon = pic ? drawn(pic.getAttribute('data-src') ?? '') : words(own), c = hue(x); own?.remove(); return `<aside a${key}>\n${c < 0 ? '' : String.fromCharCode(WHOLE + c)}${icon}\n${conv(inside).trim()}\n</aside a${key}>` }
    if (x.tagName === 'DETAILS') { const s = x.querySelector('summary'), size = parseFloat(/font-size:\s*([\d.]+)em/.exec(s?.getAttribute('style') ?? '')?.[1] ?? ''), h = TITLE.find(([min]) => size >= min)?.[1] ?? ''; const name = s ? conv(s).replace(/\s*\n\s*/g, ' ').replace(/^#+ /, '').trim() : ''; s?.remove(); return `<details d${key}>\n<summary>${h}${name}</summary>\n${conv(x).trim()}\n</details d${key}>` }
    if (x.matches('figure.image')) { const i = x.querySelector('img'), w = parseFloat(/width:\s*([\d.]+)px/.exec(i?.getAttribute('style') ?? '')?.[1] ?? ''), say = words(x.querySelector('figcaption')), t = d.createElement('div'), img = d.createElement('img'); if (!i) return plain(x.innerHTML); if (!i.getAttribute('src')) return '{{image}}'; img.setAttribute('src', i.getAttribute('src') ?? ''); if (w) img.setAttribute('width', String(Math.round(w))); if (say) { const f = d.createElement('figure'), c = d.createElement('figcaption'); c.textContent = say; f.append(img, c); t.append(f) } else t.append(img); return t.innerHTML }
    if (x.matches('figure.equation')) return `$$${tex(x)}$$`
    if (x.matches('nav')) return '{{contents}}'
    if (x.matches('pre')) { const c = x.querySelector('code') ?? x, t = (c.textContent ?? '').replace(/\n$/, ''), f = t.includes('```') ? '~~~' : '```'; return `${f}${[...c.classList].find(k => k.startsWith('language-'))?.slice(9) ?? ''}\n${t}\n${f}` }
    if (x.matches('a.bookmark')) { const pic = (c: string) => { const u = x.querySelector(c)?.getAttribute('data-src') ?? ''; return DRAWN.test(u) ? u : '' }; return `{{bookmark ${encodeURIComponent(JSON.stringify({ url: x.getAttribute('href') ?? '', title: words(x.querySelector('.bookmark-title')), about: words(x.querySelector('.bookmark-description')).slice(0, 400), icon: pic('.bookmark-icon'), image: pic('.bookmark-image') }))}}}` }
    if (x.matches('figure.link-to-page')) { const a = x.querySelector('a'); return a ? `[${words(a).replace(/[[\]]/g, '')}](${a.getAttribute('href')} "hlp")` : words(x) }
    // A linked database names its filters in a small table. The one that is only here has none.
    const title = words(x.querySelector('.collection-title')), at = x.querySelector('a[href]')?.getAttribute('href'), meta = rulesOf(x)
    if (at && /^https:\/\/hl\.invalid\//.test(at) && !x.querySelector('table.collection-content')) { return `[${title.replace(/[[\]]/g, '')}](${at}${meta.filters.length || meta.sorts.length || own(x) ? ` "hlv${linked.push(meta) - 1}"` : ''})` }
    const href = table(x.id.replace(/-/g, ''), title); if (href) return `[${title.replace(/[[\]]/g, '')}](${href})`
    return plain(x.innerHTML)
  }
  return conv(root)
}
