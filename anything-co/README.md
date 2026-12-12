# Anything Co

The homepage links to LinkDesk and shows the roadmap. Edit the homepage, products, and roadmap at `/admin`. The homepage has its own Cloudflare Worker and D1 database.

## Publish

From the extracted `anything-co` folder, use Node.js 22 or newer.

```sh
npm ci
npm run publish
```

If prompted to authenticate, run `npx wrangler login` with the Cloudflare account used for LinkDesk. The publish script creates or reuses the `anything-co-site` database and applies its migrations. Use the Worker address printed by Wrangler.

In **Google Auth Platform → Clients**, edit the web client you already use for LinkDesk and add `https://main.anything-co.workers.dev` under **Authorized JavaScript origins**. Add the actual Worker address if it differs, and set the matching `PUBLIC_ORIGIN` in `wrangler.json` before publishing. Use the address without a trailing slash.

## Claim the admin account

Generate a setup code in your terminal and store it as a Worker secret.

```sh
openssl rand -hex 24
npx wrangler secret put ADMIN_SETUP_CODE
```

Paste the generated value when Wrangler prompts. Open `/admin` on your published site, enter the same value, and continue with the Google account you want to own Anything Co. The first successful claim records that Google account as the only owner. Later sign-ins use Google alone. Keep the setup code private.

The editor lets you add, remove, and reorder products and roadmap entries. **Publish changes** applies the edited content to the homepage.

## Local preview

```sh
npm ci
npm run db:local
npm run dev
```

The local database is separate from your production database. Live Google sign-in uses the configured `PUBLIC_ORIGIN`.
