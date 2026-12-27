import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { Page } from './space'

const FIRST = 60, STEP = 120
/** Draws long lists a part at a time, so a database with thousands of rows opens at once and scrolls smoothly. Rows made since it was opened always show. */
export function useSome(first = FIRST) {
  const [n, setN] = useState<Record<string, number>>({}), [since] = useState(() => Date.now())
  useEffect(() => { // paper has no scrolling: everything goes on it
    const all = () => flushSync(() => setN({ all: Infinity })), back = () => setN({}); addEventListener('beforeprint', all); addEventListener('afterprint', back)
    return () => { removeEventListener('beforeprint', all); removeEventListener('afterprint', back) }
  }, [])
  return (id: string, l: Page[]): { list: Page[]; more: React.ReactNode } => {
    const most = Math.max(n.all ?? 0, n[id] ?? first); if (l.length <= most + 10) return { list: l, more: null }
    const list = l.filter((r, i) => i < most || r.created >= since), left = l.length - list.length
    return { list, more: left > 0 ? <More key={id + most} left={left} run={() => setN(o => ({ ...o, [id]: most + STEP }))} /> : null }
  }
}
export function More({ left, run, what = '' }: { left: number; run: () => void; what?: string }) {
  const el = useRef<HTMLButtonElement>(null)
  useEffect(() => { const o = new IntersectionObserver(e => { if (e.some(x => x.isIntersecting)) run() }, { rootMargin: '900px' }); o.observe(el.current!); return () => o.disconnect() }, [])
  return <button ref={el} className="add-row more" onClick={run}>Show more, {left.toLocaleString()} {what && what + ' '}left</button>
}
