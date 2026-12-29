// Colours and diagrams for code blocks. Both are fetched only when a page has a code block that needs them.
import { createCodeBlockSpec, createExtension } from '@blocknote/core'
import { Plugin, TextSelection } from 'prosemirror-state'
import { Decoration, DecorationSet } from 'prosemirror-view'
import { SyntaxHighlightingExtension } from '@blocknote/core/extensions'
import { isDark } from './appearance'
import { toast } from './ui'

const LANGS: Record<string, [string, ...string[]]> = { text: ['Plain text', 'txt', 'plain', 'none'], bash: ['Shell', 'sh', 'zsh', 'shell'], c: ['C'], cpp: ['C++', 'c++'], csharp: ['C#', 'cs', 'c#'], css: ['CSS'], diff: ['Diff'], docker: ['Dockerfile', 'dockerfile'], go: ['Go', 'golang'], html: ['HTML'], ini: ['INI'], java: ['Java'], javascript: ['JavaScript', 'js'], json: ['JSON'], jsx: ['JSX'], kotlin: ['Kotlin', 'kt'], lua: ['Lua'], markdown: ['Markdown', 'md'], mermaid: ['Mermaid diagram'], nginx: ['Nginx'], php: ['PHP'], powershell: ['PowerShell', 'ps1', 'ps'], python: ['Python', 'py'], r: ['R'], ruby: ['Ruby', 'rb'], rust: ['Rust', 'rs'], scss: ['SCSS'], sql: ['SQL'], swift: ['Swift'], toml: ['TOML'], tsx: ['TSX'], typescript: ['TypeScript', 'ts'], xml: ['XML'], yaml: ['YAML', 'yml'] }
let n = 0, mermaid: Promise<typeof import('mermaid')['default']> | null = null
const drawn = new Map<string, string>() // block id to its last good picture, shown while the next one is drawn
async function draw(dom: HTMLElement, id: string, src: string) {
  dom.classList.remove('oops'); if (!src.trim()) { dom.textContent = 'Click to write a diagram.'; return }
  const m = await (mermaid ??= import('mermaid').then(m => m.default)).catch(() => { mermaid = null; return null }); if (!m) { dom.textContent = 'The diagram could not be drawn.'; return }
  m.initialize({ startOnLoad: false, securityLevel: 'strict', theme: isDark() ? 'dark' : 'neutral', fontFamily: getComputedStyle(document.body).fontFamily })
  try { await m.parse(src); const { svg } = await m.render('mmd' + ++n, src); drawn.set(id, svg); dom.innerHTML = svg } catch (e: any) { dom.textContent = 'This diagram has a mistake: ' + String(e.message ?? e).split('\n').slice(0, 2).join(' '); dom.classList.add('oops') }
}
/** A Mermaid code block shows its picture. Its text shows while the cursor is in it. */
export const diagrams = createExtension(() => ({ key: 'diagrams', prosemirrorPlugins: [new Plugin({ props: { decorations(state) {
  const out: Decoration[] = [], at = state.selection.$from
  state.doc.descendants((node, pos, up) => {
    if (node.type.name !== 'codeBlock') return
    if (node.attrs.language !== 'mermaid') return false
    const end = pos + node.nodeSize, on = at.pos > pos && at.pos < end, id = String(up?.attrs.id ?? pos), src = node.textContent
    out.push(Decoration.node(pos, end, { class: 'mmd' + (on ? ' on' : '') }), Decoration.widget(end, view => {
      const dom = document.createElement('div'); dom.className = 'diagram'; dom.contentEditable = 'false'; const was = drawn.get(id); if (was) dom.innerHTML = was; else dom.textContent = 'Drawing…'
      setTimeout(() => void draw(dom, id, src), was ? 250 : 0)
      dom.addEventListener('mousedown', e => { if (!view.editable) return; e.preventDefault(); let p = -1; view.state.doc.descendants((x, q) => { if (x.attrs.id === id) p = q; return p < 0 }); const code = p >= 0 && view.state.doc.nodeAt(p)?.firstChild; if (code) { view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, p + 1 + code.nodeSize - 1))); view.focus() } })
      return dom
    }, { key: `mmd ${id} ${isDark()} ${src}`, side: -1, ignoreSelection: true }))
    return false
  }); return DecorationSet.create(state.doc, out)
} } })] }))
const CODE = createCodeBlockSpec({ defaultLanguage: 'text', supportedLanguages: Object.fromEntries(Object.entries(LANGS).map(([k, [name, ...aliases]]) => [k, { name, aliases }])) })
const ICON = (d: string) => `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`, COPY = ICON('<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>'), DONE = ICON('<path d="M20 6 9 17l-5-5"/>')
/** Every code block has a button that copies all of it, also for people who can only read. */
export const CodeBlock: typeof CODE = { ...CODE, implementation: { ...CODE.implementation, render(this: any, block: any, editor: any) {
  const r = (CODE.implementation.render as any).call(this, block, editor), b = document.createElement('button'); let t = 0
  const show = (done: boolean) => { b.innerHTML = (done ? DONE : COPY) + `<span>${done ? 'Copied' : 'Copy'}</span>` }
  b.type = 'button'; b.className = 'copy-code'; b.contentEditable = 'false'; b.setAttribute('aria-label', 'Copy this code'); show(false)
  b.addEventListener('mousedown', e => e.preventDefault())
  b.addEventListener('click', () => void navigator.clipboard?.writeText(r.contentDOM.textContent ?? '').then(() => { show(true); clearTimeout(t); t = window.setTimeout(show, 1600, false) }, () => toast('Your browser did not allow copying. Select the text instead.')))
  r.dom.append(b); return { ...r, stopEvent: (e: Event) => e.composedPath().includes(b) || !!r.stopEvent?.(e), ignoreMutation: (m: any) => m.type !== 'selection' && (b.contains(m.target) || !r.contentDOM.contains(m.target)), destroy: () => { clearTimeout(t); r.destroy?.() } }
} } as any }
/** The language a code block should have, from whatever another app or person called it. */
export const language = (name = '') => { const n = name.trim().toLowerCase(); return n in LANGS ? n : Object.keys(LANGS).find(k => LANGS[k].some(a => a.toLowerCase() === n)) ?? 'text' }
export const highlight = () => SyntaxHighlightingExtension({ createHighlighter: async () => { const { createHighlighter } = await import('./shiki'), h = await createHighlighter(), load = h.loadLanguage; h.loadLanguage = (...l: any[]) => load(...l.map(x => typeof x === 'string' ? language(x) : x)); return h } })
