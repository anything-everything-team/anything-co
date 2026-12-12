# Anything Co

This repository holds 28 independently deployable Cloudflare Workers. Start with [the directory](https://main.anything-co.workers.dev/), [Office](https://office.anything-co.workers.dev/) or [Anything AI](https://ai.anything-co.workers.dev/). Each folder has its own `wrangler.json`.

## Run one site

Use Node.js 24 LTS and npm. Run these commands from the repository root.

```sh
npm ci --prefix linkdesk
npm ci --prefix anything-co
node scripts/site.mjs list
node scripts/site.mjs dev office 3000
```

Open [the local Office demo](http://127.0.0.1:3000/#demo/overview) or [its assistant](http://127.0.0.1:3000/#demo/ai). Use Ctrl+C to stop the server. Replace `office` with any folder from the table. For example, `node scripts/site.mjs dev text-desk 3001` serves Text Desk on port 3001.

The helper uses LinkDesk’s pinned Wrangler, applies pending D1 migrations to a local database under each site's `.wrangler/site-local`, and serves available assets on loopback. You can work on the demo without Cloudflare credentials. Some sign-in, sharing and cross-site links still lead to hosted services. Use sample data.

## Find the code

| Folder | Site | What lives here |
| --- | --- | --- |
| [anything-co](anything-co/) | [Anything Co](https://main.anything-co.workers.dev/) | Directory, roadmaps, admin, dashboard and Google identity |
| [ai](ai/) | [Anything AI](https://ai.anything-co.workers.dev/) | Chat, writing, summaries, planning and shared AI API |
| [office](office/) | [Office](https://office.anything-co.workers.dev/) | Documents, tasks, meetings, team chat, CRM and more |
| [linkdesk](linkdesk/) | [LinkDesk](https://linkdesk.anything-co.workers.dev/) | Short links, private notes and live sharing |
| [text-desk](text-desk/) | [Text Desk](https://textdesk.anything-co.workers.dev/) | Formatting, transcript cleanup, masking and prompt builder |
| [everyday](everyday/) | [Everyday Tools](https://everyday.anything-co.workers.dev/) | PDF, images, packing lists and receipts |
| [data-desk](data-desk/) | [Data Desk](https://datadesk.anything-co.workers.dev/) | CSV, charts, feeds and webhooks |
| [creative-studio](creative-studio/) | [Creative Studio](https://creative.anything-co.workers.dev/) | Posters, captions, audio and portfolios |
| [print-fit](print-fit/) | [Print Fit](https://printfit.anything-co.workers.dev/) | Multi-sheet poster printing |
| [batch-rename](batch-rename/) | [Batch Rename](https://batchrename.anything-co.workers.dev/) | Bulk filename changes |
| [what-changed](what-changed/) | [What Changed?](https://whatchanged.anything-co.workers.dev/) | Text comparison |
| [fix-log](fix-log/) | [Fix Log](https://fixlog.anything-co.workers.dev/) | Repair history |
| [quick-pages](quick-pages/) | [Quick Pages](https://quickpages.anything-co.workers.dev/) | Single-page publishing |
| [quick-forms](quick-forms/) | [Quick Forms](https://quickforms.anything-co.workers.dev/) | Form builder and responses |
| [site-studio](site-studio/) | [Site Studio](https://sitestudio.anything-co.workers.dev/) | Multi-page websites |
| [custom-shops](custom-shops/) | [Custom Shops](https://shops.anything-co.workers.dev/) | Storefronts and inquiries |
| [shared-workspaces](shared-workspaces/) | [Shared Workspaces](https://workspaces.anything-co.workers.dev/) | Shared calendars, loans, budgets, RSVPs and community ideas |
| [club-calendar](club-calendar/) | [Club Calendar](https://clubcalendar.anything-co.workers.dev/) | Event planning and calendar export |
| [club-kit](club-kit/) | [Club Kit](https://clubkit.anything-co.workers.dev/) | Study decks, sign-ups, check-in and appointments |
| [borrow-log](borrow-log/) | [Borrow Log](https://borrowlog.anything-co.workers.dev/) | Loan tracking |
| [budget-split](budget-split/) | [Budget Split](https://budgetsplit.anything-co.workers.dev/) | Shared expenses |
| [home-kit](home-kit/) | [Home & Community](https://homekit.anything-co.workers.dev/) | Pantry, garden and household inventory |
| [business-lineup](business-lineup/) | [Business Lineup](https://business.anything-co.workers.dev/) | Business directory and tool templates |
| [restaurant-shift](restaurant-shift/) | [Restaurant Shift](https://restaurantshift.anything-co.workers.dev/) | Shift checklists |
| [store-counts](store-counts/) | [Store Counts](https://storecounts.anything-co.workers.dev/) | Shelf counts and restocking |
| [repair-board](repair-board/) | [Repair Board](https://repairboard.anything-co.workers.dev/) | Work orders |
| [operations](operations/) | [Operations Desk](https://operations.anything-co.workers.dev/) | Quotes, bookings, orders and stock |
| [arcade](arcade/) | [Anything Co Arcade](https://arcade.anything-co.workers.dev/) | Games, challenges and community levels |

## Develop and test

Work on a separate branch and keep changes scoped to the relevant app. In a review, include the local route, checks run, screenshots for UI changes, and any migrations or binding changes.

- Browser assets are in `public/` or `anything-co/site/`. Worker handlers are in `src/`. The [brand kit](brand-kit/) supplies shared styling, icons and sharing helpers.
- For `everyday` and `data-desk`, run `npm ci` then `npm run build` inside the app after source changes. For generated pages elsewhere, run that folder’s `make-pages.mjs`, `pages.mjs` or `expansion-pages.mjs` with Node from the app directory. Review regenerated files.
- To update the shared illustrations and layout, edit `brand-kit/suites/` for the six tool collections or `scripts/utility-design.mjs` for the standalone utilities. Regenerate the affected assets with `node brand-kit/suites/sync.mjs` or `node scripts/utility-design.mjs`. Rebuild Everyday after changing its assets so that the offline cache picks them up.
- For directory changes, check both `anything-co/src/default.json` and the owner-edited content in D1. Defaults apply to new installations. Preserve owner edits when adding a migration.
- The following examples check a bundle without deploying and exercise AI and Office using fixtures and local databases. Additional tests live in [checks](checks/) and [office-checks](office-checks/). Check the target origin before running browser or integration tests.

```sh
node scripts/site.mjs dry-run office
node --test checks/ai-handler.test.mjs
node checks/office-meeting-notes.mjs
node office-checks/files-integration.mjs
```

For browser tests, install Python Playwright and Chromium. With Office running on port 3000, run `python checks/office-design.py` and `python checks/office-upgrade-browser.py` to check responsive layouts, the workspace overview and navigation. Run `python checks/office-ai-browser.py` to test the editor and task flows with fixtures. To test the standalone interface without contacting the provider, start `node scripts/site.mjs dev ai 3048` and run `python checks/ai-browser.py` in a second terminal. The optional `--live` flag on that test sends sample text to production and consumes a small amount of the shared quota.

## AI and identity

Office uses the `main` Worker for Google sign-in and the `ai` Worker for `/api/ai`. The assistant sends the selected prompt and recent conversation to the disclosed provider. The two sites share request and daily usage limits.

The local helper omits the Workers AI binding to prevent accidental live inference. A local AI page can show an unavailable provider. For request and response tests, use a mock. In production, Cloudflare Workers AI is the default. The optional [Codebuff SDK bridge](ai/bridge/README.md) needs its own Node host and an authorized developer key. Opening Freebuff Chat is a manual handoff.

## Release one Worker

1. Run the relevant checks and `node scripts/site.mjs dry-run <folder>`. Inspect the reported Worker name and bindings. The helper has no publish command.
2. For an authorized release, confirm the account, active version, secrets and database recovery point. Keep credentials in the deployment environment or Worker secrets. Never commit tokens, local data or production exports.
3. From the app folder, inspect pending migrations with `../linkdesk/node_modules/.bin/wrangler d1 migrations list DB --remote` for D1 apps. Apply reviewed, backward-compatible changes with `../linkdesk/node_modules/.bin/wrangler d1 migrations apply DB --remote`. Club Kit, Creative Studio, Office, Operations Desk and Data Desk share the production `clubkit-data` database with distinct migration tables.
4. Deploy with `../linkdesk/node_modules/.bin/wrangler deploy` from that same folder. For a fresh setup, provision `main` and `ai` before Office. See [main setup](anything-co/README.md) and [LinkDesk setup](linkdesk/README.md) for Google origins and first sign-in.
5. Check the hosted page and the changed flow. Record the deployed version. Rolling back a Worker leaves D1 migrations in place.
