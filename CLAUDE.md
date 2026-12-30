# Notes for anyone (and any AI assistant) changing this site

- Push code changes to the `qa` branch only. Production deploys only through a pull request from `qa` to `prod`.
- Bump the `?v=` numbers in `index.html` for every changed JS or CSS file.
- **Documentation:** update `docs/user-guide.md` and/or `docs/admin-guide.md` in the same commit as each feature change. Add or update the Mermaid diagram for any new or changed flow. See `docs/README.md`.
- Secrets go in Cloudflare secrets or `.dev.vars`, never in committed code.
- **Work Hours log:** run `node tools/work-log.mjs` before every commit (it rebuilds `docs/work-log.json` from the git history for Admin → Work Hours), and commit the updated file with the change.
