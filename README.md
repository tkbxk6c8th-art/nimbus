# Nimbus

Nimbus is a small macOS desktop app based on the supplied night-glass interface. Its macro recorder captures keys and clicks only inside the app window; playback is visual and does not control other applications.

The **Delete files** tab permanently deletes regular files dropped into it, after a native confirmation for each batch. It skips folders and symbolic links. The **Uninstall app** button moves Nimbus to the Trash and permanently erases Nimbus app data after a separate confirmation.

## Install on macOS

For Apple Silicon Macs:

```sh
curl -fL https://github.com/tkbxk6c8th-art/nimbus/releases/latest/download/Nimbus-mac-arm64.zip -o /tmp/Nimbus-mac.zip && ditto -xk /tmp/Nimbus-mac.zip /tmp && mkdir -p "$HOME/Applications" && ditto /tmp/Nimbus.app "$HOME/Applications/Nimbus.app" && open "$HOME/Applications/Nimbus.app"
```

For Intel Macs, replace `Nimbus-mac-arm64.zip` in the download URL with `Nimbus-mac-x64.zip`. You can move the app from `~/Applications` to `/Applications` in Finder if preferred.

The repository's GitHub Actions workflow builds separate downloadable ZIPs for Apple Silicon and Intel Macs on tagged releases.

The downloaded app is not signed or notarized. macOS may require opening it from Finder and confirming **Open** in the security prompt.

## Run from source

Requires Node.js 22 or later.

```sh
npm ci
npm run dev
```

To launch the desktop shell after building:

```sh
npm run build
npm start
```

## Nimbus chat

The supplied chat implementation calls a server-side xAI API and requires a private `XAI_API_KEY`. This standalone desktop release does not bundle a backend or API key, so chat replies are unavailable; the usage code still unlocks the local usage-settings view. Do not put API keys in this public repository or desktop download.

## Releases

Push a version tag (for example `v1.0.0`) to build separate Apple Silicon and Intel ZIP downloads using GitHub Actions.
