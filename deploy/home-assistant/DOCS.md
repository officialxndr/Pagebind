# Pagebind

Notes, documents and databases for you and your household, on your own Home Assistant.

## First start

1. Press **Start**, then open **Pagebind** from the side panel.
2. Create your account straight away. **The first account becomes the admin.**

## Connecting the Windows app and phones

They connect to port 8420, for example `http://homeassistant.local:8420`. A phone can only install Pagebind from an https address. Turn on `ssl` below, or use Tailscale or a reverse proxy.

## Settings

- **mode**: `full` has the web app. `sync` is lighter, for people who only use the installed app.
- **backup_hour**: when the nightly backup is made, 0 to 23.
- **ssl**, **certfile**, **keyfile**: serve https with a certificate from Home Assistant's `ssl` folder.

## Updates

New versions show up in Home Assistant by themselves. Right after a new version appears, its download can take up to half an hour to be ready. If an update says it failed, try again a little later. Your notes stay as they are.

## Your data

Everything is part of Home Assistant's own backups. Pages are not encrypted there.
