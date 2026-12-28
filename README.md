<p align="center"><img src="public/icon.svg" width="96" alt="Pagebind logo"></p>
<h1 align="center">Pagebind</h1>
<p align="center">Notes, documents, databases and calendars in one app, on your own devices and your own server.</p>
<p align="center"><a href="LICENSE">AGPL-3.0</a> · <a href="docs/server.md">Set up a server</a> · <a href="docs/roadmap.md">Roadmap</a></p>

![A project page with two linked databases](docs/images/project.png)

Pagebind is an open source workspace in the spirit of Notion that you host yourself. It works offline, syncs between your devices through a server you run, and needs no account with anyone else.

> **Early days.** Pagebind is young and changes quickly. Keep backups of anything you care about. The Docker and Home Assistant packages are tested on GitHub, but not on many real installs yet.

## Contents

- [Features](#features)
- [Get started](#get-started)
- [Run your own server](#run-your-own-server)
- [Where your data is](#where-your-data-is)
- [Good to know](#good-to-know)
- [Development](#development)
- [Licence](#licence)

## Features

### Pages

![A page with a cover, a to-do list and a table](docs/images/page.png)

- **An editor made of blocks:** headings, to-dos, toggles, callouts, tables, columns, tabs, code in 33 languages, equations, Mermaid diagrams, images, video, files, bookmarks, embeds, synced blocks and buttons
- **Quick to write in:** a `/` menu, Markdown shortcuts, `@` for people, pages and dates, and `[[` to link or make a page
- **Easy to arrange:** drag blocks and pages anywhere, pick several blocks at once, and keep pages open in tabs
- **Easy to find:** search in names and text, backlinks, favourites and a graph of how pages link
- **Hard to lose:** page history, trash and page locks
- Icons, covers (built in, uploaded, linked or from Unsplash) that you can reposition, reminders in the text, and a journal with a page for each day

### Databases

| Board | Timeline |
|---|---|
| ![Tasks on a board](docs/images/board.png) | ![Tasks on a timeline](docs/images/timeline.png) |
| **Gallery** | **Dashboard** |
| ![Recipes in a gallery](docs/images/gallery.png) | ![A budget dashboard with charts](docs/images/dashboard.png) |

- **Eleven views:** table, board, timeline, calendar, list, gallery, feed, chart, dashboard, form and map
- **22 kinds of property**, including relations, rollups, formulas, people, files, places and IDs that count up
- **Shape each view** with filters, several sorts, groups, sub-groups, colour rules, totals and card sizes
- **Plan work** with sub-items, dependencies, sprints and items that repeat
- **Automate it** with rules, buttons and templates for new items
- Paste cells straight from a spreadsheet, or turn a plain table into a database

![The settings of a view](docs/images/view-settings.png)

### Calendar

![Tasks and family events on one calendar](docs/images/calendar.png)

- See the databases you choose beside your other calendars, by day, week, month or as a list, from every space or only the one you are in
- Choose which properties the events of each database show, and which one colours them
- Drag items without a date on to a day
- **Read and change** Google Calendar, iCloud, Nextcloud, Fastmail and other CalDAV calendars
- **Read** any iCal address, and Home Assistant's own calendars
- Drag to move or resize events and tasks alike
- One address shows the whole calendar in Home Assistant or another calendar app

### Your day at a glance

![Home, with recent pages and what is waiting](docs/images/home.png)

Home shows the pages you were at last, and what is late, due today or coming up. The inbox gathers comments, mentions, reminders and items given to you.

### Together

- Edit the same page at the same time
- Spaces with owners, editors and viewers, each with its own colour and icon
- Comments on a page or on marked text
- Suggested edits, which can be taken or left out one by one
- Public links to a page, and public forms that fill a database

### Make it yours

| Backgrounds, colours and fonts | Black, with a violet accent |
|---|---|
| ![Appearance settings](docs/images/appearance.png) | ![A board on a black background](docs/images/dark.png) |

Five backgrounds from white to black, any accent colour, 20 fonts and four text sizes. Each device keeps its own look.

![The settings of a space](docs/images/spaces.png)

Give every space its own colour and icon. Choose what the app opens with, when the week starts, what the sidebar shows and what you are told about. A deleted space can be brought back for 30 days.

### Start quickly

![Ready-made templates](docs/images/templates.png)

- **More than 500 templates** in twenty categories, from a project tracker to a bee hive diary, with a picture of each, a search and a preview to click around in. Save your own and share them on your server
- **Bring your notes along:** import Notion exports (HTML keeps the most), Obsidian vaults, Markdown, Word, HTML and CSV
- **Leave whenever you like:** export as Markdown, CSV or a zip

### Works with AI assistants, if you want it to

The server speaks [MCP](https://modelcontextprotocol.io). Make a key in the settings, and an assistant such as Claude can search, read and write your pages. You choose whether it may change things and which space it can reach. Without a key, nothing is open.

### On your phone

<img src="docs/images/phone.png" width="280" alt="A page on a phone">

A full server can be installed on a phone as a web app. This needs an https address: [three ways to get one](docs/server.md#installing-on-a-phone).

## Get started

**On Windows**, download the installer from the [latest release](https://github.com/officialxndr/Pagebind/releases/latest) and open it. It is not signed, so Windows shows a warning first: choose **More info**, then **Run anyway**. The app works by itself without a server; connect one later under Settings, Sync. The app tells you when there is a newer version and can install it for you.

### From the source

You need [Node](https://nodejs.org) 22.13 or newer.

```
git clone https://github.com/officialxndr/Pagebind.git
cd Pagebind
npm install
npm run build
npm start
```

Open http://localhost:8420. The first person to do so creates the admin account.

### Building the Windows app

This also needs [Rust](https://rustup.rs) and the [Tauri requirements](https://tauri.app/start/prerequisites/).

```
npm run desktop:build
```

The installer is then in `src-tauri/target/release/bundle/nsis`.

## Run your own server

| Way | How |
|---|---|
| Standalone | `npm start` |
| Docker | `docker compose -f deploy/docker-compose.yml up -d --build` |
| Home Assistant | In the store, open ⋮, Repositories, and add `https://github.com/officialxndr/Pagebind` |

There are two kinds of server. The **full** one also serves the web app. The **sync only** one is lighter, for people who just use the installed app.

[Setting up a server](docs/server.md) covers settings, https, phones, linked calendars, backups and restoring.

## Where your data is

- Each device keeps a full copy, so everything opens offline.
- The server keeps its data in one folder, with a backup made every night.
- Use https when a server is reached over a network. Without it, others on the same network could read what is sent.
- **Pages are not encrypted on the server's disk or in its backups.** Whoever runs the server can read them.
- There is no tracking. The [privacy policy](docs/privacy.md) says it all in full. Some features do contact other sites: maps, embeds, Unsplash, linked pictures, bookmarks and linked calendars.

## Good to know

- A space is shared as a whole. To show pages to only some people, put them in a space of their own.
- Reminders and automations run while the app is open somewhere.
- Phones use the web app. The iPhone app can be [built on a Mac](docs/ios.md), but is not in the App Store yet.

The [roadmap](docs/roadmap.md) lists every limit, and what comes next.

## Development

| Command | What it does |
|---|---|
| `npm run dev` | Server and web app with live reload, on http://localhost:5173 |
| `npm run desktop` | The Windows app in development |
| `npm test` | Server and logic tests. Run `npm run build` first |
| `npm run test:e2e` | Drives the built app in Chrome |
| `node scripts/screenshots.mjs` | Retakes the pictures on this page, from made-up content |

It is made with React, TypeScript, [BlockNote](https://www.blocknotejs.org), [Yjs](https://yjs.dev), [Hocuspocus](https://hocuspocus.dev), SQLite and [Tauri](https://tauri.app). [How it is built](docs/architecture.md) explains the parts.

Bug reports and ideas are welcome in the issues.

### Making a release

```
npm run bump 0.24.0
```

Commit and push that to `main`. GitHub then runs the tests, builds the Windows installer and adds it to the [releases](https://github.com/officialxndr/Pagebind/releases), with the commit messages since the last one as the list of changes. A push that keeps the same version only runs the tests. Installed copies of the Windows app find the release by themselves.

Updates are signed with a key that only the repository’s secrets hold (`TAURI_SIGNING_PRIVATE_KEY` and its password). If you publish your own version, make your own key with `npx tauri signer generate`, and put its public half and your address in `src-tauri/tauri.conf.json`.

## Licence

Pagebind is free software under the [GNU Affero General Public License, version 3](LICENSE). You may use, study, change and share it. If you share a changed version, or let others use one over a network, you must offer them its source under the same licence.

Pagebind is not connected with Notion, Google, Apple or Home Assistant. Their names belong to them.
