# How it is built

- **App** (`src/`): React and TypeScript. The same build runs in the Windows app, in a browser and as an installed web app. The page editor is BlockNote (MPL-2.0).
- **Windows app** (`src-tauri/`): Tauri, a small native shell around the app. Tauri also targets Android and iPhone.
- **Server** (`server/`): Node with built-in SQLite, bundled into one file. No separate database to install.

## Sync

Every device holds a full copy and works offline. Content is stored as Yjs documents, which merge edits from several devices without choosing a winner.

- `space:<id>` holds a space's page list, page properties and databases.
- `page:<space>:<id>` holds the text of one page.

A database row is a page with `kind: 'row'` whose parent is the database, so every row can hold text, files and other blocks.

When a device saves page text it marks the page unsent. Once the server confirms it, the device publishes a new revision in the space document. Other devices see that revision and fetch the page in the background. This order matters: it stops a device fetching before the text has arrived.

If a server is wiped and set up again, devices that sign in with a copy of a space send it back in full.

## Databases

- `src/values.ts` works out every value, including formulas, rollups and relations. Sorting, filters, charts and dashboards all ask it, so they always agree.
- A two-way relation is stored on one side only. The other side looks it up, so the two can never disagree after offline edits.
- Formulas (`src/formula.ts`) have their own small parser. Nothing is run as JavaScript. They store property ids, so renaming is safe.
- Automations (`src/actions.tsx`) run on the device where the change was made. Scheduled ones give new rows an id made from the automation and the date, so two devices make one row between them.
- The ready-made templates are plain text in `src/shelf`. [How to write one](templates.md).
- Templates (`src/templates.ts`) are plain data. Everything read from a file or the shared gallery is checked and given new ids.

## People

A **space** is the unit of sharing. Each person starts with a private one and can share any space, as owner, editor or viewer. The server checks this for every document and file. A single page can only be shared by a public link, to read.

Deleting a space only takes everyone's access away and notes it in the server's `gone` table. The space itself is removed 30 days later, but its id stays there. Without that, any device that still held a copy would send the space back, as it does when a server is new.

Comments on a page are in the space document's `notes`. Comments on marked text are in `threads:<page>` there, with only their id in the text. The inbox (`src/inbox.tsx`) stores nothing but when a person last looked: every line in it is worked out from the space.

A person's picture is a small image kept in the space's list of people, next to their name. The newest change wins, by its time, and each device copies it to its other spaces.

## AI assistants

`server/mcp.ts` answers MCP requests over plain HTTP. Keys are stored only as hashes and open nothing else. Each call loads the page or space through the same sync documents as everyone's app, so open pages update at once. `server/markdown.ts` turns blocks into Markdown and back.

## Public links

`server/public.ts` answers visitors. It never sends the live documents. It builds a new document that holds only the shared page and what is inside it, field by field, so comments, authors, automations, button actions, deleted text and links to other pages cannot come along. A new field on a page stays private until it is added to `TELL`. Files are sent only if a shared page shows them. Forms accept only answers to their own questions. `tests/public.test.mjs` checks the raw answers. In the app, `src/Public.tsx` shows a shared space through the same views, read-only and with nothing stored on the visitor's device.

## Page history

`keepVersion` in `src/space.ts` keeps versions in the browser's own storage, not on the server. Bringing one back writes it as a new change, so other people's edits still merge.

## Rules to keep

- URLs stay relative, because Home Assistant serves the app under a changing path.
- `crypto.randomUUID` and similar do not exist on plain http addresses. Use `newId()`.
- Never delete a device's local copy unless the person signs out or loses access.
- Keep `dragDropEnabled` off in `src-tauri/tauri.conf.json`. With it on, Windows takes over drag and drop, and the editor's block handles and file drops stop working. The browser tests cannot catch this.
- Picking and moving things lives in `src/select.tsx` (box select, blocks) and `src/rows.tsx` (rows, their menu, the bar for picked rows).
