import test from 'node:test'
import assert from 'node:assert/strict'
import { parse, run, toIds, toNames } from '../src/formula.ts'
const P = { cost: 120, name: 'Roof', due: '2027-01-31', none: null, tags: ['a', 'b'] }, f = s => run(parse(s), id => P[id])
const cases = [['1+2*3', 7], ['(1+2)*3', 9], ['2^3^2', 512], ['-2^2', -4], ['10-3-2', 5], ['7%4', 3], ['if({cost}>100,"Big","Small")', 'Big'], ['{cost} > 200 ? 1 : {cost} == 120 ? 2 : 3', 2],
  ['"a"+1', 'a1'], ['0.1+0.2 == 0.3', true], ['not true or true', true], ['not (true or true)', false], ['!empty({none})', false], ['{none}+5', 5], ['round(2.345,2)', 2.35], ['sum(1,2,{none})', 3], ['average()', 'ERR'], ['1/0', 'ERR'],
  ['dateAdd({due},1,"month")', '2027-02-28'], ['dateAdd("2026-12-31",1,"days")', '2027-01-01'], ['dateBetween({due},"2027-01-01","days")', 30], ['dateBetween("2027-03-30","2027-01-31","months")', 1], ['month({due})', 1], ['weekday("2026-12-26")', 6], ['{due} > "2026-12-01"', true],
  ['contains({tags},"b")', true], ['length({tags})', 2], ['Cost', 'ERR'], ['1 +', 'ERR'], ['foo(1)', 'ERR'], ['constructor(1)', 'ERR'], ['"unclosed', 'ERR'], ['1 2', 'ERR'], ['number("abc")', 'ERR'], ['', 'ERR']]
for (const [s, want] of cases) test(s || '(empty)', () => want === 'ERR' ? assert.throws(() => f(s), /./) : assert.deepEqual(f(s), want))
test('property names survive renaming', () => { const ids = toIds('prop("My \\"Cost\\"") * 2', [{ id: 'x1', name: 'my "cost"' }]); assert.equal(ids, '{x1} * 2'); assert.equal(toNames(ids, [{ id: 'x1', name: 'Price' }]), 'prop("Price") * 2') })
