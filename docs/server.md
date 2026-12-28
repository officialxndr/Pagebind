# Setting up a server

There is one server program with two modes.

| | Full server | Sync only |
|---|---|---|
| Sync between devices, accounts, nightly backups | Yes | Yes |
| Web app in a browser, installable on phones | Yes | No |
| Setting | `PAGEBIND_MODE=full` (default) | `PAGEBIND_MODE=sync` |

The first person to open a new server creates its admin account, so do that straight after installing.

## Standalone

```
npm run build
npm start
```

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `8420` | Port to listen on |
| `PAGEBIND_DATA` | `./data` | Where the database and backups go |
| `PAGEBIND_BACKUP_HOUR` | `3` | Hour of the nightly backup, 0 to 23 |
| `PAGEBIND_UNSPLASH_KEY` | none | Unsplash access key for cover photos. An admin can also set it in the app, under Settings, Connections |
| `PAGEBIND_PREVIEW_PRIVATE` | off | Set to `1` to let bookmarks read titles from addresses on your own network too. Anyone with an account could then learn what runs there, so leave it off if you do not know everyone |
| `PAGEBIND_CERT`, `PAGEBIND_KEY` | none | Certificate and key files. Set both to serve https |

Only the `dist` folder and Node are needed to run it on another machine.

## Docker

```
docker compose -f deploy/docker-compose.yml up -d --build
```

## Home Assistant

Home Assistant now calls add-ons "apps". It needs Home Assistant OS or a Supervised install.

**From this repository, with updates**

1. In Home Assistant, open Settings, Apps (or Add-ons), then the store.
2. Open the ⋮ menu, choose Repositories and add `https://github.com/officialxndr/Pagebind`.
3. Find Pagebind in the store, install it, start it, and open it from the side panel to create the admin account.

**From a folder, for your own changes**

1. Run `npm run build`, then `npm run addon`.
2. Copy `dist/home-assistant/pagebind` into the local apps folder on Home Assistant, using the Samba or SSH app. The folder is `local_apps`, or `addons` on older versions.
3. In the app store, choose Check for updates, then install Pagebind from the local section.

The two count as different apps, each with data of its own, so choose one. It appears in the Home Assistant side panel. Phones and the Windows app connect to port 8420 directly.

## Linked calendars

Each person can link their own calendars under Calendar, Link a calendar. The server talks to them, so they are the same on every device.

- **Google** can be read and changed. An admin first makes a free app at Google; the steps are shown in Pagebind. Its Client ID and secret can also be given as `PAGEBIND_GOOGLE_ID` and `PAGEBIND_GOOGLE_SECRET`.
- **iCloud, Nextcloud, Fastmail and others with CalDAV** can be read and changed, with a password made for this one app.
- **Any iCal address** can be read. Pagebind looks again every 15 minutes.
- **Home Assistant's own calendars** can be read by admins when Pagebind runs as an app in it.

Passwords and sign-ins are encrypted with a key in `calendars.key` in the data folder. That key is not in the backups, so after a restore on another machine people link their calendars again. Copy the key along to avoid that. Only admins can link addresses inside your own network, unless `PAGEBIND_PREVIEW_PRIVATE=1` is set.

To show the calendar in Home Assistant, choose Show in Home Assistant on the calendar and add the address there with the Remote Calendar integration.

## Installing on a phone

Browsers only install web apps from a **secure https address**. On plain `http://192.168.x.x:8420` the app works in a browser tab, but cannot be installed or opened offline. The side panel inside Home Assistant cannot be installed separately either. Pick one way to get https:

- **You already have a certificate in Home Assistant** (for example from DuckDNS or Let's Encrypt): turn on `ssl` in Pagebind's configuration, check the file names, and open `https://your-name:8420`. The name must match the certificate.
- **Tailscale**: `tailscale serve --bg 8420` on the server gives an https address that only your own devices can reach. Nothing is exposed to the internet, so this is the safest choice.
- **A reverse proxy** such as Nginx Proxy Manager or Caddy: point it at port 8420 and turn on WebSocket support.

Then open the address on the phone and choose **Add to Home Screen** (iPhone, in Safari) or **Install app** (Android).

If the server can be reached from the internet, use https and strong passwords.

## Is syncing encrypted?

Over **https**, yes: nobody in between can read it. Over plain http, no: others on the same network could read your password and pages. The app tries https first, warns before it signs in over an open line, and shows which one it uses under Settings, Sync.

Turn https on in one of these ways: set `PAGEBIND_CERT` and `PAGEBIND_KEY`, use Tailscale or a reverse proxy as above, or turn on `ssl` in Home Assistant.

Signing in always takes a username and password. What is stored on the server's disk, and in its backups, is not encrypted, so protect that machine as you would the notes themselves.

## AI assistants (MCP)

The full server has an MCP address, `/api/mcp`. Make a key in the app under Settings, Connections, and copy the ready-made command or settings from there. You choose whether a key may change things, and which space it reaches. It never sees more than you can, and removing it stops it at once. Changing your password removes all your keys.

The assistant must be able to reach your server. An assistant that runs online cannot reach an address that only works at home. What it reads goes to the company that runs it.

## Deleted spaces

When an owner deletes a space, everyone loses it at once, also on devices that were offline. Whoever deleted it can bring it back for 30 days under Settings, Spaces. After that the server removes it for good. Nightly backups made before then still hold it.

## Backups

Every night the server writes one file to `backups` inside its data folder and keeps the newest 30. It contains everything: accounts, pages, databases and attachments. Admins can also make and download backups under Settings, Backups.

To restore, stop the server and run:

```
npm start -- --restore path/to/pagebind-2027-01-05-03-00-00.db
```

The previous database is kept beside it. **A backup brings back a lost server. It does not undo recent edits:** devices that still hold newer versions send them back when they reconnect.
