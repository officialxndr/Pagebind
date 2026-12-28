// Keys for AI assistants, and what an assistant writes, seen in the app: node tests/e2e-ai.mjs [folder for screenshots]
import assert from 'node:assert/strict'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { kit } from './kit.mjs'
import { helpers } from './helpers.mjs'
const K = await kit(18989), { U, device, shot, step, finish } = K
const { pc, btn, poll } = await helpers(K)
const editor = pc.locator('.main .page > .col .bn-editor').first(), dlg = pc.locator('dialog'); let use, page
await step('make a key in settings', async () => {
  await pc.keyboard.press('Control+,'); await btn('Connections', dlg).click(); await dlg.getByLabel('Name of the assistant').fill('Test helper'); await dlg.getByLabel('What it may do').selectOption('yes'); await shot(pc, 'ai-form'); await btn('Make a key', dlg).click()
  const key = await dlg.getByLabel('Key', { exact: true }).inputValue(), url = await dlg.getByLabel('Address', { exact: true }).inputValue(); assert.match(key, /^hlk_/); assert.equal(url, U + 'api/mcp'); assert.ok((await dlg.getByLabel('Command for Claude Code', { exact: true }).inputValue()).includes(key)); await dlg.getByText('Your new key').scrollIntoViewIfNeeded(); await shot(pc, 'ai-key'); await btn('Done', dlg).click(); await dlg.getByText('Test helper').waitFor(); assert.ok(!(await pc.content()).includes(key))
  await btn('Sync', dlg).click(); await dlg.getByText('nothing crosses the network').waitFor(); await shot(pc, 'ai-sync'); await pc.keyboard.press('Escape')
  const c = new Client({ name: 't', version: '1' }); await c.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: { Authorization: 'Bearer ' + key } } })); use = async (name, args) => { const r = await c.callTool({ name, arguments: args }); assert.ok(!r.isError, r.content[0].text); return r.content[0].text }
})
await step('a page an assistant makes shows up by itself, and reads well', async () => {
  const text = '## Packing\n\nTake the **red** bag and `cable`, see [site](https://example.org/).\n\n- Clothes\n  - Socks\n- Food\n\n1. Lock up\n2. Drive\n\n- [ ] Tickets\n- [x] Hotel\n\n> Leave early\n\n```js\nlet a = 1\n```\n\n| Day | Plan |\n| --- | --- |\n| Mon | Hike |\n\n---\n\nThe end'
  page = /id (\w+)/.exec(await use('create_page', { title: 'Trip', icon: '🏕️', text }))[1]; await pc.locator('.side .node', { hasText: 'Trip' }).locator('a').click(); await poll(() => pc.locator('.title').inputValue(), 'Trip')
  for (const [s, t] of [['h2', 'Packing'], ['strong', 'red'], ['code', 'cable'], ['a', 'site'], ['table', 'Hike'], ['pre', 'let a'], ['blockquote, [data-content-type=quote]', 'Leave early']]) await editor.locator(s, { hasText: t }).first().waitFor(); assert.equal(await editor.locator('input[type=checkbox]:checked').count(), 1); assert.equal(await editor.locator('hr').count(), 1); await shot(pc, 'ai-page')
})
await step('it changes text while the page is open, and both keep what they wrote', async () => {
  await editor.getByText('The end').click(); await pc.keyboard.press('End'); await pc.keyboard.type(', nearly'); await use('edit_text', { page, find: 'red', replace: 'blue' }); await use('add_to_page', { page, text: 'Added by the helper' }); await editor.locator('strong', { hasText: 'blue' }).waitFor(); await editor.getByText('Added by the helper').waitFor(); await pc.keyboard.type(' done'); await editor.getByText('The end, nearly done').waitFor()
  await poll(async () => (await use('read_page', { page })).includes('The end, nearly done'), true); await pc.reload(); await editor.getByText('Added by the helper').waitFor(); await editor.getByText('The end, nearly done').waitFor()
  await pc.locator('.bn-editor').getByText('Added by the helper').click(); await pc.keyboard.press('End'); await pc.keyboard.press('Enter'); await pc.keyboard.type('still editable'); await editor.getByText('still editable').waitFor()
})
await step('a database it makes works like any other', async () => {
  const db = /id (\w+)/.exec(await use('create_database', { title: 'Chores', properties: [{ name: 'Status', type: 'status' }, { name: 'Due', type: 'date' }, { name: 'Who', type: 'person' }] }))[1]; await use('create_page', { parent: db, title: 'Bins', properties: { Status: 'In progress', Due: '2027-01-31', Who: 'me' } })
  await pc.locator('.side .node', { hasText: 'Chores' }).locator('a').click(); await pc.locator('.grid tbody input[value="Bins"]').waitFor(); await pc.locator('.grid', { hasText: 'In progress' }).waitFor(); await pc.locator('.grid', { hasText: 'Ann' }).waitFor(); await btn('Board', pc.locator('.tabs')).click(); await pc.locator('.board .card', { hasText: 'Bins' }).waitFor(); await shot(pc, 'ai-db')
})
await step('settings fit a phone', async () => { await pc.setViewportSize({ width: 390, height: 780 }); await btn('Home', pc.locator('.bottom')).click(); await btn('Settings', pc.locator('.home')).click(); await btn('Connections', dlg).click(); await dlg.getByText('Test helper').waitFor(); await pc.waitForTimeout(200); assert.ok(await pc.locator('dialog .pane').evaluate(e => e.scrollWidth <= e.clientWidth + 1)); await dlg.getByText('AI assistants (MCP)').scrollIntoViewIfNeeded(); await shot(pc, 'ai-phone') })
await finish()
