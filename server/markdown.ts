// Page text to Markdown and back, straight from the stored document, with no browser needed.
import * as Y from 'yjs'
import { newId } from './db.ts'

type Names = (page: string) => string
const LOOKS: [string, string][] = [['strike', '~~'], ['italic', '*'], ['bold', '**']]

function words(n: Y.XmlElement, name: Names) {
  let out = ''
  for (const c of n.toArray()) {
    if (c instanceof Y.XmlElement) {
      const a = c.getAttributes() as any
      out += c.nodeName === 'mention' ? a.kind === 'page' ? `[${name(a.page)}](pagebind:${a.page})` : a.kind === 'date' ? String(a.text) : `@${a.text}` : c.nodeName === 'math' ? `$${a.tex}$` : words(c, name)
    } else if (c instanceof Y.XmlText) for (const d of c.toDelta()) {
      let t = String(d.insert ?? ''); const a = d.attributes ?? {}, [, pre, mid, post] = /^(\s*)([\s\S]*?)(\s*)$/.exec(t)!
      if (mid) { t = mid; if (a.code) t = '`' + t + '`'; else for (const [k, m] of LOOKS) if (a[k]) t = m + t + m; if (a.link?.href) t = `[${t}](${a.link.href})`; t = pre + t + post }
      out += t
    }
  }
  return out
}
const raw = (n: Y.XmlElement) => n.toArray().map(c => c instanceof Y.XmlText ? c.toDelta().map((d: any) => d.insert).join('') : '').join('')
const kidsOf = (n: any): Y.XmlElement[] => n.toArray().filter((c: any) => c instanceof Y.XmlElement)

/** A page as Markdown. Links to pages read pagebind:ID, and blocks Markdown has no word for are named in {{ }}. */
export function toMarkdown(body: Y.XmlFragment, name: Names, synced: (id: string) => Y.XmlFragment | null = () => null) {
  const out: string[] = [], seen = new Set<string>()
  const blocks = (l: Y.XmlElement[], pad: string) => { let n = 0, last = ''; for (const b of l) {
    if (b.nodeName === 'tab') out.push(`${pad}### ${b.getAttribute('name') || 'Untitled'}`, '')
    if (b.nodeName !== 'blockContainer') { blocks(kidsOf(b), pad); continue } // groups and columns only arrange blocks
    const [it, ...more] = kidsOf(b); if (!it) continue
    const a = it.getAttributes() as any, t = () => words(it, name).replace(/\n/g, '\n' + pad), put = (s: string) => out.push(pad + s); let deeper = pad + '  '
    if (/ListItem$/.test(last) && last !== it.nodeName) out.push(''); last = it.nodeName // a list ends with an empty line
    n = it.nodeName === 'numberedListItem' ? n || Number(a.start) || 1 : 0
    switch (it.nodeName) {
      case 'heading': put('#'.repeat(Number(a.level) || 1) + ' ' + t()); deeper = pad; break
      case 'bulletListItem': case 'toggleListItem': put('- ' + t()); break
      case 'numberedListItem': put(`${n++}. ` + t()); deeper = pad + '   '; break
      case 'checkListItem': put(`- [${a.checked && a.checked !== 'false' ? 'x' : ' '}] ` + t()); break
      case 'quote': case 'callout': put('> ' + words(it, name).replace(/\n/g, `\n${pad}> `)); break
      case 'codeBlock': put('```' + (a.language && a.language !== 'text' ? a.language : '') + '\n' + pad + raw(it).replace(/\n/g, '\n' + pad) + '\n' + pad + '```'); break
      case 'divider': put('---'); break
      case 'equation': put(`$$${a.tex}$$`); break
      case 'image': case 'video': case 'audio': case 'file': put(`{{${it.nodeName} ${a.caption || a.name || ''}${/^https?:/.test(a.url ?? '') ? ' ' + a.url : ''}}}`.replace(/ +/g, ' ')); break
      case 'bookmark': put(`[${String(a.title || a.url).replace(/[[\]]/g, '')}](${a.url})`); break
      case 'embed': put(`{{embed ${a.url}}}`); break
      case 'pageLink': put(`[${name(a.page)}](pagebind:${a.page})`); break
      case 'database': put(`{{database "${name(a.page)}" ${a.page}}}`); break
      case 'synced': { const s = seen.has(a.page) ? null : synced(a.page); seen.add(a.page); if (s) blocks(kidsOf(s), pad); break }
      case 'table': { const rows = kidsOf(it).map(r => kidsOf(r).map(c => kidsOf(c).map(p => words(p, name)).join(' ').replace(/\|/g, '\\|').replace(/\n/g, ' '))); rows.forEach((r, i) => { put(`| ${r.join(' | ')} |`); if (!i) put(`|${r.map(() => ' --- |').join('')}`) }); break }
      case 'button': put(`{{button ${a.label}}}`); break
      case 'contents': case 'trail': break
      default: { const s = t(); if (s) put(s) }
    }
    for (const m of more) blocks([m], deeper)
    if (!/ListItem$/.test(it.nodeName)) out.push('')
  } }
  blocks(kidsOf(body), '')
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

// ---------------------------------------------------------------- and back
const el = (name: string, attrs: object = {}, inside: (Y.XmlElement | Y.XmlText)[] = []) => { const e = new Y.XmlElement(name); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v as any); if (inside.length) e.insert(0, inside); return e }
const LOOK = { backgroundColor: 'default', textColor: 'default', textAlignment: 'left' }
type Bit = { insert: string; attributes: Record<string, any> } | Y.XmlElement
function bits(s: string, known: Names, a: Record<string, any> = {}): Bit[] {
  const out: Bit[] = [], say = (t: string) => { if (t) out.push({ insert: t, attributes: a }) }
  const m = /\\([\\`*_~[\]#>$|-])|`([^`\n]+)`|\*\*(\S(?:[\s\S]*?\S)?)\*\*|(?<!\w)__(\S(?:[\s\S]*?\S)?)__(?!\w)|~~(\S(?:[\s\S]*?\S)?)~~|\*([^\s*](?:[^*]*[^\s*])?)\*|(?<!\w)_([^\s_](?:[^_]*[^\s_])?)_(?!\w)|\[([^\]\n]+)\]\(([^)\s]+)\)/.exec(s)
  if (!m) { say(s); return out }
  say(s.slice(0, m.index)); const [all, lit, code, b1, b2, st, i1, i2, text, url] = m
  if (lit) say(lit); else if (code) out.push({ insert: code, attributes: { ...a, code: {} } }); else if (b1 ?? b2) out.push(...bits(b1 ?? b2, known, { ...a, bold: {} })); else if (st) out.push(...bits(st, known, { ...a, strike: {} })); else if (i1 ?? i2) out.push(...bits(i1 ?? i2, known, { ...a, italic: {} }))
  else if (/^(?:pagebind|homeleaf):\w+$/.test(url) && known(url.slice(9))) out.push(el('mention', { kind: 'page', page: url.slice(9), text: '' }))
  else if (/^(https?:\/\/|mailto:|tel:)/i.test(url)) out.push(...bits(text, known, { ...a, link: { href: url } })); else say(all)
  out.push(...bits(s.slice(m.index + all.length), known, a)); return out
}
function inline(s: string, known: Names) {
  const out: (Y.XmlElement | Y.XmlText)[] = []; let run: any[] = []; const flush = () => { if (run.length) { const t = new Y.XmlText(); t.applyDelta(run); out.push(t); run = [] } }
  for (const b of bits(s, known)) if (b instanceof Y.XmlElement) { flush(); out.push(b) } else run.push(Object.keys(b.attributes).length ? b : { insert: b.insert }); flush(); return out
}
/** Markdown as blocks, ready to put in a page. */
export function fromMarkdown(md: string, known: Names): Y.XmlElement[] {
  interface Node { el: Y.XmlElement; depth: number; list: boolean; kids: Node[] }
  const lines = md.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n'), top: Node[] = [], stack: Node[] = []
  const put = (e: Y.XmlElement, depth = 0, list = false) => { while (stack.length && stack[stack.length - 1].depth >= depth) stack.pop(); const n = { el: e, depth, list, kids: [] }; (stack.length ? stack[stack.length - 1].kids : top).push(n); if (list) stack.push(n) }
  const cells = (l: string) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|')), rule = (l = '') => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l) && l.includes('|'), text = (s: string) => inline(s, known)
  const starts = /^\s*(#{1,6} |[-*+] |\d+[.)] |> ?|```|~~~|\$\$|\{\{)|^\s*([-*_])(\s*\2){2,}\s*$/
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i], depth = l.length - l.trimStart().length, s = l.trim(); let m: RegExpExecArray | null
    if (!s) continue
    if ((m = /^(```|~~~)\s*([\w+#-]*)/.exec(s))) { const code: string[] = []; while (++i < lines.length && lines[i].trim() !== m[1]) code.push(lines[i].slice(Math.min(depth, lines[i].length - lines[i].trimStart().length))); put(el('codeBlock', { language: m[2] || 'text' }, code.join('\n') ? [new Y.XmlText(code.join('\n'))] : []), depth) }
    else if (/^([-*_])(\s*\1){2,}$/.test(s)) put(el('divider'), depth)
    else if ((m = /^(#{1,6}) (.*)$/.exec(s))) put(el('heading', { ...LOOK, level: m[1].length, isToggleable: false }, text(m[2])), depth)
    else if ((m = /^[-*+] \[([ xX])\] ?(.*)$/.exec(s))) put(el('checkListItem', { ...LOOK, checked: m[1] !== ' ' }, text(m[2])), depth, true)
    else if ((m = /^[-*+] (.*)$/.exec(s))) put(el('bulletListItem', LOOK, text(m[1])), depth, true)
    else if ((m = /^\d+[.)] (.*)$/.exec(s))) put(el('numberedListItem', LOOK, text(m[1])), depth, true)
    else if (s.startsWith('>')) { const q = [s.replace(/^> ?/, '')]; while (lines[i + 1]?.trim().startsWith('>')) q.push(lines[++i].trim().replace(/^> ?/, '')); put(el('quote', { backgroundColor: 'default', textColor: 'default' }, text(q.join('\n'))), depth) }
    else if ((m = /^\$\$(.+)\$\$$/.exec(s))) put(el('equation', { tex: m[1].trim() }), depth)
    else if ((m = /^!\[([^\]]*)\]\((https:\/\/[^)\s]+)\)$/.exec(s))) put(el('image', { textAlignment: 'left', backgroundColor: 'default', name: m[1], url: m[2], caption: m[1] }), depth)
    else if (s.includes('|') && rule(lines[i + 1])) {
      const head = cells(s), rows: string[][] = []; i++; while (lines[i + 1]?.includes('|') && lines[i + 1].trim()) rows.push(cells(lines[++i]))
      const row = (c: string[], kind: string) => el('tableRow', {}, head.map((_, j) => el(kind, { ...LOOK, colspan: 1, rowspan: 1 }, [el('tableParagraph', {}, text(c[j] ?? ''))]))); put(el('table', { textColor: 'default' }, [row(head, 'tableHeader'), ...rows.map(r => row(r, 'tableCell'))]), depth)
    } else {
      const p = [s]; while (lines[i + 1]?.trim() && !starts.test(lines[i + 1]) && !rule(lines[i + 2])) p.push(lines[++i].trim())
      m = p.length === 1 ? /^\[[^\]]+\]\((?:pagebind|homeleaf):(\w+)\)$/.exec(s) : null
      put(m && known(m[1]) ? el('pageLink', { page: m[1] }) : el('paragraph', LOOK, text(p.join('\n'))), depth)
    }
  }
  const box = (n: Node): Y.XmlElement => el('blockContainer', { id: newId() }, [n.el, ...(n.kids.length ? [el('blockGroup', {}, n.kids.map(box))] : [])])
  return top.map(box)
}
/** Add blocks to the end of a page, in place of the empty line it may end with. */
export function addBlocks(body: Y.XmlFragment, l: Y.XmlElement[]) {
  if (!l.length) return
  const g = body.length ? body.get(0) as Y.XmlElement : null; if (!g) return body.insert(0, [el('blockGroup', {}, l)])
  const last = kidsOf(g).at(-1), it = last && kidsOf(last); if (it?.length === 1 && it[0].nodeName === 'paragraph' && !words(it[0], () => 'x')) g.delete(g.length - 1, 1); g.push(l)
}
/** The line that shows a page inside another. */
export const pageLine = (id: string) => el('blockContainer', { id: newId() }, [el('pageLink', { page: id })])
/** Change some words, wherever they are, keeping how they look. Says how many times they were found, and changes them only if that is once. */
export function swapWords(body: Y.XmlFragment, find: string, put: string) {
  const hits: [Y.XmlText, number][] = []
  const walk = (n: any) => { if (n instanceof Y.XmlText) { const t = n.toDelta().map((d: any) => typeof d.insert === 'string' ? d.insert : '\uffff').join(''); for (let i = t.indexOf(find); i >= 0; i = t.indexOf(find, i + find.length)) hits.push([n, i]) } else n.toArray().forEach(walk) }
  walk(body); if (hits.length !== 1) return hits.length
  const [t, i] = hits[0]; if (put) t.insert(i + find.length, put); t.delete(i, find.length); return 1
}
/** The words of a page, and the pages it links to. */
export function readWords(body: Y.XmlFragment) {
  const links = new Set<string>(); let text = ''
  const walk = (n: any) => { if (n instanceof Y.XmlText) { for (const d of n.toDelta()) if (typeof d.insert === 'string') text += d.insert; return } if (n instanceof Y.XmlElement) { const p = n.getAttribute('page') as any; if (p) links.add(p); if (n.nodeName === 'blockContainer' && text) text += '\n' } n.toArray().forEach(walk) }
  walk(body); return { text: text.replace(/\n+/g, '\n'), links: [...links].sort() }
}
