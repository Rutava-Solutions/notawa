<div align="center">
  <img src="src/assets/notawa-logo.png" alt="Notawa Logo" width="112" height="112" />
  <h1>Notawa</h1>
  <p>
    <strong>A 5.77 MB Notepad replacement desktop file reader and editor built with Tauri v2, Rust, React 19, Tailwind CSS v4, and CodeMirror 6.</strong>
  </p>
  <p>
    <img src="https://img.shields.io/badge/License-Proprietary_Freeware-1d63ed?style=flat-square" alt="Proprietary Freeware License" />
    <img src="https://img.shields.io/badge/Tauri-v2-24C8DB?style=flat-square&logo=tauri&logoColor=white" alt="Tauri v2" />
    <img src="https://img.shields.io/badge/Rust-Backend-DEA584?style=flat-square&logo=rust&logoColor=black" alt="Rust" />
    <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 19" />
    <img src="https://img.shields.io/badge/Installer-2.57_MB_NSIS-10b981?style=flat-square" alt="2.57 MB NSIS Setup" />
  </p>
</div>

---

## Why Notawa?

Notawa is a lightweight, distraction-free Notepad killer built with a native Rust backend and OS WebView2 (`5.77 MB` release executable, `2.57 MB` branded NSIS setup installer). It opens instantaneously, preserves unsaved drafts via **Hot Exit**, and handles plain text, Markdown, CSV, JSON, Excel spreadsheets, Word documents, and SVG vector files in one unified Notion-inspired workspace.

---

## What's Inside

- **Notion-Inspired Workspace & Custom Title Bar:**
  - Frameless custom-branded top **Title Bar** with Notawa identity badge, active file indicator, draggable caption region, and Windows minimize/maximize/close controls.
  - Collapsible, resizable **Left Open Tabs Sidebar** (`Ctrl+B`) with live tab filtering, keyboard navigation (`ArrowUp`/`ArrowDown`), `+ Add a page`, and pinned Theme/Setup/Settings controls.
  - Document breadcrumb bar (`Workspace > file · Saved/Edited`) above the active canvas.
- **Directly Editable Markdown Preview & `.docx` Workflow:**
  - Switch between **Raw text**, **Split**, and **Preview** modes.
  - Click directly inside Preview to edit headings, paragraphs, bold/italic/strikethrough, inline code, links, tables, quotes, and interactive `[ ]` / `[x]` task checklists using the built-in WYSIWYG toolbar (`markdownRich.ts`), synced live back to Markdown source.
- **Single-Click Editable CSV, JSON & Excel Grids (`TanStack Table` + `Rust`):**
  - **CSV & TSV:** Single-click any cell to edit, use `Tab`/`Shift+Tab`/`Enter` spreadsheet navigation, rename column headers inline, add columns (`+ Col`), add/delete rows, create starter tables from empty CSVs, sort/filter, and copy any cell with one click.
  - **JSON:** Validates syntax with line/column jump-to-error, formats/minifies, renders nested lists/objects cleanly without flattening errors, and drills into nested arrays/objects via clickable breadcrumb paths.
  - **Excel (`.xlsx`, `.xls`, `.xlsm`, `.ods`):** Reads multi-sheet workbooks via `calamine`, adds sheets (`+ Sheet`), edits cells/headers, and writes `.xlsx` cleanly via `rust_xlsxwriter`.
- **Word (`.docx` / `.doc`) & SVG Viewer/Editor:**
  - Reads and writes OpenXML `.docx` documents via editable Markdown split view (`zip` + `quick-xml`), plus extracts text from legacy `.doc` via `cfb`.
  - Reads and edits `.svg` files with XML highlighting alongside a sanitized visual inspector featuring `25%–400%` zoom and `checker`/`dark`/`light` backdrops.
- **5 Workspace Themes & Accessibility Controls:**
  - Built-in **Dark** (`#000000`), **Obsidian** (`#090b10`), **Monokai** (`#181615`), **Light** (`#ffffff`), and **System** themes.
  - Font size stepper (`12px–22px`), high-contrast border & focus-ring mode, reduced motion override, skip-to-editor link, and live ARIA announcements.
- **Branded Setup Wizard & Windows Integration:**
  - Discord-style multi-step first-run **Setup Wizard** for choosing a theme, enabling `"Open with Notawa"` in Windows Explorer right-click menus (`HKCU`, no UAC required), and prompting Windows Default Apps (`ms-settings:defaultapps`).
  - Redesigned **Sidebar Settings Modal** grouped into `Appearance`, `Accessibility`, `Editor & Recovery`, `Windows & Files`, and `Shortcuts`.
- **Hot Exit Crash Recovery:**
  - Continuously caches unsaved edits and untitled drafts under your OS app-data `recovery/` directory so closing never loses work.

---

## Screenshots

### Notion Workspace & Editable Markdown Split (Dark Mode)
![Markdown Split View in Dark Mode](screen-shots/01-markdown-split-dark.png)

### JSON Table View with Nested Lists & Copy Actions
![JSON Table View](screen-shots/02-json-table-view.png)

### Nested JSON Drill-Down & Breadcrumb Navigation
![Nested JSON Drill-Down](screen-shots/03-nested-json-drilldown.png)

### Sidebar Settings & Theme Controls
![Settings Modal in Dark Mode](screen-shots/04-settings-dark.png)

### Click-to-Edit CSV Table View (Light Mode)
![CSV Table View in Light Mode](screen-shots/05-csv-table-light-mode.png)

---

## Internal Development & Packaging (`pnpm`)

### Prerequisites

- **Node.js** 20+ & **pnpm**
- **Rust** (`rustup` / `cargo`)
- **Windows Toolchain:** WebView2 + MSVC Build Tools / Windows SDK or MinGW-W64 (WinLibs)

### Commands

```bash
# Install workspace dependencies
pnpm install

# Launch desktop app in dev mode
pnpm tauri dev

# Type-check and build frontend assets
pnpm build

# Run Rust unit tests
cargo test --manifest-path src-tauri/Cargo.toml

# Build standalone release executable
pnpm tauri build --no-bundle

# Build branded Windows NSIS installer
pnpm tauri build --bundles nsis
```

---

## Keyboard Shortcuts

| Action | Shortcut |
| :--- | :--- |
| New untitled file | `Ctrl+N` |
| Open local file(s) | `Ctrl+O` |
| Save / Save as | `Ctrl+S` / `Ctrl+Shift+S` |
| Close active tab | `Ctrl+W` |
| Toggle left open-tabs sidebar | `Ctrl+B` / `Ctrl+\` |
| Next / Previous tab | `Ctrl+Tab` / `Ctrl+Shift+Tab` |
| Jump to tab 1–9 | `Ctrl+1` .. `Ctrl+9` |
| Find & replace | `Ctrl+F` / `Ctrl+H` |
| Multi-cursor select next match | `Ctrl+D` / `Alt+Click` |
| Format JSON | `Ctrl+Shift+F` |
| Open settings | `Ctrl+,` |

---

## Project Structure

```text
├── src/
│   ├── components/
│   │   ├── TitleBar.tsx        # Custom branded frameless title bar + window controls
│   │   ├── SidebarTabs.tsx     # Notion-style collapsible left open-tabs rail
│   │   ├── Toolbar.tsx         # Document breadcrumb & mode switcher header
│   │   ├── CodeEditor.tsx      # CodeMirror 6 (Text, Markdown, JSON, XML, CSV)
│   │   ├── MarkdownPreview.tsx # Directly editable WYSIWYG Markdown & DOCX canvas
│   │   ├── DataTableView.tsx   # Virtualized click-to-edit CSV/Excel/JSON grid
│   │   ├── SvgPreview.tsx      # Sanitized SVG inspector with zoom & backdrops
│   │   ├── SetupWizard.tsx     # Branded Discord-style first-run onboarding modal
│   │   ├── SettingsDialog.tsx  # 2-pane sidebar Settings dialog
│   │   └── StatusBar.tsx       # Cursor, size, Hot Exit & syntax mode bar
│   └── lib/
│       ├── markdownRich.ts     # Bidirectional Markdown <-> editable DOM converter
│       └── tauri.ts            # Typed Tauri v2 IPC + browser fallback helpers
├── src-tauri/
│   ├── nsis/                   # Branded sidebar.bmp, header.bmp & Explorer hooks.nsh
│   └── src/
│       ├── file_ops.rs         # Async UTF-8 & binary file I/O (50 MB cap)
│       ├── office.rs           # Excel (calamine/rust_xlsxwriter) & Word (DOCX/DOC)
│       ├── parser.rs           # Background CSV, Excel & nested JSON table engine
│       ├── session.rs          # Atomic Hot Exit draft & session persistence
│       └── win_integration.rs  # HKCU Windows right-click menu & Default Apps
├── screen-shots/               # Desktop application captures
└── website-html/               # Static marketing & download site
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

Copyright (c) 2026 Rutava Solutions. Free to download and use as compiled desktop software; source code is proprietary and closed-source. See [LICENSE](LICENSE).
