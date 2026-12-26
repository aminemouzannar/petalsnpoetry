# Petals & Poetry website

## Run locally

Requires Node.js 20.6 or newer. In PowerShell, start the site with:

```powershell
npm.cmd start
```

Then open http://localhost:4173.

## Connect the live Instagram feed

The gallery uses Instagram's Graph API with Instagram Login. The Instagram account must be a Professional (Business or Creator) account, and the Meta app must grant `instagram_business_basic` access.

1. Create/configure a Meta developer app for Instagram API with Instagram Login and authorize the Petals & Poetry account.
2. Generate a long-lived Instagram access token with `instagram_business_basic` permission.
3. In PowerShell, run `Copy-Item .env.example .env`, then open `.env` locally and set `INSTAGRAM_ACCESS_TOKEN` to that token.
4. Start or restart the site with `npm.cmd start`.

The server keeps the token private and caches the media response for ten minutes. New posts appear on a subsequent page load after the cache expires. Never put the token in `index.html`, share it in chat, or commit `.env`.

For a live deployment, host the Node server and set `INSTAGRAM_ACCESS_TOKEN` as a private environment variable in the hosting provider. A static-only host cannot safely call the authenticated API.