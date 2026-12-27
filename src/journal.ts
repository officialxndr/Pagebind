import type { Space } from './space'
import { idFrom, templatesOf } from './actions'
import { copyBody } from './templates'
import { addDays, iso } from './values'

/** Ids made from the space and the day, so two devices that start the same day offline end up with one page. */
const ids = (space: Space) => { const at = (s: string) => idFrom(`journal ${space.id} ${s}`); return { db: at('db'), date: at('date'), mood: at('mood'), cal: at('cal'), list: at('list'), row: (d: string) => at(d) } }
/** The page for a day, made if it is not there yet. */
export function journal(space: Space, n = 0): string {
  const k = ids(space), day = addDays(iso(), n), pages = () => space.snap.pages, row = k.row(day); space.quiet++
  try {
    if (!pages()[k.db]) space.add({ parent: null, kind: 'db', title: 'Journal', icon: '📓', schema: { [k.date]: { id: k.date, name: 'Date', type: 'date', order: 1 }, [k.mood]: { id: k.mood, name: 'Mood', type: 'select', order: 2, options: [['Great', 'green'], ['Good', 'blue'], ['Okay', 'gray'], ['Hard', 'amber']].map(([name, color]) => ({ id: idFrom(`journal ${space.id} ${name}`), name, color })) } }, views: { [k.cal]: { id: k.cal, name: 'Calendar', type: 'calendar', order: 1, date: k.date, open: 'page' }, [k.list]: { id: k.list, name: 'All days', type: 'list', order: 2, sorts: [{ prop: k.date, desc: true }], open: 'page' } } }, k.db)
    if (pages()[k.db].trashed) space.restore(k.db)
    if (!pages()[row]) {
      const t = templatesOf(space, k.db)[0]
      space.add({ parent: k.db, kind: 'row', title: new Date(day + 'T12:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), icon: t?.icon, props: { ...t?.props, [k.date]: day } }, row)
      if (t) void copyBody(space, t.id, row)
    } else if (pages()[row].trashed) space.restore(row)
  } finally { space.quiet-- }
  return row
}
