# Site documentation

| File | Who reads it | Where it shows |
|---|---|---|
| `user-guide.md` | Buyers, sellers, investors and visitors | **About → Help: how to use this site**, and the **Help** link in the footer (`#studio/help`) |
| `admin-guide.md` | Admins only | **Admin → Settings → Admin Guide**. The server returns 403 unless the visitor is signed in as an admin (`worker.js`, plus `run_worker_first` in `wrangler.jsonc`). |

## Keep them current

**Every feature change updates the matching guide section in the same commit.** That covers new pages, new fields, changed behavior and new rules. If a screen or a flow changes, change its diagram too.

- Diagrams are [Mermaid](https://mermaid.js.org/) code blocks (```` ```mermaid ````). GitHub shows them in the repo, and the Help pages draw them in the browser.
- The Help pages load the site's own copies of `marked` and `mermaid` from `assets/vendor/` (MIT; see `assets/vendor/LICENSES.txt`), and only when a guide is opened.
- Check a diagram before committing. The Mermaid Live Editor works, or the Mermaid CLI: `mmdc -i diagram.mmd -o out.svg`.
- Update "Last updated" at the end of `admin-guide.md`.
- Write for the reader: plain words, what to click, and what happens next. Keep secrets, keys and internal URLs out of `user-guide.md`, since anyone can read it.
