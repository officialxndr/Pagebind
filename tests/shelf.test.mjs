// The ready-made templates: every line of every one can be read, and what it says makes sense.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { read } from '../src/shelf/read.ts'
import { parse } from '../src/formula.ts'
const dir = new URL('../src/shelf/', import.meta.url), files = fs.readdirSync(dir).filter(f => f.endsWith('.txt')).sort(), all = []
for (const f of files) test(f, () => {
  const l = read(fs.readFileSync(new URL(f, dir), 'utf8')); all.push(...l); assert.ok(l.length > 9, `${l.length} templates`)
  const wrong = []
  for (const e of l) {
    const no = s => wrong.push(`${e.name}: ${s}`), dbs = new Set()
    if (!e.icon) no('no icon'); if (!/[.?!]$/.test(e.about) || e.about.length > 110) no(`its description is ${e.about.length} long`); if (e.cover && !['hills', 'dusk', 'sea', 'forest', 'blocks', 'paper'].includes(e.cover)) no('no such cover: ' + e.cover); if (!e.parts.length) no('empty')
    for (const p of e.parts) if (typeof p === 'string') { if (/^[+@~]( |$)/m.test(p)) no('a line of a database in the text'); if ((p.match(/<columns>/g) ?? []).length !== (p.match(/<\/columns>/g) ?? []).length) no('columns not ended') } else {
      const names = p.cols.map(c => c.name); if (!p.icon) no('no icon for ' + p.title); if (new Set(names).size !== names.length) no('two properties with one name'); if (new Set(p.views.map(v => v.name)).size !== p.views.length) no('two views with one name: ' + p.views.map(v => v.name)); if (!p.rows.length) no('no example'); if (new Set(p.rows.map(r => r.title)).size !== p.rows.length) no('two examples with one name')
      for (const c of p.cols) { if (c.to && !dbs.has(c.to)) no('no database ' + c.to); if (c.formula) try { parse(c.formula.replace(/\{([^}]+)\}/g, (_, n) => `{p${names.indexOf(n)}}`)) } catch (x) { no(`${c.name}: ${x.message}`) } }
      const type = n => p.cols.find(c => c.name === n)?.type, need = (v, i, ...t) => { if (!t.includes(type(v.args[i]))) no(`${v.type} by ${v.args[i]}`) }
      for (const v of p.views) { if (v.type === 'board') need(v, 0, 'select', 'status', 'multi', 'person', 'checkbox', 'text', 'number'); if (v.type === 'calendar' || v.type === 'timeline') need(v, 0, 'date'); if (v.type === 'map') need(v, 0, 'place'); if ((v.type === 'chart' || v.type === 'dashboard') && v.args[1]) need(v, 1, 'number', 'formula') }
      if (p.views[0]?.type === 'map') no('starts with a map, so only looking at its picture would ask the map service'); dbs.add(p.title)
    }
  }
  assert.deepEqual(wrong, [])
})
test('there are many, and no two have the same name', () => { const n = [...all.map(e => e.name), ...[...fs.readFileSync(new URL('../src/Gallery.tsx', import.meta.url), 'utf8').matchAll(/^  \{ name: '([^']+)', shelf/gm)].map(m => m[1])].map(x => x.toLowerCase()), twice = n.filter((x, i) => n.indexOf(x) !== i); assert.deepEqual(twice, []); assert.ok(n.length > 499); console.log(`     ${n.length} templates`) })
