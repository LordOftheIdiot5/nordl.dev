# Nordl scheduler

Starts every Nordl platform's scheduled GitHub workflows on time.

GitHub's cron is best effort: firings run hours late or are dropped (on 7 Dec 2026 the 06:45 briefing,
the nordl.dev deploy and the 07:20 archive never fired). This Cloudflare Worker runs every five minutes,
works out each job's latest scheduled slot from the same cron lines the workflows declare
(`jobs.json`, 41 workflows in stockwatch, nordl.dev, energy, nordl-crypto and nordl-sentinel), and:

- starts a workflow only if GitHub has no run of it since that slot (a run started by anyone counts,
  so nothing runs twice for one slot; the GitHub cron lines stay as a fallback);
- waits for dependencies: stockwatch briefing → nordl.dev deploy → nordl.dev archive (at most 90 min);
- retries a failed run once, and reports a job that still has no successful run an hour after its slot;
- checks that each site's data is fresh (Stockwatch scan and news, Energy, Crypto daily prices);
- once an hour, checks every feed Nordl One reads (`feeds.json`, 30 files) against a limit set from its
  collector's cadence, and alerts once per late episode with a note when it recovers;
- sends alerts to Telegram when `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` are set;
- serves a read-only `GET /status` (job states and freshness, no secrets).

It replaces the VPS timer that starts the hourly Stockwatch scan (`stockwatch/deploy/stockwatch-scan.timer`).

## One-time setup (owner)

1. Cloudflare Workers Paid ($5/month) — the free plan allows 5 cron triggers per account and all five
   are in use. (Upgrade in the Cloudflare dashboard → Workers & Pages → Plans.)
2. A fine-grained GitHub token: repository access stockwatch, nordl.dev, energy, nordl-crypto,
   nordl-sentinel; permission **Actions: Read and write** (Metadata: read is added automatically).
3. Deploy and store the token as a secret (paste the token when asked; it is never written to a file):

   ```
   cd ops/scheduler
   npx wrangler@4 deploy
   npx wrangler@4 secret put GITHUB_DISPATCH_TOKEN
   ```

   Optional alerts: `npx wrangler@4 secret put TELEGRAM_BOT_TOKEN` and `... TELEGRAM_CHAT_ID`.
4. After a clean day (check `/status`), the VPS timer can be stopped:
   `sudo systemctl disable --now stockwatch-scan.timer`. Leaving it on is harmless: a run already in
   progress or completed for the slot means the scheduler does nothing.

## Changing the schedule

Edit the workflow's own cron line, then regenerate `jobs.json` the same way (repo, workflow file,
cron lines; `after` for dependencies) and redeploy. `node --test ops/scheduler/worker.test.mjs` checks
every line parses and every dependency exists.

## Daily readings without GitHub (`visits.json`)

GitHub stops every job in a private repository when the month's included use is spent. Two of Crypto's daily jobs only
opened an address on crypto.nordl.dev, so the Worker now opens it itself: the daily prices (01:30 UTC) and the stablecoin
supply (03:17 UTC). It tries every five minutes until the answer says the day is stored, stops at midnight UTC, and sends
one alert after an hour without success. `/status` lists them under `visits`. The two workflows remain for a check by hand.
