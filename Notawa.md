## Final Software Requirements: Lightweight File Reader & Editor

### 1. Overview

A free, cross-platform desktop file reader and editor designed as a fast, lightweight alternative to Sublime Text and Notepad. Built with **Tauri v2**, **Rust**, **React**, **Tailwind CSS v4**, and **shadcn/ui**, it delivers near-instant startup, low memory usage, persistent unsaved sessions, and dual-view modes for Markdown, CSV, and JSON files.

---

### 2. Tech Stack & Architecture

* **Desktop Shell & Backend:** **Tauri v2 (Rust)** — uses the OS native WebView instead of bundling Chromium. Rust handles local file I/O (`@tauri-apps/plugin-fs`, `@tauri-apps/plugin-dialog`), background parsing for large CSV/JSON files, and silent local caching of unsaved drafts.
* **Frontend Framework:** **Vite + React 19 + TypeScript** (client-side SPA).
* **UI & Styling:** **Tailwind CSS v4** (CSS-first configuration via `@tailwindcss/vite`) paired with **shadcn/ui** components for a minimal, zero-bloat desktop interface.
* **Core Feature Libraries:**
* **Text Editor:** CodeMirror 6 (`@uiw/react-codemirror`)
* **Table View:** TanStack Table (integrated with shadcn/ui table components)
* **Markdown Rendering:** `react-markdown`



---

### 3. Functional Requirements

* **File Management**
* Open local files via native OS file dialogs or drag-and-drop.
* Create new untitled files and explicitly save changes (`Save` and `Save As`).


* **Session Persistence & Unsaved State Recovery ("Hot Exit")**
* **Silent Auto-Cache:** Continuously cache unsaved edits and untitled drafts in a local OS app-data recovery directory without overwriting the original file on disk until explicitly saved.
* **Crash & Restart Survival:** Automatically restore all open files, untitled drafts, unsaved edits, and active view modes on relaunch—even after closing without saving, an unexpected crash, or a system reboot.
* **Frictionless Close:** Close immediately without blocking "Do you want to save?" dialogs (with an optional setting to re-enable prompts).
* **Dirty State Indicator:** Visually flag modified or unsaved files (e.g., an indicator dot on the tab or title bar).


* **Plain Text (`.txt`, `.log`, etc.)**
* Scrollable text editor with line numbers.
* Core editing operations: undo, redo, find, replace, and multi-cursor editing.


* **Markdown (`.md`) — Text & Formatting Preview**
* **Text View:** Raw Markdown editor with syntax highlighting.
* **Formatting Preview:** Live rendered output for headings, lists, links, bold/italic formatting, code blocks, and tables.
* **View Modes:** Toggle between **Raw Text**, **Formatted Preview**, and **Side-by-Side Split View** with synchronized scrolling.


* **CSV & JSON (`.csv`, `.json`) — Text & Table View**
* **Text View:** Raw text editor with syntax highlighting and JSON pretty-printing/formatting.
* **Table View:** Interactive, virtualized data grid displaying CSV rows/columns and JSON arrays/objects.
* **View Synchronization:** Switch seamlessly between Text View and Table View while keeping edits synced.
* **Validation:** Surface clear syntax errors (e.g., malformed JSON or inconsistent CSV columns) when switching to Table View or saving.



---

### 4. Non-Functional Requirements

* **Performance:** Sub-second cold startup and low RAM footprint; handle files up to 50 MB without UI lag by offloading parsing and session snapshotting to Rust.
* **Distribution:** Compact native installers (`.exe`/`.msi`, `.dmg`, `.deb`/`.AppImage`) under 10–15 MB.
* **Usability:** Distraction-free native desktop aesthetic with context-aware toolbar toggles for switching views based on file type.
* **Error Handling:** Gracefully handle unsupported file formats, permission errors, missing/moved files during session restore, and corrupted files with clear toast notifications.

---