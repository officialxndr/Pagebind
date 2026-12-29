// What leaves the editor as plain text, and what comes in from other apps.
import { createExtension } from '@blocknote/core'
import { Plugin, type EditorState } from 'prosemirror-state'
import type { Fragment, Node } from 'prosemirror-model'

const LISTS: Record<string, (n: Node, i: number) => string> = { bulletListItem: () => '- ', toggleListItem: () => '- ', numberedListItem: (_, i) => i + '. ', checkListItem: n => n.attrs.checked ? '[x] ' : '[ ] ' }
/** The marked part of a page as it reads, without any Markdown signs. Pages and dates in it have no text of their own, so they are named. */
export function plainText(state: EditorState, name: (n: Node) => string) {
  const line = (n: Node) => { let t = ''; n.descendants(x => { if (x.isText) t += x.text; else if (x.type.name === 'hardBreak') t += '\n'; else if (x.isLeaf) t += name(x); return !x.isLeaf }); return t }
  const texts = (n: Node): string[] => { if (n.isTextblock) return [line(n)]; const l: string[] = []; n.forEach(c => { l.push(...texts(c)) }); return l }
  const out: string[] = []; let parts = 0
  const walk = (f: Fragment | Node, pad: string) => {
    let nth = 0
    f.forEach((n: Node) => {
      const role = n.type.spec.tableRole
      if (role === 'row') { const cells: string[] = []; n.forEach(c => { cells.push(texts(c).join(' ').replace(/\s*\n\s*/g, ' ')) }); parts += cells.length; out.push(cells.join('\t')); return }
      if (n.type.name === 'blockContainer') {
        const c = n.firstChild, list = c && LISTS[c.type.name]; nth = c?.type.name === 'numberedListItem' ? nth ? nth + 1 : c.attrs.start || 1 : 0
        if (c?.isTextblock) { parts++; out.push(pad + (list ? list(c, nth) : '') + line(c).replace(/\n/g, '\n' + pad)); for (let i = 1; i < n.childCount; i++) walk(n.child(i), list ? pad + '  ' : pad) } else walk(n, pad)
        return
      }
      if (n.isTextblock) { parts++; out.push(pad + line(n)) } else if (n.isLeaf) { const t = n.isText ? n.text! : name(n); if (t) { parts++; out.push(pad + t) } } else walk(n, pad)
    })
  }
  const all = state.selection.content().content; walk(all, '')
  if (parts > 1) return out.join('\n')
  const one: string[] = []; all.forEach(n => { one.push(...texts(n)) }); return one.length ? one.join('') : out.join('') // part of one line or cell: only its words
}
/** The editor puts Markdown on the clipboard as its plain text, so that a cell of a table arrives elsewhere as three lines of signs. This puts there what the person sees. */
export const copying = (name: (n: Node) => string) => createExtension(() => ({
  key: 'copying',
  prosemirrorPlugins: [new Plugin({ view: view => {
    let text = ''; const dom = view.dom, mine = (e: Event) => (e.target as Element).closest?.('.bn-editor') === dom
    const before = (e: Event) => { if (mine(e)) text = view.state.selection.empty ? '' : plainText(view.state, name) } // a cut has already gone from the page afterwards
    const after = (e: Event) => { const d = (e as ClipboardEvent).clipboardData; if (text && mine(e) && d?.types.includes('blocknote/html')) d.setData('text/plain', text); text = '' }
    for (const t of ['copy', 'cut']) { dom.addEventListener(t, before, true); dom.addEventListener(t, after) }
    return { destroy: () => { for (const t of ['copy', 'cut']) { dom.removeEventListener(t, before, true); dom.removeEventListener(t, after) } } }
  } })],
}))

const BOX = /^\s*(?:[-*•]\s+)?\[([ xX]?)\]\s+/
/** Lines from another app as Markdown: each line its own, "[ ]" as a to-do, and columns with tabs between them as a table. */
export function asMarkdown(t: string) {
  const lines = t.replace(/\r\n?/g, '\n').split('\n'), out: string[] = [], cols = (l?: string) => l === undefined ? 0 : l.split('\t').length
  const kind = (l: string) => BOX.test(l) || /^\s*([-*+•]|\d+[.)])\s/.test(l) ? 'list' : /^\s*>/.test(l) ? 'quote' : /^\s*\|.*\|\s*$/.test(l) ? 'table' : 'text'
  const calm = (l: string) => l.replace(/(?<![~\\])~(?!~)/g, '\\~') // "~5" means about five, not crossed out
  let was = ''
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i], fence = /^\s*(```|~~~)/.exec(l)
    if (fence) { if (was) out.push(''); do out.push(lines[i]); while (++i < lines.length && lines[i].trim() !== fence[1]); if (i < lines.length) out.push(lines[i]); out.push(''); was = ''; continue }
    if (!l.trim()) { out.push(''); was = ''; continue }
    if (cols(l) > 1 && cols(lines[i + 1]) === cols(l)) {
      const n = cols(l), row = (x: string) => '| ' + x.split('\t').map(c => calm(c.trim()).replace(/\|/g, '\\|')).join(' | ') + ' |'
      if (was) out.push(''); out.push(row(l), '|' + ' --- |'.repeat(n)); while (cols(lines[i + 1]) === n) out.push(row(lines[++i])); out.push(''); was = ''; continue
    }
    const k = kind(l), under = was === 'list' && k === 'text' && /^\s{2,}\S/.test(l)
    if (k === 'text' && was === 'text' && /[^.!?:;]\s*$/.test(lines[i - 1]) && lines[i - 1].length > 50 && /^\p{Ll}/u.test(l)) { out[out.length - 1] += ' ' + calm(l.trim()); continue } // one sentence, broken off at the edge of a mail
    if (was && was !== k && !under) out.push(''); else if (was === 'text' && k === 'text') out.push('')
    out.push(calm(k === 'text' && !under ? l.trimStart() : l).replace(BOX, (_, x: string) => `${/^\s*/.exec(l)![0]}- [${x.trim() ? 'x' : ' '}] `).replace(/^(\s*)•\s+/, '$1- ')); if (!under) was = k
  }
  return out.join('\n')
}
/** Whether copied HTML says more than its text does. */
export const isRich = (html: string) => /<(table|h[1-6]|ul|ol|li|blockquote|pre|strong|b|em|i|a|img|input)[\s>]/i.test(html)
/** To-dos arrive from other apps as a role, a data attribute or just "[ ]". Gives back the HTML with real checkboxes, or nothing if there were none to change. */
export function withBoxes(html: string) {
  if (/mso-|docs-internal-guid|google-sheets/i.test(html)) return ''
  const d = new DOMParser().parseFromString(html, 'text/html'); let n = 0
  const box = (on: boolean) => { const i = d.createElement('input'); i.type = 'checkbox'; if (on) i.setAttribute('checked', ''); n++; return i }
  for (const li of d.querySelectorAll('li')) {
    if (li.querySelector(':scope > input[type=checkbox], :scope > label > input[type=checkbox], :scope > p > input[type=checkbox]')) continue
    const mark = li.matches('[role=checkbox],[data-checked]') ? li : li.querySelector(':scope > [role=checkbox], :scope > * > [role=checkbox]'), m = BOX.exec(li.textContent ?? '')
    if (!mark && !m) continue
    const on = mark ? [mark.getAttribute('aria-checked'), mark.getAttribute('data-checked')].includes('true') : !!m![1].trim(); if (mark && mark !== li) mark.remove(); if (!mark) cut(li)
    li.removeAttribute('role'); li.prepend(box(on))
  }
  for (const p of d.querySelectorAll('p, div')) {
    const m = BOX.exec(p.textContent ?? ''); if (!m || p.closest('td,th,li,pre') || p.querySelector('p,div,ul,ol,table')) continue
    cut(p); const ul = d.createElement('ul'), li = d.createElement('li'); li.append(box(!!m[1].trim()), ...p.childNodes); ul.append(li); p.replaceWith(ul)
  }
  return n ? d.body.innerHTML : ''
}
/** Takes the "[ ]" off the front, also when it is spread over several pieces of text. */
function cut(el: Element) {
  let left = BOX.exec(el.textContent ?? '')![0].length; const w = el.ownerDocument.createTreeWalker(el, 4)
  while (left > 0 && w.nextNode()) { const t = w.currentNode as Text, k = Math.min(left, t.data.length); t.data = t.data.slice(k); left -= k }
}
