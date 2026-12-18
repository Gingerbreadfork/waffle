<p align="center">
  <img src="docs/icon.png" width="96" alt="">
</p>

<h1 align="center">Waffle</h1>

<p align="center">
  A Markdown reader and editor with two rooms: one for reading, one for writing.<br>
  Each is built for its own job, and you move between them with a single key.
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/read-dark.png">
    <img src="docs/screenshots/read-light.png" width="920" alt="Waffle's reading room: a document set in a warm serif with a table of contents beside it">
  </picture>
</p>

## Why

Markdown apps mostly pick one of two shapes. Either you write in a text box with a preview
pane beside it, splitting your attention and your screen, or you get a rich editor that
hides the Markdown and reshapes it under your cursor. Neither is good for reading, and the
second isn't great for writing either.

Waffle keeps the two jobs apart. The reading room is a page: a comfortable column, a warm
serif, nothing else. The writing room is plain text with just enough styling to keep you
oriented. One key moves you between them and keeps your place to the line. The result is a
reader you'd happily spend an hour in, and an editor that never pretends to be a word
processor.

## What it does

**Reads like a book.** The reading room is set in Fraunces at a measure of about 70
characters, with generous leading and headings that get the display cut of the face. When
there's room, a table of contents sits beside the column, follows you as you scroll, and
marks the section you're in. The top bar slides away as you read down the page and comes
back when you scroll up, and a thin line at the top shows how far through the document you
are. Tables, code and diagrams too wide for the column run out into the margin, so the text
never has to widen to fit them. Smart quotes, dashes and ellipses are applied on display and
never written to your file.

**Lets you set the page.** Click Contents above the table of contents to fold it away, and
again to bring it back. The Aa button in the top bar sets the page width (narrow, medium or
wide), the text size from 85% to 150%, and the theme. Ctrl+= and Ctrl+- step the size and
Ctrl+0 resets it. Both rooms share the width and size, so the switch between them still feels like
the same sheet, and changing either keeps your place.

**Renders all of it.** Headings, lists, task lists, quotes, tables, footnotes, images with
captions, fenced code with syntax highlighting and a copy button, maths between `$` or `$$`
set by KaTeX, Mermaid diagrams drawn in the page's own colours, raw HTML (sanitised), and
links that open in your browser. Horizontal rules are drawn as a row of three waffle
pockets.

**Lets you tick things off while reading.** Task list checkboxes are live. Tick one and the
`[ ]` in your Markdown becomes `[x]`, with nothing else touched.

**Finds things in either room.** Ctrl+F opens the same find bar wherever you are, and it
keeps what you typed when you switch rooms. In the reading room it highlights every match in
the rendered text, and Enter steps through them, scrolling code blocks and wide tables
sideways when a match is out of view. In the writing room it searches the source, and Ctrl+H
adds a Replace row. Match case and whole word are two toggles in the field. A straight quote
finds a curly one, and a phrase still matches where your source breaks it across lines.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/read-dark-code.png">
    <img src="docs/screenshots/read-light-code.png" width="920" alt="A task list, a highlighted code block and a table in the reading room">
  </picture>
</p>

**Writes in plain text.** The writing room is a CodeMirror editor in a monospace face, the
same column width as the page so the switch feels like turning over the same sheet.
Headings grow, bold and italic show, links are coloured, fenced code is highlighted in its
own language, and the Markdown punctuation is a quiet grey so it stays legible without
shouting. The `#` marks of a heading hang in the margin, so heading text lines up with the
text below it. Enter continues a list, Tab indents it, and Ctrl+B, Ctrl+I and Ctrl+K wrap or
unwrap the selection. Spelling is checked as you type, using your system's dictionaries, and
can be turned off under Aa.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/write-dark.png">
    <img src="docs/screenshots/write-light.png" width="920" alt="The writing room, showing a task list and a fenced code block in plain Markdown">
  </picture>
</p>

**Keeps your place.** Switching rooms maps the line at the top of your screen to the same
line on the other side, using the source positions Markdown rendering already knows. When
you come back to reading, the block you were editing glows for a moment so your eye lands on
it. Hold Ctrl (⌘ on a Mac) and double-click any paragraph while reading, and the editor
opens with the cursor on that line. A plain double-click selects a word, as usual.

**Focus mode.** One switch in the bottom bar dims everything except the paragraph you're in,
keeps the line you're typing at a steady height, and fades both bars away while you type.

<p align="center">
  <img src="docs/screenshots/focus-dark.png" width="920" alt="Focus mode in the writing room: every paragraph but the current one is dimmed">
</p>

**Saves as you type.** Every document is stored under your app data directory half a second
after you stop typing, together with where you were reading and where your cursor was.
Close the app mid-sentence and the sentence is there when you come back. A document kept
this way is a note, and the bottom bar reads Kept in Waffle.

**Works with files too.** Open `.md` files through the dialog, drop them on the window, or
open them from your file manager: Waffle registers itself for Markdown files, and a file
opened while Waffle is running goes to the window you already have. The documents drawer
lists recent files, even ones you've taken off the list, and Show in folder in the menu
opens the file's folder. The top bar shows the file's name and folder beside the title. Save
writes back to the same path; the title shows a dot and the bottom bar says Edited while a
file has changes that aren't on disk, and closing the window with unsaved files offers to
save them first. When another program changes the open file, Waffle picks up the new text
as long as you haven't edited your copy in the meantime.

**Keeps a list.** The documents drawer shows everything you've written or opened, grouped
by when you last touched it, with a snippet and an icon that tells a note from a file. A
file shows its name, and is flagged when it has unsaved changes or has gone missing. Type to
filter the list, press Enter to open the first match, or walk it with the arrow keys.
Deleting a note happens at once and offers Undo. Removing a file only takes it off the list,
and asks first only when it has changes that aren't saved.

<p align="center">
  <img src="docs/screenshots/documents-light.png" width="920" alt="The documents drawer open over the reading room">
</p>

**Gets it out again.** Export as a standalone HTML page, copy the Markdown, or print the
reading room with a stylesheet made for paper. Export all documents writes every document
in the list into a folder you choose, one Markdown file each, for a backup or a move.

**Follows your desktop.** Light and dark themes track the system setting until you pick one
under Aa in the top bar, where System sets it back.
The window title is the document title.

**Keeps itself up to date.** The desktop app looks for a new release shortly after it starts
and every few hours, downloads it in the background, and puts a dot on the menu button when
it's ready. Choose Restart in the notice, or Restart to update in the menu, to install it. The deb and rpm
packages install system-wide, so they ask for your password first. The Flatpak is updated
by Flathub instead.

## Install

Grab the package for your system from the
[Releases](https://github.com/Gingerbreadfork/waffle/releases) page.

```sh
sudo dnf install ./waffle-editor-*.x86_64.rpm                   # Fedora, RHEL, openSUSE
sudo apt install ./waffle-editor_*_amd64.deb                    # Debian, Ubuntu, Mint
chmod +x waffle-editor_*.AppImage && ./waffle-editor_*.AppImage # anything else
```

On Windows, run `Waffle_*_x64-setup.exe`. It installs for the current user and needs no
administrator rights. It isn't code-signed, so SmartScreen warns the first time: choose
"More info", then "Run anyway". Waffle renders with the WebView2 runtime that ships with
Windows 10 and 11, and the installer fetches it if a machine doesn't have it.

## Using it

Press Ctrl+E to switch rooms, or click Read and Write in the top bar. On macOS use ⌘ in
place of Ctrl.

| Rooms | |
| --- | --- |
| Switch between reading and writing | Ctrl+E |
| Back to reading | Esc |
| Go to a heading | Ctrl+Shift+O, or click the title |
| Edit the paragraph under the pointer | Ctrl+double-click it while reading |
| Focus mode | Focus, in the bottom bar |
| Page width, theme, spelling | Aa, in the top bar |
| Larger, smaller, reset text | Ctrl+=, Ctrl+-, Ctrl+0 |
| Find | Ctrl+F |
| Next match, previous match | Enter, Shift+Enter, or F3, Shift+F3 |
| Close find | Esc |
| Every shortcut, on one sheet | Ctrl+/ |

| Reading | |
| --- | --- |
| Fold the contents away or back | Click Contents above them |
| Edit one paragraph | Rest the pointer on it and click the pencil in the margin |

| Writing | |
| --- | --- |
| Bold, italic | Ctrl+B, Ctrl+I |
| Link | Ctrl+K |
| Find and replace | Ctrl+H |
| Continue a list | Enter |
| Indent, outdent | Tab, Shift+Tab |
| Undo, redo | Ctrl+Z, Ctrl+Shift+Z |

| Documents and files | |
| --- | --- |
| Show your documents | Ctrl+\ |
| Open a Markdown file | Ctrl+O |
| Save, save as | Ctrl+S, Ctrl+Shift+S |
| Print | Ctrl+P |
| New document | Ctrl+N |
| Close the window, quit | Ctrl+W, Ctrl+Q |
| Bring back a deleted document | Undo in the notice, or Ctrl+Z in the drawer |
| Export, copy, delete | The menu at the top right |

### Small things you'll notice

- A new document opens straight into the writing room, and stays there until it has
  something to read.
- The title in the top bar is the `title` in the document's front matter, or else its first
  heading, or else its first line.
- Front matter at the top of a file, as Jekyll, Hugo and Obsidian write it, is folded into a
  small Properties block above the text, and the editor highlights it as YAML.
- Code blocks show their language in the corner until you hover, when a copy button takes
  its place.
- Links inside the document scroll smoothly; links to the web open in your browser, not in
  the app. A relative link to another Markdown file opens it in Waffle, at the linked
  heading if there is one, and a link to any other file opens it in its usual app.
- Select some text before pressing Ctrl+F and find starts with it.
- The contents only appear when there's room for them beside the page. A narrower page
  makes room on a smaller window, and the title in the top bar opens the same list of
  headings at any size.
- Paste or drop an image while writing a document that's saved to a file, and it's copied
  into an `assets` folder beside the file and linked where you put it.
- Press Ctrl+B with nothing selected and the word under the cursor is wrapped. Press it
  again and it's unwrapped.
- The reading room remembers its scroll position per document, and the editor its cursor.
- Everything respects the system's reduced-motion setting.

## Your Markdown stays Markdown

The reading room is a view, not a representation. Nothing you see there is written back to
the file except the one character a task checkbox changes.

- The editor holds the exact text of your file. There is no conversion to a document model
  and back, so nothing is reflowed, re-indented or re-escaped.
- Typographic quotes and dashes exist only on the page. Your file keeps its straight quotes.
- Saving writes the editor's text and nothing else. A file with no trailing newline doesn't
  gain one.
- Line endings stay as the file had them, CRLF or LF, and so does a byte order mark. A file
  that isn't UTF-8 text is refused rather than opened and quietly re-encoded.
- Undo history is per document and never crosses into another one.

## Design

The theme is in the name, but the page comes first, so the waffle lives in the accents and
not the surface.

Both themes are built on low-chroma warm neutrals: a paper tone for the light room and a
warm charcoal for the dark one, with text set a little below maximum contrast so it holds up
over a long session. Gold means one thing in the interface: where you are. It marks reading
progress, the current section, the current match and the open document. On the page it is
kept for small marks: checkboxes, list markers, the rule ornament. Controls are neutral.
Links are a muted blueberry, the one cool colour on the page. Markup punctuation in the
editor is a soft grey, so it reads as structure rather than text.

Two typefaces carry the whole app. Fraunces, a soft old-style serif with optical sizing,
sets the reading room: the text cut for body copy and the display cut, with its wonky
alternates, for headings. Recursive sets everything else from a single
variable font: its sans axis for the interface and its monospace axis for the editor. Both
are bundled, so Waffle looks the same on every machine.

Things move only to show you what changed: the two rooms come in from opposite sides, the
drawer slides, the top bar steps out of the way while you read, and a block glows once when
you return to it.

## Under the hood

- [Tauri 2](https://tauri.app) provides the window and the native pieces: file dialogs,
  reading and writing files, the clipboard, opening links, and the updater. The Rust side
  registers those plugins, keeps Waffle to a single instance, hands the window any files it
  was asked to open, and stores the document list.
- The interface is [Svelte 5](https://svelte.dev) with runes. One `Workspace` class holds
  the state and the orchestration; components are thin.
- Markdown is rendered by markdown-it with a few small rules of its own: source line numbers
  on every block, task list checkboxes, heading ids and a table of contents. The output goes
  through DOMPurify before it reaches the page. The source line numbers are what make
  switching rooms land on the right line.
- The editor is [CodeMirror 6](https://codemirror.net) with the Markdown language, fenced
  code highlighted by lazily loaded language packs, and a theme driven by the same CSS
  variables as the rest of the app. Focus mode is a view plugin that decorates lines outside
  the current paragraph.
- Code blocks in the reading room are highlighted by highlight.js with a palette matched to
  the editor's.

```
src/
  App.svelte               the shell: top bar, the two rooms, bottom bar, drawer
  components/              one file per surface
  lib/workspace.svelte.ts  documents, modes, saving, position sync, keyboard
  lib/editor.ts            CodeMirror setup, theme, focus mode, formatting commands
  lib/markdown.ts          rendering, source maps, task lists, sanitising, HTML export
  lib/find.ts              find on the page, as ranges for the CSS highlight API
  lib/files.ts             dialogs, files, clipboard and links, with browser fallbacks
  lib/library.ts           the document store, with an IndexedDB fallback for the browser
  lib/welcome.md           the first document
  styles/                  design tokens, the reading typography, code and print styles
src-tauri/                 the Rust shell: plugins, window, capabilities, opened files
```

Documents live in `~/.local/share/io.github.gingerbreadfork.waffle/documents/` on Linux
and in `%APPDATA%\io.github.gingerbreadfork.waffle\documents\` on Windows, one JSON file
each. Every write goes to a temporary file that is renamed into place, so a crash can't leave
a document half written. The first change to a document in each session keeps the version
before it in `documents/backup/`, and a file that can't be read is moved to
`documents/damaged/` rather than overwritten. Development builds use `documents-dev/`
instead, so they never touch your real documents. Theme, focus, page width and contents
preferences live in the web view's local storage.

## Not planned

Waffle is not a split-pane previewer and will not become a rich text editor. Live preview,
WYSIWYG editing, plugins, cloud sync and accounts are out of scope.

Things that might land: macOS packages.

## Building from source

You need Rust (stable), Node 24 or newer (there is an `.nvmrc` for Node 26), and pnpm. On
Linux you also need the WebKitGTK development libraries. On Windows you need the Visual
Studio Build Tools with the "Desktop development with C++" workload, and the WebView2
runtime, which Windows 10 and 11 already have.

```sh
# Fedora
sudo dnf install webkit2gtk4.1-devel gtk3-devel librsvg2-devel openssl-devel

# Debian and Ubuntu
sudo apt install libwebkit2gtk-4.1-dev build-essential libssl-dev librsvg2-dev

# Arch
sudo pacman -S webkit2gtk-4.1 base-devel librsvg
```

```sh
git clone https://github.com/Gingerbreadfork/waffle
cd waffle
pnpm install
pnpm tauri dev              # run with hot reload
pnpm tauri build            # packages for this platform in src-tauri/target/release/bundle
pnpm check                  # type check
pnpm test                   # unit tests
```

On Linux the build produces an `.rpm`, a `.deb` and an `.AppImage`, which install as shown
under [Install](#install). On Windows it produces the `-setup.exe` installer in
`src-tauri\target\release\bundle\nsis`.

CI builds the Linux packages and the Windows installer on every push to main and keeps them
as workflow artifacts. Pushing a tag like `v0.2.0` builds them again and attaches them to a
GitHub release. The tag has to match the version in `package.json`,
`src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`.

The release build signs every package with the updater key held in the
`TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` secrets, and publishes a
`latest.json` beside them that installed copies read to find and verify updates. Other
builds, in CI or on your machine, skip the signing and need no key.

`pnpm dev` runs the interface alone in a browser. File dialogs fall back to the browser's
picker and downloads, and documents are kept in IndexedDB instead of the app data directory.
That's the quickest way to work on the design.

The type check uses svelte-check with the TypeScript 7 compiler, which needs TypeScript 6
installed alongside it; `pnpm install` takes care of both. The lockfile is kept under pnpm's
default release-age policy, so a package published in the last day is held back until it has
been out for a day.

Waffle is developed and tested on Fedora with GNOME on Wayland, and should run on any Linux
desktop with WebKitGTK 4.1. The Windows installer is built by CI but has seen little use,
and macOS hasn't been tried yet, though the window configuration includes its overlay title
bar. If something is off on either, please open an issue.

## License

[MIT](LICENSE)
