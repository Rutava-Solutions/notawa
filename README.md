<div align="center">
  <img src="src/assets/notawa-logo.png" alt="Notawa Logo" width="112" height="112" />
  <h1>Notawa</h1>
  <p>
    <strong>A fast, pitch-black desktop file reader and editor built with Tauri v2, Rust, React 19, Tailwind CSS v4, and shadcn/ui.</strong>
  </p>
  <p>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-e2b86b?style=flat-square" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/Tauri-v2-24C8DB?style=flat-square&logo=tauri&logoColor=white" alt="Tauri v2" />
    <img src="https://img.shields.io/badge/Rust-Backend-DEA584?style=flat-square&logo=rust&logoColor=black" alt="Rust" />
    <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 19" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-v4-38BDF8?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS v4" />
  </p>
</div>

---

## Why Notawa?

Notawa is a lightweight, distraction-free alternative to heavy Electron editors and barebones system notepads. Powered by the OS native WebView and a multi-threaded Rust backend, it opens instantaneously, keeps memory usage low, and protects your work with **Hot Exit** session recovery.

- **True Pitch-Black Default Theme:** Calibrated `#000000` OLED canvas with high-contrast syntax highlighting, plus Light and System modes.
- **Hot Exit & Crash Recovery:** Continuously caches unsaved edits and untitled drafts under your OS app-data `recovery/` directory without touching files on disk until saved. Close immediately without blocking prompts (or re-enable close confirmations in Settings).
- **Plain Text (`CodeMirror 6`):** Line numbers, undo/redo, find & replace (`Ctrl+F` / `Ctrl+H`), rectangular selection, and multi-cursor editing (`Alt+Click` / `Ctrl+D`).
- **Markdown Dual View (`react-markdown` + GFM):** Switch effortlessly between **Raw text**, **Split view** with two-way synchronized scrolling, and **Preview**.
- **CSV & JSON Table Engine (`TanStack Table` + `Rust`):** Offloads parsing up to 50 MB off the UI thread, renders virtualized tables, validates syntax with line/column errors, pretty-prints/minifies JSON, supports **nested JSON list & object drill-down** with breadcrumbs, **1-click copy buttons on every table cell**, and syncs inline cell edits back to Text view.

---

## Screenshots

### Markdown Split View (Pitch Black)
![Markdown Split View in Pitch Black](screen-shots/01-markdown-split-pitch-black.png)

### JSON Table View with Nested Lists & Copy Actions
![JSON Table View](screen-shots/02-json-table-view.png)

### Nested JSON Drill-Down & Breadcrumb Navigation
![Nested JSON Drill-Down](screen-shots/03-nested-json-drilldown.png)

### Settings & Keyboard Shortcuts
![Settings Modal in Pitch Black](screen-shots/04-settings-pitch-black.png)

### CSV Table View (Light Theme)
![CSV Table View in Light Mode](screen-shots/05-csv-table-light-mode.png)

---

## Getting Started (`pnpm`)

### Prerequisites

- **Node.js** 20+ & **pnpm**
- **Rust** (`rustup` / `cargo`)
- **Platform build tools:**
  - **Windows:** WebView2 (built into Windows 11) + MSVC Build Tools / Windows SDK or MinGW-W64
  - **macOS:** Xcode Command Line Tools
  - **Linux:** `webkit2gtk-4.1`, `libgtk-3-dev`, `librsvg2-dev`

### Development

```bash
# Install dependencies
pnpm install

# Launch Notawa desktop app in development mode
pnpm tauri dev
```

### Building & Installers

```bash
# Type-check and build frontend assets
pnpm build

# Run Rust backend unit tests
cargo test --manifest-path src-tauri/Cargo.toml

# Build standalone release executable (no installer bundle)
pnpm tauri build --no-bundle

# Build platform installers (.exe NSIS / .msi / .dmg / .deb / .AppImage)
pnpm tauri build
```

> **Windows Tip:** To build only the compact NSIS `.exe` setup installer, run `pnpm tauri build --bundles nsis`.

---

## Keyboard Shortcuts

| Action | Shortcut |
| :--- | :--- |
| New untitled file | `Ctrl+N` |
| Open local file(s) | `Ctrl+O` |
| Save / Save as | `Ctrl+S` / `Ctrl+Shift+S` |
| Close active tab | `Ctrl+W` |
| Find & replace | `Ctrl+F` / `Ctrl+H` |
| Multi-cursor select next match | `Ctrl+D` / `Alt+Click` |
| Pretty-print JSON | `Ctrl+Shift+F` |
| Open settings | `Ctrl+,` |

---

## Architecture

```text
├── src/                        # React 19 + TypeScript + Tailwind CSS v4 frontend
│   ├── components/
│   │   ├── CodeEditor.tsx      # CodeMirror 6 with custom Pitch Black & Light themes
│   │   ├── DataTableView.tsx   # Virtualized TanStack Table, cell copy & nested JSON drill-down
│   │   ├── MarkdownPreview.tsx # GFM Markdown renderer with synced scroll
│   │   ├── Toolbar.tsx         # Context-aware view switcher & file actions
│   │   ├── TabBar.tsx          # Keyboard-navigable tab strip with dirty indicators
│   │   ├── StatusBar.tsx       # Cursor position, byte size, Hot Exit & syntax selector
│   │   └── SettingsDialog.tsx  # Theme, word wrap, close confirmation & shortcuts
│   └── lib/tauri.ts            # Typed Tauri v2 IPC + browser preview fallback
├── src-tauri/                  # Rust backend (Tauri v2)
│   └── src/
│       ├── file_ops.rs         # Async file I/O (50 MB cap, binary/UTF-8 guards)
│       ├── parser.rs           # Background CSV/JSON parsing, nested paths & serialization
│       └── session.rs          # Atomic Hot Exit draft & session persistence
└── screen-shots/               # Application screenshots
```

---

## Built by Rutava Solutions

<div align="center">
  <a href="https://rutava.solutions">
    <img src="src/assets/rutava-solutions-logo.png" alt="Rutava Solutions Logo" width="240" />
  </a>
  <h3>Rutava Solutions</h3>
  <p><strong>Hire Me to Solve your Problems</strong></p>
  <p>
    <a href="tel:+918018801808">
      <img src="https://img.shields.io/badge/Contact-%2B918018801808-18181b?style=flat-square&logo=whatsapp&logoColor=white" alt="Contact +918018801808" />
    </a>
    <a href="mailto:info@rutava.solutions">
      <img src="https://img.shields.io/badge/Email-info%40rutava.solutions-e2b86b?style=flat-square&logo=gmail&logoColor=black" alt="Email info@rutava.solutions" />
    </a>
    <a href="https://rutava.solutions">
      <img src="https://img.shields.io/badge/Website-rutava.solutions-ff6b1a?style=flat-square" alt="Website rutava.solutions" />
    </a>
  </p>
</div>

| Agency | Details |
| :--- | :--- |
| **Name** | Rutava Solutions |
| **Contact** | [+918018801808](tel:+918018801808) |
| **Email** | [info@rutava.solutions](mailto:info@rutava.solutions) |
| **Website** | [rutava.solutions](https://rutava.solutions) |

---

## License

Licensed under the [MIT License](LICENSE).
