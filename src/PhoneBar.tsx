// The row of buttons above a phone's keyboard, for what a keyboard on a desk does with keys.
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { SuggestionMenu } from '@blocknote/core/extensions'
import { useEditorState } from '@blocknote/react'
import { AtSign, Bold, Heading, IndentDecrease, IndentIncrease, Italic, KeyboardOff, List, ListOrdered, ListTodo, Plus, Redo2, Strikethrough, Undo2 } from 'lucide-react'
import { turnInto } from './BlockMenu'
import { byTouch } from './phone'

export function PhoneBar({ editor }: { editor: any }) {
  const [on, setOn] = useState(false)
  useEffect(() => {
    if (!byTouch()) return
    const look = () => { const a = document.activeElement; setOn(!!a?.matches('.bn-editor') && a === editor.domElement) }, later = () => setTimeout(look, 60)
    document.addEventListener('focusin', look); document.addEventListener('focusout', later); look()
    return () => { document.removeEventListener('focusin', look); document.removeEventListener('focusout', later) }
  }, [editor])
  useEffect(() => { if (on) { document.documentElement.toggleAttribute('data-writing', true); return () => void document.documentElement.toggleAttribute('data-writing', false) } }, [on])
  const now = useEditorState({ editor, selector: ({ editor }: any) => { const b = editor.getTextCursorPosition().block, s = editor.getActiveStyles(); return { type: b.type as string, level: b.props.level as number, bold: !!s.bold, italic: !!s.italic, strike: !!s.strike } } }) as { type: string; level: number; bold: boolean; italic: boolean; strike: boolean }
  if (!on) return null
  const turn = (type: string, props?: object) => turnInto(editor, editor.getSelection()?.blocks ?? [editor.getTextCursorPosition().block], type, props)
  const list = (type: string) => () => now.type === type ? turn('paragraph') : turn(type), open = (c: string) => () => editor.getExtension(SuggestionMenu)?.openSuggestionMenu(c)
  const heading = () => now.type !== 'heading' ? turn('heading', { level: 1 }) : now.level < 3 ? turn('heading', { level: now.level + 1 }) : turn('paragraph')
  const all: [string, typeof Bold, () => void, boolean?][] = [
    ['Add a block', Plus, open('/')], ['Heading', Heading, heading, now.type === 'heading'], ['To-do', ListTodo, list('checkListItem'), now.type === 'checkListItem'], ['Bullet list', List, list('bulletListItem'), now.type === 'bulletListItem'], ['Numbered list', ListOrdered, list('numberedListItem'), now.type === 'numberedListItem'],
    ['Bold', Bold, () => editor.toggleStyles({ bold: true }), now.bold], ['Italic', Italic, () => editor.toggleStyles({ italic: true }), now.italic], ['Strike through', Strikethrough, () => editor.toggleStyles({ strike: true }), now.strike],
    ['Move out', IndentDecrease, () => editor.canUnnestBlock() && editor.unnestBlock()], ['Move in', IndentIncrease, () => editor.canNestBlock() && editor.nestBlock()], ['Mention', AtSign, open('@')], ['Undo', Undo2, () => editor.undo()], ['Redo', Redo2, () => editor.redo()]]
  // The keyboard would close if a button took the focus.
  return createPortal(<div className="phone-bar" role="toolbar" aria-label="Writing tools" onPointerDown={e => e.preventDefault()} onMouseDown={e => e.preventDefault()}><div>{all.map(([n, I, run, lit]) => <button key={n} aria-label={n} aria-pressed={lit} onClick={run}>{n === 'Heading' && lit ? <b>H{now.level}</b> : <I size={20} />}</button>)}</div>
    <button aria-label="Close the keyboard" onClick={() => (document.activeElement as HTMLElement | null)?.blur()}><KeyboardOff size={20} /></button></div>, document.body)
}
