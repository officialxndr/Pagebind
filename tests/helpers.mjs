// Short words for things the browser tests do again and again.
import assert from 'node:assert/strict'
import { PNG } from './kit.mjs'
export async function helpers({ U, device, step }) {
  const pc = await device({ viewport: { width: 1360, height: 900 }, acceptDownloads: true }), pop = () => pc.locator('.pop').last(), btn = (n, o = pc) => o.getByRole('button', { name: n, exact: typeof n === 'string' })
  await pc.context().route('https://images.unsplash.com/**', r => r.fulfill({ body: PNG, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' } }))
  await pc.context().route('https://tile.openstreetmap.org/**', r => r.fulfill({ body: PNG, contentType: 'image/png' }))
  await pc.context().route('https://nominatim.openstreetmap.org/**', r => r.fulfill({ json: [{ display_name: 'Lake House, Shore Road, Town, Country', lat: '46.5', lon: '7.5' }], headers: { 'access-control-allow-origin': '*' } }))
  await pc.context().route('https://www.youtube-nocookie.com/**', r => r.fulfill({ body: '<h1>video</h1>', contentType: 'text/html' }))
  await pc.context().route('https://example.org/**', r => r.fulfill({ body: '<h1>elsewhere</h1>', contentType: 'text/html' }))
  const slash = async (w, title) => { await pc.keyboard.type('/' + w); await pc.getByRole('option', { name: title }).filter({ visible: true }).first().click() }
  const newPage = async (kind, title) => { await pc.getByLabel('New page or database').click(); await btn(kind, pop()).click(); await pc.locator('.crumbs', { hasText: 'Untitled' }).waitFor(); await pc.waitForTimeout(150); await pc.locator('.title').fill(title) }
  const row = async n => { await pc.locator('.add-row').last().click(); await pc.waitForTimeout(90); await pc.keyboard.type(n); await pc.keyboard.press('Enter') }
  const addProp = async (type, name) => { await pc.locator('.grid th.plus button').click(); await btn(type, pop().locator('.types')).click(); await pop().getByLabel('Name', { exact: true }).fill(name); await pc.keyboard.press('Enter') }
  const closePops = async () => { for (let i = 0; i < 4 && await pc.locator('.pop').count(); i++) await pc.keyboard.press('Escape'); assert.equal(await pc.locator('.pop').count(), 0) }
  const cell = (r, i) => pc.locator('.grid tbody tr', { has: pc.locator(`input[value="${r}"]`) }).locator('td').nth(i)
  /** Types a date, and a time if there is one, in the window a date cell opens. */
  const setDate = async (c, day, time) => { await c.locator('button.cell').click(); await pop().getByLabel('Date', { exact: true }).fill(day); await pc.keyboard.press('Enter'); await poll(() => pc.locator('.pop').count(), 0); if (time) { await c.locator('button.cell').click(); await pop().getByLabel('Include time').check(); await pop().getByLabel('Time', { exact: true }).fill(time); await pc.keyboard.press('Enter'); await poll(() => pc.locator('.pop').count(), 0) } }
  const addView = async n => { await pc.getByLabel('Add a view').click(); await btn(n, pop()).click() }
  
  const poll = async (f, want) => { let v; for (let i = 0; i < 60; i++) { v = await f(); if (v === want) return; await pc.waitForTimeout(50) } assert.equal(v, want) }
  const val = (r, i, want) => poll(() => cell(r, i).locator('input').inputValue(), want), says = (r, i, want) => poll(async () => (await cell(r, i).innerText()).trim(), want)
  /** What a date cell says, which leaves the year out when it is this one. */
  const dateIs = (r, i, day) => poll(async () => (await cell(r, i).innerText()).trim(), !day ? 'Empty' : new Date(day.slice(0, 10) + 'T12:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(+day.slice(0, 4) !== new Date().getFullYear() && { year: 'numeric' }) }))
  await step('sign up', async () => { await pc.goto(U); await pc.getByLabel('Your name').fill('Ann'); await pc.getByLabel('Username').fill('ann'); await pc.getByLabel(/Password/).fill('correct horse'); await btn('Create account').click(); await pc.getByText('Synced').waitFor() })
  return { pc, pop, btn, slash, newPage, row, addProp, closePops, cell, setDate, dateIs, addView, poll, val, says }
}
