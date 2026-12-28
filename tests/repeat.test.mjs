// When a repeating item comes round again.
import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
globalThis.window ??= globalThis; globalThis.location ??= { href: 'http://x/', protocol: 'http:', hash: '', pathname: '/' }; globalThis.addEventListener ??= () => {}
const { outputFiles } = await build({ entryPoints: ['src/values.ts'], bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'silent' })
const { nextDay, isDay, onDay, showDate, spanOf, readDay, passes, readWhen, numeric, orderOf, dateBucket, regrouped, addDays, valueOf } = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'))
const cases = [
  ['the day after', '2026-12-31', { every: 'day', n: 1 }, '2026-12-01', '2027-01-01'], ['late, so after today', '2026-12-01', { every: 'week', n: 1 }, '2026-12-26', '2026-12-29'], ['Friday to Monday', '2026-12-25', { every: 'workday', n: 1 }, '2026-12-01', '2026-12-28'],
  ['the 31st in a short month', '2027-01-31', { every: 'month', n: 1 }, '2027-01-01', '2027-02-28'], ['and back to the 31st', '2027-02-28', { every: 'month', n: 1, day: 31 }, '2027-01-01', '2027-03-31'], ['a leap day, yearly', '2028-02-29', { every: 'month', n: 12, day: 29 }, '2028-01-01', '2029-02-28'], ['with a time', '2026-12-25T09:30', { every: 'week', n: 2 }, '2026-12-01', '2027-01-08'], ['done early', '2027-03-10', { every: 'week', n: 1 }, '2026-12-26', '2027-03-17']]
for (const [name, from, rule, today, want] of cases) test(name, () => assert.equal(nextDay(from, rule, today), want))
test('dates that run to another date', () => {
  const r = '2027-01-30T09:00/2027-02-02T17:30'
  assert.ok(isDay(r)); assert.ok(!isDay('2027-01-30/')); assert.equal(onDay('2027-03-01', r), '2027-03-01T09:00/2027-03-04T17:30'); assert.equal(onDay('2027-03-01', '2027-01-30T09:00'), '2027-03-01T09:00')
  assert.equal(spanOf('2027-01-02', '2027-01-01'), '2027-01-02'); assert.equal(spanOf('2027-01-02T10:00', '2027-01-02'), '2027-01-02T10:00/2027-01-02'); assert.equal(readDay('2027-01-02 → 2027-01-05'), '2027-01-02/2027-01-05'); assert.match(showDate('2027-01-02T09:00/2027-01-02T10:00'), /2.*→ \D*10:00/)
  const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }, db = { id: 'd', schema: { on: { id: 'on', name: 'On', type: 'date', order: 1 } } }, is = (a, b, op) => { const row = { id: 'r', parent: 'd', props: { on: day(a) + '/' + day(b) } }; return passes({ pages: { d: db, r: row }, people: {} }, db, row, [{ prop: 'on', op, value: 7 }]) }
  assert.ok(is(-2, 2, 'today')); assert.ok(!is(-2, 2, 'past')); assert.ok(is(-2, -1, 'past')); assert.ok(!is(-2, -1, 'next')); assert.ok(is(3, 20, 'next')); assert.ok(!is(1, 2, 'today'))
})
test('dates as people say them', () => {
  const at = new Date(2026, 11, 23, 15, 5) // a Wednesday
  for (const [t, want] of [['today', '2026-12-23'], ['tomorrow 9am', '2026-12-24T09:00'], ['tom', '2026-12-24'], ['friday at 14:30', '2026-12-25T14:30'], ['wed', '2026-12-30'], ['in 2 hours', '2026-12-23T17:05'], ['in an hour', '2026-12-23T16:05'], ['in 3 days', '2026-12-26'], ['5pm', '2026-12-23T17:00'], ['9am', '2026-12-24T09:00'], ['next week', '2026-12-30'], ['12am', '2026-12-24T00:00'], ['noon', '2026-12-24T12:00'], ['tonight', '2026-12-23T20:00'], ['2027-01-04 08:15', '2027-01-04T08:15'], ['lunch', undefined], ['25:00', undefined], ['13pm', undefined], ['', undefined]]) assert.equal(readWhen(t, at), want, t)
})
test('dates in numbers follow the chosen order', () => {
  const at = new Date(2026, 11, 23, 15, 5), y = new Date().getFullYear()
  for (const [t, order, want] of [['12/28/2026', 'mdy', '2026-12-28'], ['28/12/2026', 'dmy', '2026-12-28'], ['28.12.26', 'dmy', '2026-12-28'], ['2026/12/28', 'mdy', '2026-12-28'], ['2026-12-28', 'dmy', '2026-12-28'], ['3/4', 'mdy', `${y}-03-04`], ['3/4', 'dmy', `${y}-04-03`], ['12/28/2026 9am', 'mdy', '2026-12-28T09:00'], ['28/12/2026', 'mdy', undefined], ['2/30/2027', 'mdy', undefined], ['12', 'mdy', undefined], ['tomorrow', 'dmy', '2026-12-24']]) assert.equal(readWhen(t, at, order), want, `${t} as ${order}`)
  for (const o of ['mdy', 'dmy', 'ymd']) assert.equal(readWhen(numeric('2027-03-04', o), at, o), '2027-03-04')
  assert.equal(orderOf('dmy'), 'dmy'); assert.match(orderOf('full'), /^(mdy|dmy|ymd)$/); assert.equal(showDate('2027-03-04', 'dmy'), '04/03/2027'); assert.equal(showDate('2027-03-04/2027-03-06', 'mdy'), '03/04/2027 → 03/06/2027'); assert.equal(showDate(addDays(new Date().toLocaleDateString('sv'), 1), 'relative'), 'Tomorrow')
})
test('groups of dates', () => {
  const now = '2026-12-10', name = (d, by) => dateBucket(d, by, now).name
  assert.deepEqual(['2026-12-10', '2026-12-11', '2026-12-09', '2026-12-15', '2026-12-04', '2026-12-01', '2026-12-25'].map(d => name(d)), ['Today', 'Tomorrow', 'Yesterday', 'Next 7 days', 'Last 7 days', 'Earlier in December 2026', 'Later in December 2026'])
  assert.deepEqual([name('2026-12-13', 'week'), name('2026-12-14', 'week'), name('2027-02-03', 'month'), name('2027-02-03', 'year')], ['This week', 'Next week', 'February 2027', '2027'])
  for (let i = -60, last = ''; i < 80; i++) { const d = addDays(now, i), b = dateBucket(d, 'near', now); assert.ok(String(b.at) >= last, d); last = String(b.at); assert.equal(dateBucket(b.id, 'near', now).id, b.id, `${d} goes to ${b.id}`) }
})
test('moving between groups', () => {
  const p = (type, o = {}) => ({ id: 'x', name: 'X', type, order: 1, ...o })
  assert.deepEqual(regrouped(p('multi'), ['a', 'b'], 'c', 'a'), ['b', 'c']); assert.equal(regrouped(p('multi'), ['a'], '', 'a'), undefined); assert.deepEqual(regrouped(p('relation', { one: true }), ['a'], 'b', 'a'), ['b'])
  assert.equal(regrouped(p('date'), '2026-12-01T09:00', '2026-12-10', '2026-12-01'), '2026-12-10T09:00'); assert.equal(regrouped(p('number'), 5, '100', '0'), 100); assert.equal(regrouped(p('checkbox'), true, 'no', 'yes'), undefined)
})
test('a formula sees the end of a date', () => {
  const f = (id, formula) => ({ id, name: id, type: 'formula', order: 2, formula }), schema = { on: { id: 'on', name: 'On', type: 'date', order: 1 }, a: f('a', 'dateBetween(dateEnd({on}), {on}, "days")'), b: f('b', 'dateEnd({on})') }, s = v => { const r = { id: 'r', kind: 'row', parent: 'd', props: { on: v } }; return [{ pages: { d: { id: 'd', schema }, r }, people: {} }, r] }
  assert.equal(valueOf(...s('2027-01-30T09:00/2027-02-02T17:30'), schema.a), 3); assert.equal(valueOf(...s('2027-01-30'), schema.b), '2027-01-30')
})
