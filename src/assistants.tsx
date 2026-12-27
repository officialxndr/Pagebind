// Keys that let an AI assistant work in a person's spaces, through the server's MCP address.
import { useCallback, useEffect, useState } from 'react'
import { Bot, Copy } from 'lucide-react'
import { call, config, inPanel, isOpenLine, useConfig } from './config'
import { spaces } from './space'
import { toast } from './ui'

interface Key { id: string; name: string; write: boolean; space: string; seen: number }
const copy = (t: string, what: string) => void navigator.clipboard?.writeText(t).then(() => toast(`${what} copied.`), () => toast('Your browser did not allow copying. Select the text instead.'))
export function Assistants() {
  const c = useConfig(), [list, setList] = useState<Key[] | null>(null), [err, setErr] = useState(''), [made, setMade] = useState(''), [busy, setBusy] = useState(false), here = c.server?.url
  const load = useCallback(() => here ? call<Key[]>('GET', 'keys').then(l => { setList(l); setErr('') }, e => setErr(e.message)) : undefined, [here]); useEffect(() => void load(), [load])
  const intro = <><h3>AI assistants (MCP)</h3><p>Let an assistant such as Claude search, read and add to your pages. Each one gets its own key, which you can remove at any time.</p></>
  if (!here) return <>{intro}<p className="muted">This needs a Pagebind server. Connect to one under Sync.</p></>
  const url = here + 'api/mcp', Line = ({ label, text }: { label: string; text: string }) => <label className="field">{label}<span className="copy-line"><input readOnly aria-label={label} value={text} onFocus={e => e.target.select()} /><button type="button" className="btn plain" aria-label={`Copy: ${label}`} onClick={() => copy(text, label)}><Copy size={16} />Copy</button></span></label>
  return <>{intro}{inPanel && <p className="muted">You are inside Home Assistant’s panel, whose address changes. Make keys from the server’s own address instead, with port 8420 at the end.</p>}
    {isOpenLine(here) && <p className="warn">This server’s address is not encrypted, so a key could be read by others on the network. Set up https first, or only use this on a network you trust.</p>}
    {err && <p className="error">{err}</p>}
    {!!list?.length && <div className="rows">{list.map(k => <div key={k.id}><Bot size={18} /><b>{k.name}</b><span className="muted">{k.write ? 'Can make changes' : 'Can only read'}, {k.space ? spaces.get(k.space)?.snap.name ?? 'one space' : 'all your spaces'}{k.seen ? `, last used ${new Date(k.seen).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}` : ', not used yet'}</span><button className="link" onClick={() => confirm(`Remove the key “${k.name}”? The assistant using it loses access straight away.`) && void call('DELETE', 'keys/' + k.id).then(load, e => toast(e.message))}>Remove</button></div>)}</div>}
    {made ? <div className="panel tall-panel"><div><b>Your new key</b><p className="muted">Copy it now. It is not shown again, and it works like a password.</p><Line label="Key" text={made} /><Line label="Address" text={url} /><Line label="Command for Claude Code" text={`claude mcp add --transport http pagebind ${url} --header "Authorization: Bearer ${made}"`} /><Line label="Settings for other apps" text={JSON.stringify({ mcpServers: { pagebind: { type: 'http', url, headers: { Authorization: `Bearer ${made}` } } } })} /><button className="btn" onClick={() => setMade('')}>Done</button></div></div>
      : <form className="form" onSubmit={async e => { e.preventDefault(); const f = new FormData(e.currentTarget); setBusy(true); try { const r = await call<{ key: string }>('POST', 'keys', { name: f.get('name'), write: f.get('write') === 'yes', space: f.get('space') }); setMade(r.key); await load() } catch (x: any) { toast(x.message) } finally { setBusy(false) } }}>
        <label className="field">Name of the assistant<input name="name" required maxLength={80} placeholder="Claude on my laptop" autoComplete="off" /></label><label className="field">What it may do<select name="write"><option value="">Only read</option><option value="yes">Read and make changes</option></select></label>
        <label className="field">Where<select name="space"><option value="">All my spaces</option>{config.spaces.map(s => <option key={s.id} value={s.id}>{spaces.get(s.id)?.snap.name ?? 'A space'}</option>)}</select></label><button className="btn" disabled={busy}>Make a key</button></form>}
    <p className="muted">An assistant can never do more than you can, and puts pages in the trash rather than deleting them. What it reads is sent to the company that runs it.</p></>
}
