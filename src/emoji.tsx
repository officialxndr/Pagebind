import { useEffect, useMemo, useRef, useState } from 'react'
import { loadFrimousseData, searchEmojis, type FrimousseEmojiData } from '@blocknote/core/emoji-data'
import { ImagePlus } from 'lucide-react'
import { smallPicture } from './picture'
import { toast } from './ui'
import { config, setConfig } from './config'

let data: FrimousseEmojiData | null = null
const NAMES = ['Faces', 'People', 'Parts', 'Animals and nature', 'Food', 'Travel', 'Activities', 'Objects', 'Symbols', 'Flags']
/** Every emoji, with a search. The list ships with the app, so it works offline. */
export function EmojiPicker({ pick, pictures }: { pick: (e: string) => void; /** A picture will do too. */ pictures?: boolean }) {
  const [all, setAll] = useState(data), [q, setQ] = useState(''), file = useRef<HTMLInputElement>(null)
  useEffect(() => { if (!data) void loadFrimousseData('en').then(d => setAll(data = d)) }, [])
  const groups = useMemo((): [string, string[]][] => {
    if (!all) return []
    if (q.trim()) return [['', searchEmojis(all.emojis, q).slice(0, 120).map(e => e.emoji)]]
    const by = new Map<number, string[]>(); for (const e of all.emojis) by.set(e.category, [...(by.get(e.category) ?? []), e.emoji])
    return [...(config.emojis?.length ? [['Used lately', config.emojis] as [string, string[]]] : []), ...all.categories.map(c => [NAMES[c.index] ?? c.label, by.get(c.index) ?? []] as [string, string[]])]
  }, [all, q])
  const take = (e: string) => { setConfig({ emojis: [e, ...(config.emojis ?? []).filter(x => x !== e)].slice(0, 24) }); pick(e) }
  return <><input className="pop-q" aria-label="Find an emoji" placeholder="Find an emoji" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && q.trim() && groups[0]?.[1][0]) { e.preventDefault(); take(groups[0][1][0]) } }} />
    {pictures && <><button type="button" className="item" onClick={() => file.current?.click()}><ImagePlus size={16} />Use a picture</button><input ref={file} type="file" hidden accept="image/*" aria-label="Icon picture" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) smallPicture(f, 108, true).then(pick, x => toast(x.message)) }} /></>}
    <div className="emoji-list">{groups.map(([n, l]) => <section key={n} style={{ containIntrinsicSize: `auto ${Math.ceil(l.length / 8) * 36 + 30}px` }}>{n && <h4>{n}</h4>}<div className="emojis">{l.map(e => <button key={e} type="button" onClick={() => take(e)}>{e}</button>)}</div></section>)}{!!q.trim() && !groups[0]?.[1].length && <p className="muted pad">No emoji matches “{q}”.</p>}</div></>
}
