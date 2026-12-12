# SciaticaReset

Quiz site for sciaticareset.com: a 60-second quiz that matches people to an exercise routine pattern, behind a red-flag screen.

- `public/` static site (quiz, brand assets)
- `src/worker.js` Cloudflare Worker: serves the site, `POST /api/lead`, `POST /api/event`
- `migrations/` D1 schema
- `docs/SITE_PLAN.md` site plan and stack choice

```
npm test            # scoring, copy rules, API
npx wrangler dev    # local run with D1 (needs wrangler)
```

Not deployed. Deploying, live payments and anything public need Javon's yes. Never commit secrets: this repo is public.
