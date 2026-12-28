// Takes the pictures in docs/images from a made-up workspace: npm run build, then node scripts/screenshots.mjs
import { chromium } from 'playwright-core'
import { fork } from 'node:child_process'
import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const PORT = 18777, U = `http://localhost:${PORT}/`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pagebind-shots-')), out = 'docs/images'
const day = n => { const t = new Date(); t.setDate(t.getDate() + n); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}` }, flat = d => d.replaceAll('-', '')

// A calendar from elsewhere, for the server to read.
const events = [['Swimming lessons', -12, 17, 18], ['Swimming lessons', -5, 17, 18], ['Swimming lessons', 2, 17, 18], ['Dentist', -4, 10, 11], ['Lunch with Sam', -2, 12, 13], ['Book club', -9, 19, 21], ['Vet, for Biscuit', -17, 15, 16], ['Dinner at Priya’s', 1, 19, 22], ['Parents’ evening', -19, 18, 19], ['Haircut', -13, 9, 10]]
const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//demo//EN', 'X-WR-CALNAME:Family', ...events.flatMap(([n, d, a, b], i) => ['BEGIN:VEVENT', `UID:e${i}@demo`, 'DTSTAMP:20260101T000000Z', `DTSTART:${flat(day(d))}T${String(a).padStart(2, '0')}0000`, `DTEND:${flat(day(d))}T${b}0000`, `SUMMARY:${n}`, 'END:VEVENT']), 'END:VCALENDAR', ''].join('\r\n')
const feed = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/calendar' }); r.end(ics) }); await new Promise(r => feed.listen(PORT + 1, '127.0.0.1', r))
const srv = fork('dist/server/server.mjs', { env: { ...process.env, PORT, PAGEBIND_DATA: dir, PAGEBIND_PREVIEW_PRIVATE: '1' }, silent: true }); srv.stderr.on('data', d => console.log('SERVER', String(d)))
for (let i = 0; i < 80; i++) { try { await fetch(U + 'api/info'); break } catch { await new Promise(r => setTimeout(r, 50)) } }

const b = await chromium.launch({ channel: process.env.CHANNEL ?? 'chrome' }), pc = await (await b.newContext({ viewport: { width: 1360, height: 850 }, deviceScaleFactor: 1.5, colorScheme: 'light' })).newPage(); pc.setDefaultTimeout(8000)
const btn = (n, o = pc) => o.getByRole('button', { name: n, exact: typeof n === 'string' }), pop = () => pc.locator('.pop').last(), wait = ms => pc.waitForTimeout(ms), node = n => pc.locator('.tree .node', { hasText: n }).first()
const shot = async n => { await pc.mouse.move(1355, 845); await pc.evaluate(() => document.activeElement?.blur()); await pc.locator('.toast').first().waitFor({ state: 'hidden', timeout: 12_000 }).catch(() => {}); await wait(400); await pc.screenshot({ path: `${out}/${n}.png` }); console.log('took', n) }
let code = 0
try {
  await pc.goto(U); await pc.getByLabel('Your name').fill('Robin'); await pc.getByLabel('Username').fill('robin'); await pc.getByLabel(/Password/).fill('correct horse'); await btn('Create account').click(); await pc.getByText('Synced').waitFor()
  const token = (await pc.evaluate(() => JSON.parse(localStorage.getItem('homeleaf')))).server.token
  const api = async (m, p, t, body) => { const r = await fetch(U + 'api/' + p, { method: m, headers: { authorization: 'Bearer ' + t }, body: body && JSON.stringify(body) }), j = await r.json().catch(() => null); if (!r.ok) throw new Error(p + ': ' + JSON.stringify(j)); return j }
  const { key } = await api('POST', 'keys', token, { name: 'Demo', write: true, space: '' })
  const use = async (name, args) => { const r = (await api('POST', 'mcp', key, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result; if (r.isError) throw new Error(name + ': ' + r.content[0].text); return r.content[0].text }, idOf = t => /id (\w+)/.exec(t)[1]
  const add = (parent, title, properties, more = {}) => use('create_page', { parent, title, properties, ...more }).then(idOf)
  const here = () => /\/(\w+)(?:\/v-\w+)?$/.exec(new URL(pc.url()).hash)[1], find = async n => { await node(n).locator('a').click(); await wait(350); return here() }
  const template = async n => { await btn(/^Templates/).first().click(); const d = pc.locator('dialog'); await btn('Ready-made', d).click().catch(() => {}); await d.getByRole('button', { name: 'Use ' + n }).click(); await d.waitFor({ state: 'hidden' }); await wait(500); return here() }
  const drop = async n => { const found = await use('search', { query: n }); for (const m of found.matchAll(/id (\w+)/g)) { await use('move_to_trash', { page: m[1] }); break } }

  // ---- a workspace someone might really have
  const recipes = await template('Recipe box'); const R = [['Lemon drizzle cake', '🍋', 'Dessert', 60, 8, []], ['Pancakes', '🥞', 'Breakfast', 20, 4, ['Quick', 'Vegetarian']], ['Veggie chilli', '🌶️', 'Main', 45, 6, ['Vegetarian', 'Freezes well']], ['Roast potatoes', '🥔', 'Side', 70, 6, ['Vegetarian']], ['Pad thai', '🍜', 'Main', 25, 2, ['Quick']], ['Granola', '🥣', 'Breakfast', 40, 10, ['Vegetarian']], ['Apple crumble', '🍎', 'Dessert', 55, 6, ['Freezes well']]]
  for (const [t, icon, Type, Minutes, Serves, Tags] of R) await add(recipes, t, { Type, Minutes, Serves, Tags }, { icon, text: '## Ingredients\n\n- [ ] See the card in the kitchen\n\n## Method\n\n1. Heat the oven.\n2. Mix, taste and mix again.' })
  const budget = await template('Budget'); for (const [t, Amount, Category, d] of [['Weekly shop', 96, 'Food', -9], ['Weekly shop', 88, 'Food', -16], ['Electricity', 74, 'Home', -14], ['Paint and brushes', 58, 'Home', -6], ['Concert tickets', 90, 'Fun', -11], ['Bakery', 14, 'Food', -1], ['Coach to the coast', 38, 'Travel', -20], ['Running shoes', 85, 'Health', -7]]) await add(budget, t, { Amount, Kind: 'Spending', Category, Date: day(d) })

  const page = await template('Project tracker'); await node('Project tracker').hover(); await use('update_page', { page, title: 'Garden studio', icon: '🏡' }); await drop('Example project'); await wait(300)
  const inside = await use('list_pages', { parent: page }), dbId = n => new RegExp(`${n}[^\\n]*?id (\\w+)`).exec(inside)?.[1] ?? /./.exec(''), projects = dbId('Projects'), tasks = dbId('Tasks')
  const P = {}; for (const [t, icon, Status] of [['Groundwork', '🧱', 'Done'], ['Walls and roof', '🪚', 'Active'], ['Power and light', '💡', 'Active'], ['Finishing touches', '🎨', 'Planned']]) P[t] = await add(projects, t, { Status, Lead: 'me' }, { icon })
  for (const n of ['Agree on the goal', 'Make a plan', 'Start building']) await drop(n)
  for (const [t, p, Status, a, z, Priority] of [['Sketch the layout', 'Groundwork', 'Done', -20, -17, 'High'], ['Pour the slab', 'Groundwork', 'Done', -16, -13, 'High'], ['Order the timber', 'Walls and roof', 'Done', -13, -11, 'Normal'], ['Frame the walls', 'Walls and roof', 'In progress', -4, 1, 'High'], ['Fit the roof', 'Walls and roof', 'To do', 2, 5, 'High'], ['Hang the door', 'Walls and roof', 'To do', 5, 7, 'Normal'], ['Run the cable', 'Power and light', 'In progress', -1, 2, 'Normal'], ['Choose the lamps', 'Power and light', 'To do', 3, 4, 'Low'], ['Get it signed off', 'Power and light', 'To do', 8, 9, 'High'], ['Pick a paint colour', 'Finishing touches', 'In progress', -2, 0, 'Low'], ['Build the desk', 'Finishing touches', 'To do', 9, 12, 'Normal']]) await add(tasks, t, { Status, Start: day(a), Due: day(z), Priority, Project: [P[p]], Who: 'me' })

  const plan = idOf(await use('create_page', { title: 'Weekend by the sea', icon: '⛵', text: 'Two nights in a small place above the harbour. Leave on Friday after lunch.\n\n## Before we go\n\n- [x] Book the room\n- [x] Ask Priya to feed Biscuit\n- [ ] Check the tide times\n- [ ] Pack the good raincoats\n\n> The path to the lighthouse is only open at low tide.\n\n## Costs so far\n\n| What | Who paid | Amount |\n| --- | --- | --- |\n| Room | Robin | 180 |\n| Train | Sam | 64 |\n| Boat trip | Robin | 45 |\n\n## Ideas\n\n1. Walk to the lighthouse\n2. Fish and chips on the wall\n3. The little museum, if it rains\n\n' }))

  // ---- pictures
  for (const [n, c, icon, word] of [['Side projects', 'Violet', '🚀', 'rocket'], ['Allotment', 'Green', '🥕', 'carrot']]) {
    await pc.getByTitle('Switch space').click(); await btn('New space', pop()).click(); await pc.locator('.switch-btn', { hasText: 'New space' }).waitFor(); await pc.getByTitle('Switch space').click(); await pop().getByLabel('Space name').fill(n); await btn(c, pop()).click(); await btn('Space settings', pop()).click(); await btn('Add an icon', pc.locator('dialog')).click(); await pop().getByLabel('Find an emoji').fill(word); await btn(icon, pop()).first().click(); await pc.keyboard.press('Escape'); await wait(200); await pc.getByTitle('Switch space').click(); await pop().locator('.item', { hasText: 'Home' }).click(); await node('Garden studio').waitFor()
  }
  await pc.reload(); await pc.getByText('Synced').waitFor(); await node('Welcome').waitFor()
  await find('Garden studio'); await pc.locator('.embed .grid').first().waitFor(); await wait(700); await shot('project')
  const base = pc.url().replace(/\/\w+$/, '/'); await pc.goto(base + tasks); await pc.locator('.board .card').first().waitFor(); await shot('board'); await btn('Timeline', pc.locator('.db .tabs')).click(); await wait(500); await shot('timeline')
  await find('Weekend by the sea'); await btn('Add cover').click(); await wait(300); await pc.screenshot({ path: (process.argv[2] ?? os.tmpdir()) + '/cover-pick.png' }); await pc.locator('dialog, .pop').last().locator('button:has(.cover), button:has(svg.cover), .covers button').nth(3).click({ timeout: 1500 }).catch(e => console.log('no cover')); await pc.keyboard.press('Escape'); await wait(300); await shot('page')
  await pc.goto(base + recipes); await pc.locator('.gallery .card').first().waitFor(); await shot('gallery')
  await pc.goto(base + budget); await btn('Overview', pc.locator('.db .tabs')).click(); await wait(800); await shot('dashboard')
  await pc.goto(base + tasks); await pc.getByTitle('View settings').click(); await shot('view-settings'); await btn(/^Show in calendar/, pop()).click(); await pop().getByLabel(/^Show Tasks/).check(); for (let i = 0; i < 4 && await pc.locator('.pop').count(); i++) await pc.keyboard.press('Escape')
  await api('POST', 'calendars/link', token, { url: `http://127.0.0.1:${PORT + 1}/family.ics` }); const [fam] = (await api('GET', 'calendars', token)).list; await api('PUT', 'calendars/' + fam.id, token, { name: 'Family', color: 'green' }).catch(e => console.log(e.message)); await btn('Calendar', pc.locator('.side-top')).click(); await pc.locator('.agenda .event', { hasText: 'Dentist' }).first().waitFor(); await shot('calendar')
  await btn('Home', pc.locator('.side-top')).click(); await wait(600); await shot('home')
  await btn(/^Templates/).first().click(); await btn('Ready-made', pc.locator('dialog')).click().catch(() => {}); for (let i = 0; i < 80 && await pc.locator('.tshot .page').count() < 14; i++) await wait(100); await wait(300); await shot('templates'); await pc.keyboard.press('Escape')
  await btn(/^Settings/).first().click(); await btn('Appearance', pc.locator('dialog')).click(); await wait(300); await shot('appearance'); await btn('Spaces', pc.locator('dialog nav')).click(); await wait(200); await shot('spaces'); await pc.keyboard.press('Escape')
  await pc.evaluate(() => localStorage.setItem('homeleaf-look', '{"theme":"dark","night":"black","accent":"#7a45d1"}')); await pc.goto(base + tasks); await pc.reload(); await btn('Board', pc.locator('.db .tabs')).click(); await pc.locator('.board .card').first().waitFor(); await shot('dark')
  await pc.evaluate(() => localStorage.removeItem('homeleaf-look')); await pc.setViewportSize({ width: 390, height: 780 }); await pc.goto(base + plan); await pc.reload(); await pc.locator('.bn-editor').waitFor(); await wait(400); await shot('phone')
} catch (e) { console.log(e.message.slice(0, 1200), e.stack.match(/screenshots.mjs:\d+/)?.[0]); await pc.screenshot({ path: path.join(process.argv[2] ?? os.tmpdir(), 'fail.png') }); code = 1 }
await b.close(); feed.close(); feed.closeAllConnections(); await new Promise(r => { srv.once('exit', r); srv.send('stop') }); fs.rmSync(dir, { recursive: true, force: true }); process.exit(code)
