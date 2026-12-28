import { DatabaseSync } from 'node:sqlite'
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { Link } from './public.ts'

export type Role = 'owner' | 'editor' | 'viewer'
export interface User { id: string; login: string; name: string; admin: boolean }
/** Lets an AI assistant in as one person, with less than their full reach. space is empty for all of theirs. */
export interface Key { id: string; user: string; name: string; write: boolean; space: string }
export interface Session { id: string; user: User; device: string }

const now = () => Date.now()
const sha = (s: string) => createHash('sha256').update(s).digest('hex')
export const newId = () => randomBytes(10).toString('hex')
export const ID = /^[a-z0-9]{10,40}$/
const KEEP_BACKUPS = 30, KEEP_SPACES = 30 * 864e5

function hash(password: string, salt = randomBytes(16)) {
  return salt.toString('hex') + ':' + scryptSync(password.normalize('NFKC'), salt, 32).toString('hex')
}
const DUMMY = hash('no such person')
function matches(password: string, stored: string) {
  const [salt, key] = stored.split(':')
  return timingSafeEqual(Buffer.from(hash(password, Buffer.from(salt, 'hex')).split(':')[1], 'hex'), Buffer.from(key, 'hex'))
}

/** Everything lives in one SQLite file, so one file is a complete backup. */
export class Store {
  db: DatabaseSync
  backups: string

  constructor(public dir: string) {
    fs.mkdirSync(dir, { recursive: true })
    this.backups = path.join(dir, 'backups')
    fs.mkdirSync(this.backups, { recursive: true })
    this.db = new DatabaseSync(path.join(dir, 'homeleaf.db')) // the app's first name; kept so servers already running find their data
    this.db.exec(`
      PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, login TEXT UNIQUE NOT NULL, name TEXT NOT NULL, password TEXT NOT NULL, admin INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, user TEXT NOT NULL REFERENCES users ON DELETE CASCADE, device TEXT NOT NULL, created INTEGER NOT NULL, seen INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS spaces(id TEXT PRIMARY KEY, created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS members(space TEXT NOT NULL REFERENCES spaces ON DELETE CASCADE, user TEXT NOT NULL REFERENCES users ON DELETE CASCADE, role TEXT NOT NULL, PRIMARY KEY(space,user));
      CREATE TABLE IF NOT EXISTS docs(name TEXT PRIMARY KEY, data BLOB NOT NULL, updated INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS files(space TEXT NOT NULL REFERENCES spaces ON DELETE CASCADE, id TEXT NOT NULL, type TEXT NOT NULL, data BLOB NOT NULL, created INTEGER NOT NULL, PRIMARY KEY(space,id));
      CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS templates(id TEXT PRIMARY KEY, name TEXT NOT NULL, icon TEXT NOT NULL, about TEXT NOT NULL, author TEXT NOT NULL, data BLOB NOT NULL, created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS links(token TEXT PRIMARY KEY, space TEXT NOT NULL REFERENCES spaces ON DELETE CASCADE, page TEXT NOT NULL, kind TEXT NOT NULL, view TEXT NOT NULL, created INTEGER NOT NULL, UNIQUE(space,page,kind,view));
      CREATE TABLE IF NOT EXISTS keys(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, user TEXT NOT NULL REFERENCES users ON DELETE CASCADE, name TEXT NOT NULL, write INTEGER NOT NULL, space TEXT NOT NULL, created INTEGER NOT NULL, seen INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS gone(space TEXT PRIMARY KEY, user TEXT NOT NULL, name TEXT NOT NULL, at INTEGER NOT NULL, members TEXT NOT NULL);
      PRAGMA user_version=5;`)
  }

  private get<T>(sql: string, ...a: any[]) { return this.db.prepare(sql).get(...a) as T | undefined }
  private all<T>(sql: string, ...a: any[]) { return this.db.prepare(sql).all(...a) as T[] }
  private run(sql: string, ...a: any[]) { return this.db.prepare(sql).run(...a) }

  // ---- people
  needsSetup() { return !this.get('SELECT 1 FROM users LIMIT 1') }
  addUser(login: string, name: string, password: string, admin: boolean): User {
    const u = { id: newId(), login: login.trim().toLowerCase(), name: name.trim(), admin }
    this.run('INSERT INTO users VALUES(?,?,?,?,?,?)', u.id, u.login, u.name, hash(password), admin ? 1 : 0, now())
    return u
  }
  users(): User[] { return this.all<any>('SELECT id,login,name,admin FROM users ORDER BY created').map(u => ({ ...u, admin: !!u.admin })) }
  userByLogin(login: string) { return this.users().find(u => u.login === login.trim().toLowerCase()) }
  removeUser(id: string) { this.run('DELETE FROM users WHERE id=?', id) }
  checkPassword(login: string, password: string): User | null {
    const r = this.get<any>('SELECT * FROM users WHERE login=?', login.trim().toLowerCase())
    const ok = matches(password, r?.password ?? DUMMY) // same work whether or not the person exists
    return r && ok ? { id: r.id, login: r.login, name: r.name, admin: !!r.admin } : null
  }
  setName(user: string, name: string) { this.run('UPDATE users SET name=? WHERE id=?', name, user) }
  /** Changing a password signs out every other device, and AI assistants. */
  setPassword(user: string, password: string, keep?: string) {
    this.run('UPDATE users SET password=? WHERE id=?', hash(password), user)
    this.run('DELETE FROM sessions WHERE user=? AND id<>?', user, keep ?? '')
    this.run('DELETE FROM keys WHERE user=?', user)
  }

  // ---- signed-in devices. Only a hash of each token is stored.
  openSession(user: string, device: string) {
    const token = randomBytes(32).toString('base64url')
    this.run('INSERT INTO sessions VALUES(?,?,?,?,?,?)', newId(), sha(token), user, device.slice(0, 60) || 'Unknown device', now(), now())
    return token
  }
  session(token: string): Session | null {
    if (!token) return null
    const r = this.get<any>('SELECT s.id sid,s.device,s.seen,u.id,u.login,u.name,u.admin FROM sessions s JOIN users u ON u.id=s.user WHERE s.token=?', sha(token))
    if (!r) return null
    if (now() - r.seen > 60_000) this.run('UPDATE sessions SET seen=? WHERE id=?', now(), r.sid)
    return { id: r.sid, device: r.device, user: { id: r.id, login: r.login, name: r.name, admin: !!r.admin } }
  }
  sessions(user: string) { return this.all('SELECT id,device,created,seen FROM sessions WHERE user=? ORDER BY seen DESC', user) }
  closeSession(user: string, id: string) { this.run('DELETE FROM sessions WHERE user=? AND id=?', user, id) }

  // ---- keys for AI assistants. Like sessions, only a hash is stored, so a key can be shown once.
  addKey(user: string, name: string, write: boolean, space: string) { const token = 'hlk_' + randomBytes(32).toString('base64url'); this.run('INSERT INTO keys VALUES(?,?,?,?,?,?,?,?)', newId(), sha(token), user, name, write ? 1 : 0, space, now(), 0); return token }
  keys(user: string) { return this.all<any>('SELECT id,name,write,space,created,seen FROM keys WHERE user=? ORDER BY created', user).map(k => ({ ...k, write: !!k.write })) }
  key(token: string): Key | null {
    const r = token.startsWith('hlk_') ? this.get<any>('SELECT id,user,name,write,space,seen FROM keys WHERE token=?', sha(token)) : undefined; if (!r) return null
    if (now() - r.seen > 60_000) this.run('UPDATE keys SET seen=? WHERE id=?', now(), r.id)
    return { id: r.id, user: r.user, name: r.name, write: !!r.write, space: r.space }
  }
  removeKey(user: string, id: string) { this.run('DELETE FROM keys WHERE user=? AND id=?', user, id) }

  // ---- spaces
  spaces(user: string) { return this.all<{ id: string; role: Role }>('SELECT space id,role FROM members m JOIN spaces s ON s.id=m.space WHERE user=? ORDER BY s.created', user) }
  role(space: string, user: string) { return this.get<{ role: Role }>('SELECT role FROM members WHERE space=? AND user=?', space, user)?.role }
  addSpace(id: string, owner: string) {
    if (this.get('SELECT 1 FROM gone WHERE space=?', id)) return false // deleted: a device that still holds a copy must not bring it back
    if (this.get('SELECT 1 FROM spaces WHERE id=?', id)) return this.role(id, owner) !== undefined
    this.run('INSERT INTO spaces VALUES(?,?)', id, now())
    this.run('INSERT INTO members VALUES(?,?,?)', id, owner, 'owner')
    return true
  }
  members(space: string) { return this.all('SELECT u.id,u.name,u.login,m.role FROM members m JOIN users u ON u.id=m.user WHERE space=? ORDER BY u.created', space) }
  setMember(space: string, user: string, role: Role) { this.run('INSERT INTO members VALUES(?,?,?) ON CONFLICT DO UPDATE SET role=excluded.role', space, user, role) }
  removeMember(space: string, user: string) { this.run('DELETE FROM members WHERE space=? AND user=?', space, user) }

  // ---- deleted spaces. Nobody can reach one, but whoever deleted it can bring it back for a while.
  dropSpace(space: string, user: string, name: string) {
    this.run('INSERT INTO gone VALUES(?,?,?,?,?) ON CONFLICT DO UPDATE SET user=excluded.user,name=excluded.name,at=excluded.at,members=excluded.members', space, user, name.slice(0, 200), now(), JSON.stringify(this.all('SELECT user,role FROM members WHERE space=?', space)))
    this.run('DELETE FROM members WHERE space=?', space)
  }
  dropped(user: string) { return this.all<{ id: string; name: string; at: number }>("SELECT space id,name,at FROM gone WHERE user=? AND members<>'' AND at>? ORDER BY at DESC", user, now() - KEEP_SPACES) }
  bringBack(space: string, user: string) {
    if (!this.dropped(user).some(g => g.id === space)) return false
    const l = JSON.parse(this.get<{ members: string }>('SELECT members FROM gone WHERE space=?', space)!.members) as { user: string; role: Role }[]
    for (const m of l) if (this.get('SELECT 1 FROM users WHERE id=?', m.user)) this.setMember(space, m.user, m.role)
    this.run('DELETE FROM gone WHERE space=?', space); return true
  }
  /** Remove for good what was deleted long ago. The id stays known, so that no old device sends the space back. */
  sweep(before = now() - KEEP_SPACES) {
    for (const { space } of this.all<{ space: string }>("SELECT space FROM gone WHERE members<>'' AND at<=?", before)) {
      this.run('DELETE FROM spaces WHERE id=?', space) // takes its files and links along
      this.run('DELETE FROM docs WHERE name=? OR substr(name,1,?)=?', 'space:' + space, space.length + 6, `page:${space}:`)
      this.run("UPDATE gone SET members='' WHERE space=?", space)
    }
  }

  // ---- content
  loadDoc(name: string) { return this.get<{ data: Uint8Array }>('SELECT data FROM docs WHERE name=?', name)?.data }
  saveDoc(name: string, data: Uint8Array) { this.run('INSERT INTO docs VALUES(?,?,?) ON CONFLICT DO UPDATE SET data=excluded.data,updated=excluded.updated', name, data, now()) }
  file(space: string, id: string) { return this.get<{ type: string; data: Uint8Array }>('SELECT type,data FROM files WHERE space=? AND id=?', space, id) }
  saveFile(space: string, id: string, type: string, data: Uint8Array) { this.run('INSERT INTO files VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING', space, id, type, data, now()) }

  // ---- public links. The token is all a visitor needs, so it is long and random.
  links(space: string) { return this.all<Link>('SELECT token,space,page,kind,view FROM links WHERE space=? ORDER BY created', space).map(l => ({ ...l })) }
  link(token: string) { return this.get<Link>('SELECT token,space,page,kind,view FROM links WHERE token=? AND space NOT IN (SELECT space FROM gone)', token) }
  addLink(space: string, page: string, kind: string, view: string) { this.run('INSERT INTO links VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING', randomBytes(24).toString('base64url'), space, page, kind, view, now()); return this.links(space).find(l => l.page === page && l.kind === kind && l.view === view)! }
  removeLink(space: string, token: string) { this.run('DELETE FROM links WHERE space=? AND token=?', space, token) }

  // ---- server settings and the shared template gallery
  setting(key: string) { return this.get<{ value: string }>('SELECT value FROM settings WHERE key=?', key)?.value ?? '' }
  setSetting(key: string, value: string) { if (value) this.run('INSERT INTO settings VALUES(?,?) ON CONFLICT DO UPDATE SET value=excluded.value', key, value); else this.run('DELETE FROM settings WHERE key=?', key) }
  templates() { return this.all<{ id: string; name: string; icon: string; about: string; author: string; size: number; by: string | null }>('SELECT t.id,t.name,t.icon,t.about,t.author,length(t.data) size,u.name "by" FROM templates t LEFT JOIN users u ON u.id=t.author ORDER BY t.created DESC') }
  template(id: string) { return this.get<{ data: Uint8Array }>('SELECT data FROM templates WHERE id=?', id)?.data }
  addTemplate(name: string, icon: string, about: string, author: string, data: Uint8Array) { const id = newId(); this.run('INSERT INTO templates VALUES(?,?,?,?,?,?,?)', id, name, icon, about, author, data, now()); return id }
  removeTemplate(id: string) { this.run('DELETE FROM templates WHERE id=?', id) }

  // ---- backups
  backup() {
    const name = `pagebind-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}.db`
    const to = path.join(this.backups, name)
    if (!fs.existsSync(to)) {
      this.db.prepare('VACUUM INTO ?').run(to + '.part')
      fs.renameSync(to + '.part', to)
    }
    for (const old of this.listBackups().slice(KEEP_BACKUPS)) fs.rmSync(path.join(this.backups, old.name))
    return name
  }
  listBackups() {
    return fs.readdirSync(this.backups).filter(f => /^(?:pagebind|homeleaf)-[\d-]+\.db$/.test(f)).sort().reverse()
      .map(name => { const s = fs.statSync(path.join(this.backups, name)); return { name, size: s.size, at: s.mtimeMs } })
  }
  close() { this.db.close() }
}

/** Put a backup in place of the live database. The server must be stopped. The current file is kept beside it. */
export function restore(dir: string, file: string) {
  const check = new DatabaseSync(file, { readOnly: true })
  const ok = (check.prepare('PRAGMA integrity_check').get() as any).integrity_check === 'ok' && !!check.prepare("SELECT 1 FROM sqlite_master WHERE name='docs'").get()
  check.close()
  if (!ok) throw new Error('That file is damaged or is not a Pagebind backup.')
  fs.mkdirSync(dir, { recursive: true })
  const live = path.join(dir, 'homeleaf.db'), stamp = Date.now()
  for (const ext of ['', '-wal', '-shm']) if (fs.existsSync(live + ext)) fs.renameSync(live + ext, `${live}.before-restore-${stamp}${ext}`)
  fs.copyFileSync(file, live)
}
