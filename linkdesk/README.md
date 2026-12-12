# LinkDesk

LinkDesk is a site for short links, private notes, and two-person live sharing. Random links, private notes, and live shares work as a guest. Creating a custom ending requires Google sign-in. Anyone can follow a short link.

## Publish to your existing Cloudflare Worker

Extract the deployment ZIP and open a terminal in the `linkdesk` folder. Install [Node.js 22 or later](https://nodejs.org/en/download) if needed. Sign in to Cloudflare with access to the `linkdesk` Worker. The Wrangler config selects the account that owns this Worker.

```sh
npm ci
npx wrangler login
npm run publish
```

Wrangler opens the Cloudflare sign-in and authorization page in your browser. When you run the publish command, it creates or reuses the `linkdesk-data` D1 database, applies its schema, and deploys the app to the Worker. The Worker uses Cloudflare Static Assets, D1, and a SQLite-backed Durable Object for its WebSocket connections. These features are available on the Workers Free plan within its quotas.

When publishing finishes, open [LinkDesk](https://linkdesk.anything-co.workers.dev). Create a random link first to confirm the database setup. Switch to **Custom** and use **Continue with Google** to test sign-in.

For an update, run the publish command from the new source folder. It applies the new schema to the existing LinkDesk database. The update gives older links that have no recorded owner a full three-day guest lifetime starting at migration.

## Google sign-in

The Google client ID you supplied is already in `wrangler.json`. In **Google Auth Platform → Clients**, edit that web client and add the following under **Authorized JavaScript origins**.

```text
https://linkdesk.anything-co.workers.dev
```

The Google popup uses a JavaScript callback, so keep **Authorized redirect URIs** empty. For public branding, use **LinkDesk** as the app name and choose a support email you are comfortable showing to users. The site includes a privacy page at `/privacy`. [Google setup guide](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid)

## Run locally

```sh
npm ci
npm run db:local
npm run dev
```

Open `http://localhost:3000`. The local database is separate from Cloudflare's live database. You can try all guest features on localhost. Google sign-in is configured for the published URL.

## Links and notes

- **Short links.** Enter a full URL or a domain such as `v.gd`. LinkDesk uses HTTPS by default. A guest link expires after 72 hours and comes with a private management link for deletion. Sign in before creating a link to choose its expiration, including **No expiration**. In **My links**, you can search, preview, copy, export, or delete links you own. A deleted or expired ending is reserved to protect previously shared links.
- **Private notes.** Choose how long the note can be opened and how many successful reads it allows. The default is one read and a 24-hour expiration. The browser encrypts the note and verifies an optional password before opening it. Keep the separate management link to delete the note early.
- **Live share.** One sender and one recipient connect for up to 10 minutes. Both browsers display a safety code and a countdown. The session closes after the recipient decrypts the message or either person leaves.

## Save a copy of your short links

Sign in and select **My links → Export links** to download `linkdesk-links.json`. The file lists your active short links, destinations, expiration dates, and open counts.
