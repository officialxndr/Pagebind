import { createContext } from 'react'
import type { Space } from './space'
/** Blocks are drawn inside the editor, so they find where they are through this. */
export const Here = createContext<{ space: Space; page: string; inside: string[]; Nested: React.FC<{ id: string }> }>(null!)
