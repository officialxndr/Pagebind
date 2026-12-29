# What is done and what is next

## Working in 0.27

**Pages:** nesting, where a page inside another is a line in its text and deleting that line moves the page to the trash, icons with every emoji or a picture of your own, covers (built in, Unsplash, upload or link) whose position you choose, sidebar you can reorder, resize and hide, favourites, trash, duplicate, search in names and text that can be narrowed by kind, time and place, backlinks, `/` menu, Markdown shortcuts, `@` mentions of people, pages and dates, `[[` links that can make the page. Full width, small text, three fonts and a lock for each page. Outline, page history, word count, printing. Pages and items can be moved anywhere, also to another space with all that is inside them, and resting on a link shows what it leads to. Tabs, so several pages stay open at once; the app opens with the ones you had.

**Blocks:** text, headings, lists, to-dos, toggles, quotes, callouts, tables, code with colours for 33 languages, Mermaid diagrams, images, video, audio, files, pages, databases, tabs, columns you make by dragging a block to another's side, bookmarks that show the title and picture of a web page, equations, embeds, table of contents, breadcrumb, synced blocks and buttons. The handle beside a block can turn it into another kind or a page of its own, duplicate it, move it to another page, colour it, or copy a link to it. A pasted link to a page becomes a mention.

Several blocks picked at once can be turned into another kind, coloured or moved together. Text copied out arrives as it reads, plans pasted in keep their tables and to-dos, a pasted link can become a card, and code has a button that copies it.

**Databases:** 22 property types, including relations, rollups, formulas and IDs that count up. A property's type can be changed, and values that fit are carried over. Table, board, timeline, calendar, list, gallery, feed, chart, dashboard, form and map views. A database can be locked, so its views and properties stay as they are while items still change. Groups by any property, with dates by day, week, month or how soon, that fold; boards can also be split into rows, and their columns renamed, coloured, moved and added in place. A plain table can become a database. Cards with a cover, a picture or the start of the text, in three sizes. Tables that wrap long text and take cells pasted from a spreadsheet. Dates are typed or picked from a month, with an end, a time, a format and a reminder in the same window. A calendar by month or week. The filters and order of a view shown in words above it. Properties that stay out of the way on an item's page, and a description for a database. A database opens on the view you last used. Several sorts, filters that match all or any, search in a view, colour rules, totals, column widths, number formats, bars and stars, dates with a time or an end date. Items open beside the page, in the middle or in full. Items that repeat: finishing one makes the next. Sub-items, dependencies, sprints, buttons, automations and row templates, one of which can start every new item. A link can open a certain view, and a view can have an icon and a place in the sidebar.

**Together:** suggested edits on a copy of a page, taken or left out one by one, also from people who can only look, comments on a page or on marked text, an inbox for comments, mentions, items given to you and reminders, live editing, spaces with roles. Public links to a page or a form, and an address that shows a calendar view in other calendar apps.

**Your day:** a calendar by day, week, month or as a list that shows the databases you choose, from all your spaces or one, beside your Google, iCloud and other calendars, where both can be moved and changed; each database's events show the properties you pick for them and can be coloured by one, open in a small card, and items without a date wait at the side to be dragged on to a day; one address shows it all in Home Assistant. A home page with the pages you were at last and what is waiting for you, reminders written in the text, a journal with one page a day, and a graph of how pages link.

**You:** a profile picture or emoji, a colour and a name, the same on every device.

**AI assistants:** a server speaks MCP, so an assistant with a key can search, read and write pages and databases.

**In and out:** Markdown, text, Word, HTML, CSV and zip files, including whole exports from Notion (choose HTML, which keeps icons, covers, columns, colours, toggles, bookmarks that show the title and picture of a web page, linked databases and the kind of each property; Markdown & CSV works too but has none of those) and Obsidian. Export as Markdown, CSV or a zip.

**Templates:** each with a picture of what is in it and a preview to click around in. More than 500 ready-made in twenty categories, with a search, your own, files to pass on, and a gallery shared by everyone on a server.

**Spaces:** each with its own colour and icon, which the app wears while it is open. A space can be left, or deleted and brought back for 30 days.

**Settings:** what the app opens with, the first day of the week, the clock, how new pages look, spelling, page previews, what the sidebar shows and what to be told about, all for each device, with a search. A whole space can be exported at once.

**On a phone:** a bar at the bottom for home, pages, search and the calendar, a way back on every page, menus that rise from below and can be pulled away, rows that open with a tap, and writing tools above the keyboard.

**Everywhere:** accent colour, five backgrounds from white to black, 20 fonts, text size, commands and shortcuts, offline use, nightly backups.

## Limits worth knowing

- A Notion export leaves some things out: the layout and names of views (every view arrives as a table), the value of a filter (the database asks for it above its rows), formulas, relations as links, comments, and pages or pictures it could not export. Notion's drawn icons and its own covers are loaded from Notion, so they need a connection.
- Pages on the server are not encrypted on its disk. Whoever runs the server can read them.
- A space is shared as a whole. To show a page to some people only, move it to a space of its own. Everyone in a space sees all of its pages, and its journal is one journal for all of them.
- Page history is kept on each device from what that device has seen: up to 60 versions for a page, one for each ten minutes of changes.
- Reminders and the inbox work while Pagebind is open. Nothing wakes a closed app.
- Public links need the full server, at an address the visitor can reach. A link opened through Home Assistant's panel only works for people signed in there.
- A calendar address gives the name and date of every dated item in the database, not only those the view shows. It is read-only, and an online calendar such as Google’s needs a server it can reach from the internet.
- Answers to a public form do not set off automations. Questions about people, files, places and other items are left out of public forms.
- Automations run in an open app, not on the server. A daily one runs the next time Pagebind is open anywhere.
- Maps, embeds, Unsplash and linked pictures need a connection. A new bookmark needs a server to read the page’s title; without one it shows only the address. Everything else works offline.
- An embed shows only if the other website allows it.

## Next

1. **Release:** code signing for Windows, a published Docker image. The Windows app and the Home Assistant app find their own updates; plain Docker and standalone servers do not yet.
2. **Phone apps** from the same code, with real notifications. The iPhone app is [ready to be built](ios.md) on a Mac and then needs trying on real phones. Android comes after.
3. **Public template gallery.** It needs a service run by the project.
