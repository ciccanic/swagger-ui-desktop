# Swagger UI Desktop

Electron desktop application that runs **Swagger UI** locally and lets you view
and try OpenAPI/Swagger APIs from local files or remote URLs.

The application is named **Swagger UI Desktop**; Swagger UI is provided by the
npm package [`swagger-ui-dist`](https://www.npmjs.com/package/swagger-ui-dist)
(version `5.36.0` in `package.json`, updateable with `npm update swagger-ui-dist`).

![screenshot.png](screenshot.png)

## Features

- Local Swagger UI served by a small HTTP server bound only to `127.0.0.1`,
  protected by a random session token.
- Bundled OpenAPI 3.0, 3.1 and 3.2 Petstore demo specifications, available even offline.
- Open local `.yaml`, `.yml` and `.json` specifications using the toolbar
  button, the menu (`Ctrl+O`) or drag and drop.
- Relative `$ref` support for files in the same folder as the opened
  specification (paths escaping that folder are blocked for security).
- Open remote specifications via `http://` or `https://` URLs (`Ctrl+Shift+O`).
- Integrated text editor with YAML/JSON syntax highlighting and OpenAPI-aware
  highlighting for versions `3.2.1`, `3.2.0`, `3.1.2`, `3.1.1`, `3.1.0`,
  `3.0.4`, `3.0.3`, `3.0.2`, `3.0.1` and `3.0.0` (powered by CodeMirror).
  For other/unsupported versions the editor falls back to standard YAML or
  JSON highlighting according to the file format.
- Live preview: Swagger UI reloads automatically after specification is modified in the
  editor. Invalid syntax is reported without replacing the last valid preview.
- **Save** (`Ctrl+S`) overwrites the original local file directly, in its
  original format, when the specification was loaded from a local file;
  otherwise it behaves like **Save as…**. Both commands are also available in
  the **File** menu.
- External file change detection: the last modification timestamp of the open
  local file is kept in `sessionStorage`; when the window regains focus the app
  offers to reload the file or keep the current version, and before **Save**
  (`Ctrl+S`) asks whether to overwrite it anyway.
- The toolbar file badge switches to italic amber when the editor has unsaved
  changes and returns to its default style after saving.
- Export the editor content as **YAML** (`.yaml`/`.yml`) or **JSON** (`.json`)
  via **Save as…** (`Ctrl+Shift+S`), directly in the system save dialog with
  YAML/JSON filters only. The format is inferred from the selected file
  extension, with conversion when needed. If the selected format matches the
  editor content, the text is saved as-is, preserving formatting and comments.
- Application settings in the menu:
  - editor panel position: left (default), right, top or bottom;
  - enable/disable live updates from the editor;
  - update delay after typing stops: 0.5 s to 5 s (default 1 s).
- At startup, the last opened or saved local file is reopened when
  **Reopen last file at startup** is enabled; otherwise the default demo is
  loaded.
- At startup, when **Check for new versions** is enabled, the app
  asynchronously queries the latest GitHub release and shows an update icon in
  the toolbar if a package of the installed type and architecture has a
  different version. Clicking the icon opens the latest release page in the
  system browser.
- Interface, menus and dialogs localized into 32 languages based on the system
  language, with no manual language selector and English fallback.
- Specification reload (`Ctrl+R`), filtering, deep linking, request duration,
  authorization persistence and online validator disabled.
- Single window: opening a file from a second instance loads it in the existing
  window. A file can also be passed from the command line.
- If the editor contains unsaved changes, closing the application asks for
  confirmation and warns that the changes will be lost.
- Electron security: `contextIsolation`, `sandbox`, no `nodeIntegration`,
  minimal preload, CSP, external navigation blocked and new windows opened in
  the system browser.
- Linux packages `.deb`, `.rpm`, `.AppImage` and `.snap` built with
  `electron-builder`; the desktop entry registers `application/yaml` and
  `application/json` MIME types (`MimeType=application/yaml;application/json;`).

## External dependencies

### For development and local execution

- **Node.js ≥ 22.12.0** and **npm** (required by Electron 45).
- npm dependencies installed with `npm install`: `swagger-ui-dist` (Swagger UI),
  `yaml` (YAML/JSON parsing and conversion), `codemirror` (editor and syntax
  highlighting), plus Electron/`electron-builder` as development dependencies.
- Linux environment with a graphical session (X11 or Wayland) and the usual
  system libraries required by Electron (GTK 3, NSS, libgbm, libasound2, etc.).
- Internet connection for `npm install`, for downloading the Electron binary
  (if not already cached) and for loading remote specifications/APIs.

### For building packages

The build must be run on Linux. On first use `electron-builder` downloads
Electron, `fpm`, the AppImage tools and the Snap template into its cache.

| Target | External dependencies |
| --- | --- |
| `.deb` | No mandatory extra tool: `electron-builder` bundles `fpm`. On some distributions `dpkg` and `fakeroot` may be useful. |
| `.rpm` | **`rpmbuild` is required**: package `rpm` on Debian/Ubuntu, `rpm-build` on Fedora/RHEL. |
| `.AppImage` | No extra tool: the AppImage runtime is downloaded by `electron-builder`. |
| `.snap` | On x86_64 the current configuration uses the prebuilt Snap template from `electron-builder` (no `snapcraft` needed). On architectures other than x86_64/armv7l, or if the template is disabled, **`snapcraft`** is required. Installing the `.snap` requires **`snapd`**. |

Example on Debian/Ubuntu to build all targets:

```bash
sudo apt-get update
sudo apt-get install -y rpm fakeroot dpkg
```

### For running the packages

- `.deb`: `apt`/`dpkg` (runtime dependencies are declared in the package).
- `.rpm`: `dnf`/`zypper`/`rpm` (runtime dependencies are declared in the package).
- `.AppImage`: usually none; if FUSE 2 is unavailable install `libfuse2`
  (on Ubuntu 24.04 `libfuse2t64`) or run with `--appimage-extract-and-run`.
- `.snap`: `snapd`; local installation with `snap install --dangerous`.

## Running in development

```bash
npm install
npm start
```

You can open a file directly at startup:

```bash
npm start -- ./path/to/openapi.yaml
```

Run the test suite (server, export, settings, updates and translations):

```bash
npm test
```

## Building packages

All targets are configured in `electron-builder.js`.
Packages are written to the `dist/` folder.

The package version is read directly from `package.json` (for example
`1.2.3`); `electron-builder.js` and the generated artifacts use that version.

```bash
# All configured targets: deb, rpm, AppImage, snap
# (removes previous packages before rebuilding)
npm run dist

# Single target (removes the previous package of that target before rebuilding)
npm run dist-deb
npm run dist-rpm
npm run dist-appimage
npm run dist-snap

# Equivalent npx commands
npx electron-builder --linux deb
npx electron-builder --linux rpm
npx electron-builder --linux AppImage
npx electron-builder --linux snap

# Unpacked directory only (dist/linux-unpacked)
npm run pack
```

Artifacts produced on x86_64 (with example version `1.2.3`):

- `dist/swagger-ui-desktop-1.2.3-amd64.deb`
- `dist/swagger-ui-desktop-1.2.3-x86_64.rpm`
- `dist/swagger-ui-desktop-1.2.3-x86_64.AppImage`
- `dist/swagger-ui-desktop-1.2.3-amd64.snap`

## Release workflow

Two GitHub Actions workflows handle releases. Both run on `ubuntu-22.04` for
backward compatibility with older Linux build environments:

- **Prepare release** (`.github/workflows/prepare-release.yml`) is started
  manually with **Run workflow** and a `version` input (for example `1.2.3` or
  `v1.2.3`). It updates `package.json` (and `package-lock.json`) to that version
  on `master`, commits and pushes the change, creates and pushes the `v1.2.3`
  tag, publishes the GitHub Release and triggers the package build.
- **Release packages** (`.github/workflows/release-package.yml`) runs when a
  GitHub Release is published (and can also be dispatched with the release
  `tag` as input). It derives the package version exclusively from the release
  tag (stripping the optional leading `v`), runs the tests, builds the
  `.deb`, `.rpm`, `.AppImage` and `.snap` packages for that version and
  uploads them with `SHA256SUMS.txt` to the GitHub Release.

## Installing and running packages

```bash
# Debian / Ubuntu
sudo apt install ./dist/swagger-ui-desktop-1.2.3-amd64.deb
# launch from the applications menu or:
"/opt/Swagger UI Desktop/swagger-ui-desktop"

# Fedora / RHEL / openSUSE
sudo dnf install ./dist/swagger-ui-desktop-1.2.3-x86_64.rpm
# launch from the applications menu or:
"/opt/Swagger UI Desktop/swagger-ui-desktop"

# AppImage
chmod +x ./dist/swagger-ui-desktop-1.2.3-x86_64.AppImage
./dist/swagger-ui-desktop-1.2.3-x86_64.AppImage
# if FUSE 2 is unavailable:
./dist/swagger-ui-desktop-1.2.3-x86_64.AppImage --appimage-extract-and-run

# Snap (local package not signed by the store)
sudo snap install --dangerous ./dist/swagger-ui-desktop-1.2.3-amd64.snap
swagger-ui-desktop
sudo snap remove swagger-ui-desktop
```

## Usage

- At startup, if a specification file is passed on the command line, that file
  is opened. Otherwise, when **Reopen last file at startup** is enabled and a
  local file path was saved in `localStorage`, the last opened or saved file is
  reopened from disk and remains the direct target of **Save**. Otherwise,
  including when the setting is disabled or no saved file path exists, the
  bundled **OpenAPI 3.0 Petstore** demo specification is loaded.
- **Open file** (`Ctrl+O`) opens the picker for a `.yaml`, `.yml` or `.json`
  file.
- **Open URL** (`Ctrl+Shift+O`) asks for the URL of a remote specification.
- Drop a specification file onto the window to open it.
- The **Editor** panel shows the text of the current specification (YAML or
  JSON) with syntax highlighting. Its position can be changed from the
  application menu under **Settings → Editor position** (left, right, top or
  bottom); drag the separator to resize it (or use the arrow keys when the
  separator is focused). The editor panel can be shown or hidden from
  **View → Show/Hide editor** (`Ctrl+E`), **View → Find...** (`Ctrl+F`) and
  **View → Replace...** (`Ctrl+H`). The search and replace shortcuts work
  globally: they show the editor if hidden and focus the search field. When the
  loaded file is JSON, the editor header shows **Format** (pretty-print) and
  **Minify** (remove whitespace) buttons. The text search bar supports
  case-insensitive, case-sensitive and regular expression searches, with
  next/previous navigation (`Enter` / `Shift+Enter`) and highlighted matches.
  The replace field lets you replace one match or all matches, and in regular
  expression mode the replacement supports capture groups (`$1`, `$2`, `$&`,
  named groups).
  In the Swagger UI operation headers,
  hovering reveals a **Jump to definition** button next to **Copy path**: it
  scrolls the editor to that operation (matching `operationId`, or falling back
  to the HTTP method and path) and is hidden while the editor panel is hidden.
  The same button is available on hover in the **Schemas** (or **Models**)
  accordion headers and scrolls the editor to the corresponding schema block.
- From **Settings** you can also disable/enable **Live updates**, choose the
  **Update delay** after typing stops, from 0.5 s to 5 s (default 1 s),
  toggle **Reopen last file at startup** (enabled by default) and toggle
  **Check for new versions** (enabled by default). When live updates are
  enabled, Swagger UI refreshes automatically after the configured delay; the
  header status shows `Modified`, `Up to date` or `Invalid specification`. When
  the status is `Modified`, clicking the status badge applies the editor
  changes to Swagger UI immediately (useful when live updates are disabled or
  before the delay expires).
- **Save** (`Ctrl+S`, also in **File → Save**) writes the editor content
  straight back to the original local file in its original format. For demo
  specifications, remote URLs or anything not loaded from a local file, it
  behaves like **Save as…**. With **Reopen last file at startup** enabled, the path of
  the last loaded local file is stored in `localStorage`; loading a demo or a
  remote URL clears it, and **Save as…** updates it to the new file. The last
  modification timestamp is stored in `sessionStorage` when a local file is
  opened and updated after each save; if another application changes the file,
  focusing the window offers to reload it from disk or keep the current version
  (**Cancel**, which acknowledges the external change so the prompt is not
  shown again), and **Save** asks for confirmation before overwriting it.
- **Save as…** (`Ctrl+Shift+S`, also in **File → Save as…**) opens the system
  save dialog with YAML (`.yaml`/`.yml`) and JSON (`.json`) filters only. The
  output format is inferred from the selected file extension; if the name has
  no supported extension, the current editor format is used and the extension
  is appended. The text is validated; if the selected format matches the
  content it is saved unchanged, otherwise it is converted. The default name
  comes from the current specification. After a successful **Save as…**, the
  new file becomes the target for subsequent **Save** commands. When
  **Save** overwrites an existing file without changing its format, the editor
  content, cursor, history and scroll position are kept intact and only the
  unsaved/dirty state is cleared. After **Save as…** or when the saved format
  differs from the editor format, the editor content is reloaded from the
  saved file so it matches the file format and content (for example after a
  YAML → JSON conversion).
- **Demo** opens a menu to load one of the bundled Petstore demos:
  **OpenAPI 3.0 Petstore** (`assets/sample/openapi-3.0.0.yaml`),
  **OpenAPI 3.1 Petstore** (`assets/sample/openapi-3.1.0.yaml`) or
  **OpenAPI 3.2 Petstore** (`assets/sample/openapi-3.2.0.yaml`). The same demos
  are available from **File → Load demo specification**. The reload button (or
  `Ctrl+R`) reloads the current local file from disk, or re-downloads the
  remote URL, updating both the editor content and the Swagger UI preview.
- `Ctrl+Shift+I` opens developer tools; the `?` menu shows version information.

### Notes and limitations

- Remote specifications and "Try it out" calls are executed by the renderer:
  the target server must allow cross-origin requests from the local origin
  `http://127.0.0.1:<port>` (for remote specifications) and from the API origin
  itself. Otherwise download the specification and open it as a local file.
- Local `$ref` references work for files in the same folder (or subfolders) as
  the opened specification; references to parent directories are blocked.
- OAuth2/OIDC flows requiring a popup window are not supported: new windows are
  opened in the system browser. Swagger UI API key, Bearer and Basic
  authorizations are supported and persist across restarts.
- A window opened with a local file exposes only that specification and the
  files in its folder, through an unguessable URL with a session token.
- `localStorage` is origin-scoped; to let it persist across restarts the app
  tries to reuse the same loopback port saved in its user data folder, falling
  back to a random port if it is unavailable.

## Language

The interface language is derived automatically from the system settings at
startup (e.g. `it_IT.UTF-8` → Italian, `en_US.UTF-8` → English, `pt_BR` →
Brazilian Portuguese, `zh_TW` → Traditional Chinese) and cannot be changed from
the app. Unsupported languages fall back to English (`en`).

Included languages: `en`, `it`, `es`, `fr`, `de`, `pt`, `pt-BR`, `nl`, `sv`,
`da`, `nb` (also `no`), `fi`, `pl`, `cs`, `ro`, `hu`, `bg`, `el`, `ru`, `uk`,
`tr`, `ar`, `he`, `fa`, `hi`, `zh-CN`, `zh-TW`, `ja`, `ko`, `vi`, `th`, `id`.

Regional variants are also supported through the base language (e.g. `fr-CA` →
`fr`, `es-MX` → `es`), with RTL layout for Arabic, Hebrew and Persian.
Application menus, dialogs, notifications and error messages are localized;
texts generated internally by Swagger UI remain in English because the
`swagger-ui-dist` package does not include translation files.

## Project structure

```text
electron-builder.js  electron-builder configuration and package versioning
scripts/package-version.js  reads the version from package.json
src/main.js              Electron main process, menu, IPC and window
src/demos.js             bundled Petstore demo specifications (3.0, 3.1, 3.2)
src/preload.js           secure bridge to the renderer
src/server.js            local HTTP server (Swagger UI/CodeMirror assets and specs)
src/settings.js          application settings defaults and normalization
src/spec-export.js       YAML/JSON parsing, conversion and live preview preparation
src/i18n.js              system language detection and translation function
src/locales/             interface translations (32 languages)
src/renderer/            app interface (HTML, CSS, JS)
assets/sample/           bundled Petstore demo specifications
build/icons/             application icons (generated from build/icon.svg)
test/                    server, export, settings and translation tests
```

## License

Application code: **GNU General Public License v3.0** (see `LICENSE`). Swagger UI / `swagger-ui-dist`: Apache-2.0. CodeMirror: MIT.


## Credits

Created by _Claudio Ciccani_ with the help of _DeepSeek 4.1-Flash 1214_.
