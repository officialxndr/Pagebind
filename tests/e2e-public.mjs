// Public links and forms, as a visitor without an account: node tests/e2e-public.mjs [folder for screenshots]
import assert from 'node:assert/strict'
import { kit, PNG } from './kit.mjs'
import { helpers } from './helpers.mjs'
const K = await kit(18998), { U, device, shot, step, finish } = K
const { pc, pop, btn, slash, newPage, row, addProp, closePops, cell, addView, poll } = await helpers(K)
const editor = pc.locator('.main .page > .col .bn-editor').first(), menu = async n => { await pc.locator('.main').getByTitle('Page options').first().click(); await btn(n, pop()).click() }, guest = () => device({ viewport: { width: 1100, height: 800 } })
const make = async () => { await btn('Make a public link').click(); const l = await pc.getByLabel('Public link').inputValue(); assert.match(l, /\?p=[\w-]{32}$/); return l }
const get = async (l, more = '') => { const r = await fetch(`${U}api/pub/${l.split('?p=')[1]}${more}`); return [r.status, r.headers.get('content-type')?.includes('json') ? await r.json() : null] }
let link, secret, form, v

await step('share a page with what is inside it', async () => {
  await newPage('Page', 'Secret'); await editor.click(); await pc.keyboard.type('Nobody may read this'); secret = pc.url().split('/').pop()
  await newPage('Page', 'Trip'); await editor.click(); await pc.keyboard.type('Pack [[Secret'); await pc.getByRole('option', { name: 'Secret', exact: true }).click(); await pc.keyboard.type('bags'); await pc.keyboard.press('Enter'); await slash('database', 'Database'); await editor.locator('.grid').waitFor(); await row('Tickets'); await row('Hotel')
  await cell('Tickets', 0).hover(); await btn('Open', cell('Tickets', 0)).click(); await pc.locator('.peek .bn-editor').click(); await pc.keyboard.type('Window seats'); await pc.waitForTimeout(1800); await pc.locator('.peek').getByLabel('Close', { exact: true }).click()
  await menu('Share with a link'); link = await make(); await shot(pc, 'share'); await pc.keyboard.press('Escape')
})
await step('a visitor reads it, and only it', async () => {
  v = await guest(); await v.goto(link); await v.locator('.title', { hasText: 'Trip' }).waitFor(); await v.getByText('bags').waitFor(); await v.getByText('A page that is not shared').waitFor(); await v.locator('.grid', { hasText: 'Hotel' }).or(v.locator('.grid input[value="Hotel"]')).first().waitFor(); await shot(v, 'public'); assert.equal(await v.locator('[contenteditable=true]').count(), 0); assert.equal(await v.locator('.side').count(), 0)
  await v.locator('.grid').getByText('Tickets').click(); await v.getByText('Window seats').waitFor(); await shot(v, 'public-row'); await v.goBack(); await v.getByText('bags').waitFor()
  const [s, d] = await get(link); assert.equal(s, 200); const raw = Buffer.from(d.space, 'base64').toString('latin1'); assert.ok(raw.includes('Trip')); assert.ok(!raw.includes('Secret')); assert.ok(!raw.includes(secret)); assert.equal((await get(link, '/text/' + secret))[0], 404); assert.equal((await get(link, '/files/aaaaaaaaaaaa'))[0], 404)
  assert.deepEqual(await v.evaluate(async () => [localStorage.getItem('homeleaf'), (await indexedDB.databases()).map(d => d.name).join()]), [null, ''])
})
await step('changes show up, and stopping closes the door', async () => {
  await editor.getByText('bags').click({ position: { x: 3, y: 10 } }); await pc.keyboard.press('End'); await pc.keyboard.type(' and hats'); await pc.waitForTimeout(3500); await v.reload(); await v.getByText('bags and hats').waitFor(); await menu('Share with a link'); assert.equal(await pc.getByLabel('Public link').inputValue(), link); await btn('Stop sharing').click(); await btn('Make a public link').waitFor(); await pc.keyboard.press('Escape'); await v.reload(); await v.getByText('Nothing to see here').waitFor(); assert.equal((await get(link))[0], 404)
})
await step('a form anyone can fill in', async () => {
  await newPage('Database', 'Guests'); await addProp('Email', 'Mail'); await closePops(); await addProp('Number', 'Seats'); await closePops(); await addProp('Checkbox', 'Vegetarian'); await closePops(); await addView('Form'); await btn('Edit form').click(); await pop().locator('.pick', { hasText: 'Mail' }).getByText('Required').click(); await btn('Share this form with a link', pop()).click(); form = await make(); await pc.keyboard.press('Escape')
  await v.goto(form); await v.getByRole('heading', { name: 'Guests' }).waitFor(); assert.equal(await v.getByText('Who').count(), 0); await v.getByLabel('Name', { exact: true }).fill('Dana <b>'); await v.getByLabel(/^Mail/).fill('dana@example.org'); await v.getByLabel('Seats').fill('3'); await v.getByLabel('Vegetarian').check(); await v.getByLabel('Status').selectOption({ label: 'To do' }); await shot(v, 'public-form'); await btn('Send', v).click(); await v.getByText('Thank you').waitFor(); await shot(v, 'thanks')
  await btn('Table', pc.locator('.tabs')).click(); await cell('Dana <b>', 0).waitFor(); assert.equal(await cell('Dana <b>', 4).locator('input').inputValue(), 'dana@example.org'); assert.equal(await cell('Dana <b>', 5).locator('input').inputValue(), '3'); await shot(pc, 'answers')
  const post = async b => { const r = await fetch(`${U}api/pub/${form.split('?p=')[1]}`, { method: 'POST', body: JSON.stringify(b) }); return [r.status, (await r.json()).error ?? ''] }; assert.match((await post({ title: 'x' }))[1], /Mail/); assert.equal((await post({ title: '' }))[0], 400); const [, f] = await get(form), mail = f.fields.find(x => x.name === 'Mail').id; assert.equal((await post({ title: 'Bot', website: 'x', props: { [mail]: 'a@b.co' } }))[0], 200); assert.match((await post({ title: 'x', props: { [mail]: 'nope' } }))[1], /Mail/)
  let last; for (let i = 0; i < 20; i++) last = (await post({ title: 'x' }))[0]; assert.equal(last, 429); await pc.waitForTimeout(200); await poll(() => pc.locator('.grid tbody tr[data-row]').count(), 1)
})
await step('the list of public links, and a phone', async () => {
  await pc.keyboard.press('Control+,'); await btn('People').click(); await pc.getByRole('heading', { name: 'Public links' }).waitFor(); await shot(pc, 'public-links'); await pc.locator('.rows > div', { hasText: 'Guests' }).last().getByText('Stop sharing').click(); await poll(() => pc.getByRole('heading', { name: 'Public links' }).count(), 0); await v.goto(form); await v.reload(); await v.getByText('Nothing to see here').waitFor(); await pc.keyboard.press('Escape')
  await pc.locator('.tree a', { hasText: 'Trip' }).click(); await pc.locator('.title').waitFor(); await menu('Share with a link'); link = await make(); const ph = await device({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true }); await ph.goto(link); await ph.getByText('bags and hats').waitFor(); await ph.waitForTimeout(500); await shot(ph, 'public-phone'); assert.ok(await ph.evaluate(() => document.documentElement.scrollWidth) <= 390)
})
void PNG
await finish()
