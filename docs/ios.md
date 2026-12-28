# The iPhone and iPad app

The app in `src/` runs inside a small native shell made with Tauri, as the Windows app does. Building it needs a Mac.

It is a first version. It has been checked at phone size in a browser, but **it has not yet been built with Xcode or run on an iPhone**, so expect to fix a thing or two the first time.

## What you need

- A Mac with [Xcode](https://apps.apple.com/app/xcode/id497799835), opened once so that it finishes installing
- An [Apple Developer](https://developer.apple.com/programs/) membership, and that Apple ID added in Xcode under **Settings, Accounts**
- [Node](https://nodejs.org) 22.13 or newer, [Rust](https://rustup.rs) and [Homebrew](https://brew.sh)

## Set it up

```sh
git clone https://github.com/officialxndr/Pagebind.git
cd Pagebind
npm install
npm run ios:setup
```

It asks for your team ID, which is on [developer.apple.com/account](https://developer.apple.com/account) under Membership details, and keeps it in `.env.ios`. It then makes the Xcode project in `src-tauri/gen/apple`. That folder is not in git, because it can always be made again.

## Try it

```sh
npm run ios:run
```

Choose a simulator, or an iPhone that is plugged in. `npm run ios:dev` does the same but shows changes to the code at once.

## Send it to TestFlight

**Once, before the first build:** in [App Store Connect](https://appstoreconnect.apple.com/apps) choose **+**, **New App**, iOS. For the bundle ID pick `io.github.officialxndr.pagebind`. If it is not in the list, add it under [Identifiers](https://developer.apple.com/account/resources/identifiers/list) first. The name has to be free in the whole App Store.

**The bundle ID cannot be changed after the first upload.** To use another, change `identifier` in `src-tauri/tauri.ios.conf.json` and run the setup again.

**Every time:**

```sh
npm run ios:testflight
```

It builds the app, gives the build a new number, and opens it in [Transporter](https://apps.apple.com/app/transporter/id1450874784), where you press **Deliver**.

**To skip Transporter,** make a key in App Store Connect under **Users and Access, Integrations, App Store Connect API**, with the role App Manager. Put the downloaded `AuthKey_….p8` in `~/.appstoreconnect/private_keys`, and add two lines to `.env.ios`:

```
ASC_KEY_ID=the key ID
ASC_ISSUER_ID=the issuer ID above the list of keys
```

Never put the key file or `.env.ios` in git.

Testers in your own team get a build as soon as Apple has processed it. Testers from outside have to wait for Apple to review the first one.

## Look at these on a real iPhone

- The keyboard: the writing tools sit right above it, and the line you write stays in view.
- Connecting to a server at home without https. iOS asks to allow the local network once.
- Adding a picture from the camera, and saving a file from a page.
- Swiping from the left edge to go back.
- Leaving the app for a few minutes and coming back: it should sync again by itself.

## What is different from the other apps

- Exported files go to the share sheet, or to the Files app under Pagebind.
- Linking a Google calendar means copying an address over by hand, because Google cannot send people back to the app. The page explains it.
- Updates come from TestFlight or the App Store.
- There are no notifications yet while the app is closed.
- The clock at the top follows the look of the phone, not that of the app.

## If the build stops

- **Signing:** open `src-tauri/gen/apple/*.xcodeproj` in Xcode, choose the target, then **Signing & Capabilities**, and see what it says.
- **"node: command not found"** when you build from inside Xcode: Xcode does not know the paths of your terminal. Build with the commands above.
- **Something odd after an update:** move `src-tauri/gen/apple` away and run `npm run ios:setup` again.
