/**
 * A small formula language for databases, such as: if(prop("Cost") > 100, "Big", "Small")
 * It is parsed and walked here. Nothing is ever run as JavaScript.
 */
export type Val = number | string | boolean | null | Val[]
type Node =
  | { k: 'val'; v: Val } | { k: 'prop'; id: string } | { k: 'call'; name: string; args: Node[] }
  | { k: 'un'; op: string; a: Node } | { k: 'bin'; op: string; a: Node; b: Node } | { k: 'if'; c: Node; a: Node; b: Node }
export class FormulaError extends Error {}

const DAY = 86_400_000
const isBlank = (v: Val) => v === null || v === '' || (Array.isArray(v) && !v.length)
const truthy = (v: Val) => Array.isArray(v) ? v.length > 0 : !!v
const num = (v: Val): number => { if (Array.isArray(v)) return v.reduce<number>((a, x) => a + num(x), 0); const n = v === null || v === '' ? 0 : Number(v); if (Number.isNaN(n)) throw new FormulaError(`“${v}” is not a number.`); return n }
export const str = (v: Val): string => v === null ? '' : Array.isArray(v) ? v.map(str).join(', ') : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : typeof v === 'number' ? String(Math.round(v * 1e10) / 1e10) : v
const pad = (n: number, w = 2) => String(n).padStart(w, '0')
const iso = (t: number) => { const d = new Date(t); return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}` }
const date = (v: Val): number => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(str(v)); if (!m) throw new FormulaError(isBlank(v) ? 'A date is empty.' : `“${str(v)}” is not a date.`); return Date.UTC(+m[1], +m[2] - 1, +m[3]) }
const flat = (a: Val[]) => a.flatMap(v => Array.isArray(v) ? v : [v]).filter(v => !isBlank(v))
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
const shift = (v: Val, n: number, unit: string) => {
  const t = date(v), u = unit.replace(/s$/, '')
  if (u === 'day' || u === 'week') return iso(t + n * (u === 'week' ? 7 : 1) * DAY)
  if (u !== 'month' && u !== 'year') throw new FormulaError('Use "days", "weeks", "months" or "years".')
  const d = new Date(t), day = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n * (u === 'year' ? 12 : 1))
  d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate())); return iso(+d)
}

/** name: [fewest arguments, most arguments, what it does] */
const F: Record<string, [number, number, (...a: Val[]) => Val]> = {
  round: [1, 2, (a, d = 0) => { const p = 10 ** num(d); return Math.round((num(a) + Number.EPSILON) * p) / p }],
  floor: [1, 1, a => Math.floor(num(a))], ceil: [1, 1, a => Math.ceil(num(a))], abs: [1, 1, a => Math.abs(num(a))], sqrt: [1, 1, a => { const n = num(a); if (n < 0) throw new FormulaError('Cannot take the square root of a negative number.'); return Math.sqrt(n) }],
  min: [1, 99, (...a) => { const l = flat(a).map(num); return l.length ? Math.min(...l) : null }], max: [1, 99, (...a) => { const l = flat(a).map(num); return l.length ? Math.max(...l) : null }],
  sum: [1, 99, (...a) => flat(a).reduce<number>((t, v) => t + num(v), 0)], average: [1, 99, (...a) => { const l = flat(a); return l.length ? l.reduce<number>((t, v) => t + num(v), 0) / l.length : null }],
  length: [1, 1, a => Array.isArray(a) ? a.length : str(a).length], concat: [1, 99, (...a) => a.map(str).join('')], join: [2, 2, (a, s) => (Array.isArray(a) ? a : [a]).map(str).join(str(s))],
  upper: [1, 1, a => str(a).toUpperCase()], lower: [1, 1, a => str(a).toLowerCase()], contains: [2, 2, (a, b) => Array.isArray(a) ? a.map(str).includes(str(b)) : str(a).toLowerCase().includes(str(b).toLowerCase())],
  replace: [3, 3, (a, b, c) => str(a).split(str(b)).join(str(c))], empty: [1, 1, a => isBlank(a)], number: [1, 1, a => num(a)], text: [1, 1, a => str(a)],
  today: [0, 0, today], dateend: [1, 1, d => d], dateadd: [2, 3, (d, n, u = 'days') => shift(d, num(n), str(u))], datebetween: [2, 3, (a, b, u = 'days') => { const n = (date(a) - date(b)) / DAY, k = str(u).replace(/s$/, ''); if (k === 'day') return n; if (k === 'week') return Math.trunc(n / 7); if (k === 'month' || k === 'year') { const x = new Date(date(a)), y = new Date(date(b)); let m = (x.getUTCFullYear() - y.getUTCFullYear()) * 12 + x.getUTCMonth() - y.getUTCMonth(); if (m > 0 && x.getUTCDate() < y.getUTCDate()) m--; if (m < 0 && x.getUTCDate() > y.getUTCDate()) m++; return k === 'year' ? Math.trunc(m / 12) : m } throw new FormulaError('Use "days", "weeks", "months" or "years".') }],
  year: [1, 1, d => new Date(date(d)).getUTCFullYear()], month: [1, 1, d => new Date(date(d)).getUTCMonth() + 1], day: [1, 1, d => new Date(date(d)).getUTCDate()], weekday: [1, 1, d => (new Date(date(d)).getUTCDay() + 6) % 7 + 1],
}
export const FUNCTIONS = ['if(test, yes, no)', 'round(number, places)', 'sum(…)', 'average(…)', 'min(…)', 'max(…)', 'empty(value)', 'contains(text, part)', 'concat(…)', 'length(text)', 'today()', 'dateAdd(date, 7, "days")', 'dateBetween(later, earlier, "days")', 'dateEnd(date)', 'year(date)', 'month(date)', 'weekday(date)']

type Tok = { t: 'num' | 'str' | 'id' | 'op' | 'prop' | 'end'; v: string; at: number }
function lex(s: string): Tok[] {
  const out: Tok[] = []; let i = 0
  while (i < s.length) {
    const r = s.slice(i), at = i; let m
    if ((m = /^\s+/.exec(r))) { i += m[0].length; continue }
    if ((m = /^\{(\w+)\}/.exec(r))) out.push({ t: 'prop', v: m[1], at })
    else if ((m = /^(\d+\.?\d*|\.\d+)/.exec(r))) out.push({ t: 'num', v: m[0], at })
    else if ((m = /^"((?:[^"\\]|\\.)*)"/.exec(r)) || (m = /^'((?:[^'\\]|\\.)*)'/.exec(r))) out.push({ t: 'str', v: m[1].replace(/\\(.)/g, '$1'), at })
    else if ((m = /^[A-Za-z_]\w*/.exec(r))) out.push({ t: 'id', v: m[0], at })
    else if ((m = /^(==|!=|>=|<=|&&|\|\||[-+*/%^()<>,?:!=])/.exec(r))) out.push({ t: 'op', v: m[0], at })
    else throw new FormulaError(`Did not expect “${s[i]}”.`)
    i += m[0].length
  }
  return [...out, { t: 'end', v: '', at: i }]
}
const LEVEL: Record<string, number> = { or: 1, '||': 1, and: 2, '&&': 2, '==': 3, '=': 3, '!=': 3, '>': 4, '<': 4, '>=': 4, '<=': 4, '+': 5, '-': 5, '*': 6, '/': 6, '%': 6, '^': 8 }
export function parse(src: string): Node {
  const ts = lex(src); let p = 0, depth = 0
  const is = (v: string) => (ts[p].t === 'op' || ts[p].t === 'id') && ts[p].v.toLowerCase() === v
  const need = (v: string) => { if (!is(v)) throw new FormulaError(ts[p].t === 'end' ? `Missing “${v}” at the end.` : `Expected “${v}” before “${ts[p].v}”.`); p++ }
  const expr = (min = 0): Node => {
    if (++depth > 200) throw new FormulaError('This formula is nested too deeply.')
    let a = unary()
    for (;;) {
      const op = ts[p].t === 'op' || ts[p].t === 'id' ? ts[p].v.toLowerCase() : '', l = LEVEL[op]
      if (!l || l < min) break
      p++; a = { k: 'bin', op, a, b: expr(op === '^' ? l : l + 1) }
    }
    if (min === 0 && is('?')) { p++; const x = expr(); need(':'); a = { k: 'if', c: a, a: x, b: expr() } }
    depth--; return a
  }
  const unary = (): Node => { if (is('-') || is('!') || is('not')) { const op = ts[p++].v === '-' ? '-' : '!'; return { k: 'un', op, a: expr(op === '-' ? 7 : 3) } } return atom() }
  const atom = (): Node => {
    const t = ts[p++]
    if (t.t === 'num') return { k: 'val', v: Number(t.v) }
    if (t.t === 'str') return { k: 'val', v: t.v }
    if (t.t === 'prop') return { k: 'prop', id: t.v }
    if (t.t === 'op' && t.v === '(') { const e = expr(); need(')'); return e }
    if (t.t === 'id') {
      const n = t.v.toLowerCase()
      if (n === 'true' || n === 'false') return { k: 'val', v: n === 'true' }
      if (!is('(')) throw new FormulaError(`“${t.v}” is not known. To use a property, write prop("${t.v}").`)
      p++; const args: Node[] = []
      if (!is(')')) for (;;) { args.push(expr()); if (!is(',')) break; p++ }
      need(')')
      if (n === 'if') { if (args.length < 2 || args.length > 3) throw new FormulaError('if() needs a test, then one or two results.'); return { k: 'if', c: args[0], a: args[1], b: args[2] ?? { k: 'val', v: null } } }
      if (n === 'prop') throw new FormulaError(args[0]?.k === 'val' ? `There is no property called “${str(args[0].v)}”.` : 'Write the property name in quotes, like prop("Cost").')
      const f = Object.hasOwn(F, n) ? F[n] : undefined
      if (!f) throw new FormulaError(`There is no function called ${t.v}().`)
      if (args.length < f[0] || args.length > f[1]) throw new FormulaError(`${t.v}() needs ${f[0] === f[1] ? f[0] : `${f[0]} or more`} ${f[0] === 1 && f[1] === 1 ? 'value' : 'values'}.`)
      return { k: 'call', name: n, args }
    }
    throw new FormulaError(t.t === 'end' ? 'The formula stops too early.' : `Did not expect “${t.v}” here.`)
  }
  if (ts.length === 1) throw new FormulaError('The formula is empty.')
  const out = expr(); if (ts[p].t !== 'end') throw new FormulaError(`Did not expect “${ts[p].v}” here.`)
  return out
}
export function run(n: Node, prop: (id: string, end?: boolean) => Val): Val {
  const go = (n: Node): Val => {
    switch (n.k) {
      case 'val': return n.v
      case 'prop': return prop(n.id)
      case 'if': return truthy(go(n.c)) ? go(n.a) : go(n.b)
      case 'un': return n.op === '-' ? -num(go(n.a)) : !truthy(go(n.a))
      case 'call': if (n.name === 'dateend' && n.args[0].k === 'prop') return prop(n.args[0].id, true); return F[n.name][2](...n.args.map(go))
      case 'bin': {
        if (n.op === 'and' || n.op === '&&') return truthy(go(n.a)) && truthy(go(n.b))
        if (n.op === 'or' || n.op === '||') return truthy(go(n.a)) || truthy(go(n.b))
        const a = go(n.a), b = go(n.b)
        switch (n.op) {
          case '+': return typeof a === 'string' || typeof b === 'string' ? str(a) + str(b) : num(a) + num(b)
          case '-': return num(a) - num(b)
          case '*': return num(a) * num(b)
          case '/': case '%': if (num(b) === 0) throw new FormulaError('Cannot divide by zero.'); return n.op === '/' ? num(a) / num(b) : num(a) % num(b)
          case '^': return num(a) ** num(b)
          case '==': case '=': return isBlank(a) && isBlank(b) || str(a) === str(b)
          case '!=': return !(isBlank(a) && isBlank(b)) && str(a) !== str(b)
        }
        const nums = typeof a !== 'string' && typeof b !== 'string', x = nums ? num(a) : str(a), y = nums ? num(b) : str(b)
        return n.op === '>' ? x > y : n.op === '<' ? x < y : n.op === '>=' ? x >= y : x <= y
      }
    }
  }
  return go(n)
}
/** Formulas are stored with property ids, so renaming a property never breaks one. */
export const toIds = (src: string, props: { id: string; name: string }[]) => src.replace(/\bprop\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')\s*\)/gi, (all, a, b) => { const n = (a ?? b).replace(/\\(.)/g, '$1').toLowerCase(), p = props.find(p => p.name.toLowerCase() === n); return p ? `{${p.id}}` : all })
export const toNames = (src: string, props: { id: string; name: string }[]) => src.replace(/\{(\w+)\}/g, (_, id) => `prop("${(props.find(p => p.id === id)?.name ?? 'deleted property').replace(/["\\]/g, '\\$&')}")`)
