// Items that come back: finishing one makes the next, with its dates moved on.
import * as Y from 'yjs'
import { Repeat as Loop } from 'lucide-react'
import type { Page, Space } from './space'
import { idFrom } from './actions'
import { copyBody } from './templates'
import { addDays, dayOf, isDay, isDone, nextDay, onDay, propsOf, showDate, statusProp } from './values'
import { go, toast } from './ui'

type Rule = NonNullable<Page['repeat']>
const RULES: [string, Pick<Rule, 'every' | 'n'>][] = [['Every day', { every: 'day', n: 1 }], ['Every weekday', { every: 'workday', n: 1 }], ['Every week', { every: 'week', n: 1 }], ['Every 2 weeks', { every: 'week', n: 2 }], ['Every month', { every: 'month', n: 1 }], ['Every 3 months', { every: 'month', n: 3 }], ['Every year', { every: 'month', n: 12 }]]
/** Make the next one after this one was finished. Its id comes from this one, so two devices, or finishing twice, never make two. */
export function again(space: Space, row: Page, db: Page) {
  const r = row.repeat, was = r && row.props[r.prop]; if (!r || !isDay(was) || !isDone(db, row)) return
  const id = idFrom('repeat ' + row.id), st = statusProp(db)!, to = nextDay(dayOf(was), r), move = Math.round((Date.parse(to) - Date.parse(dayOf(was))) / 864e5); if (space.snap.pages[id]) return
  const props = { ...row.props }; for (const p of propsOf(db)) if (p.type === 'date' && isDay(props[p.id])) props[p.id] = onDay(addDays(dayOf(props[p.id]), move), props[p.id])
  const start = st.options?.find(o => !isDone(db, { ...row, props: { [st.id]: o.id } })); if (start) props[st.id] = start.id; else delete props[st.id]
  space.quiet++; try { space.edit(() => { space.add({ parent: db.id, kind: 'row', title: row.title, icon: row.icon, cover: row.cover, credit: row.credit, sub: row.sub, props, repeat: { ...r, day: r.day ?? Number(was.slice(8, 10)) } }, id); space.set(row.id, { repeat: undefined }) }) } finally { space.quiet-- }
  void copyBody(space, row.id, id).then(() => { const o = space.openPage(id), clear = (n: any) => { if (n instanceof Y.XmlElement && n.nodeName === 'checkListItem' && n.getAttribute('checked') as unknown) n.setAttribute('checked', false as any); if (!(n instanceof Y.XmlText)) n.toArray().forEach(clear) }; o.doc.transact(() => clear(o.doc.getXmlFragment('body'))); space.closePage(id) })
  toast(`Done. The next one is on ${showDate(to)}.`, { label: 'Open', run: () => go(space.id, id) })
}
/** On an item's own page, when its database has dates and a way to be done. */
export function Repeat({ space, row, db }: { space: Space; row: Page; db: Page }) {
  const dates = propsOf(db).filter(p => p.type === 'date'), r = row.repeat, on = dates.find(p => p.id === r?.prop) ?? dates.find(p => isDay(row.props[p.id])) ?? dates[0]
  if (!on || !statusProp(db) || space.readOnly && !r || !r && !isDay(row.props[on.id])) return null
  const at = RULES.findIndex(([, x]) => x.every === r?.every && x.n === r?.n)
  return <div><span className="prop-head"><Loop size={15} /><span className="clip">Repeat</span></span><select className="cell" aria-label="Repeat" disabled={space.readOnly || row.locked} value={r ? at : ''} onChange={e => space.set(row.id, { repeat: e.target.value === '' ? undefined : { prop: on.id, ...RULES[Number(e.target.value)][1], day: Number(String(row.props[on.id]).slice(8, 10)) } })}><option value="">Does not repeat</option>{RULES.map(([n], i) => <option key={n} value={i}>{n}{dates.length > 1 && r && i === at ? `, by ${on.name}` : ''}</option>)}</select></div>
}
