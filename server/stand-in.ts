// What src/values.ts needs from the app, without the app's browser parts. scripts/build-server.mjs swaps it in.
import { newId } from './db.ts'
export { newId }
export const config: { me: { id: string } | null } = { me: null }
export const COLORS = ['gray', 'blue', 'green', 'amber', 'red', 'purple', 'teal', 'pink', 'orange', 'brown']
export const statusOptions = () => ([['To do', 'gray', 'todo'], ['In progress', 'amber', 'doing'], ['Done', 'green', 'done']] as const).map(([name, color, group]) => ({ id: newId(), name, color, group }))
/** What people choose on their own devices does not reach the server, so it keeps to the usual week and clock. */
export const prefs = (): { week?: number } => ({}), intoWeek = (d: Date) => (d.getDay() + 6) % 7, hour12 = (): boolean | undefined => undefined
