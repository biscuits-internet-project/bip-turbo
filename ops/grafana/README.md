# Grafana Cloud

Stack: https://playfulfennec1443.grafana.net (personal account). Metrics and logs for the whole box come from one Grafana Alloy container managed in the `doncote/hetzner` repo, along with the contact points, the notification policy and the box-wide alerts (low memory, disk low, out-of-memory kill, monitoring agent stopped, `Backup failed`, in folder `hetzner`). This folder holds only bip's own rules and dashboard. The conventions every app follows are in [`docs/app-monitoring.md`](https://github.com/doncote/hetzner/blob/main/docs/app-monitoring.md) in `doncote/hetzner`.

## Pushing

```bash
ops/grafana/push            # push rules and dashboard
ops/grafana/push --dry-run  # print the requests without sending
```

(`bun run grafana:push` does the same.) Run it from this repo's folder: bip's Doppler setup is scoped to it, and `push` reads `GRAFANA_CLI_TOKEN` from Doppler `bip/prd_hetzner`. The token is a service account (Editor) for dashboards and alerts. It is never on the server.

`push` creates folder `bip` if it is missing, replaces each rule group whole (a rule deleted from `alert-rules.json` is deleted in Grafana), and overwrites the dashboard.

## Files

- `bip-overview.json`: the "bip: overview" dashboard (uid `bip-overview`, folder `bip`). Edit it in Grafana, then export it here with **Share → Export → Save to file**.
- `alert-rules.json`: the alert rules, each labeled `app: bip`. Group `bip` runs every minute; group `bip-slow` runs every 15 minutes. Rules email through the `email` contact point unless listed under Paging.
- `push`: pushes both files.

## Rules

Titles follow the shared convention:

- `App error burst` (group `bip`): 5 or more `level: error` lines from the app in 10 minutes.
- `New app error` (group `bip-slow`): an error message not logged in the 7 days before the last hour. It looks back 7 days, so it runs every 15 minutes. `handleError` in `entry.server.tsx` logs uncaught errors as `Uncaught server error: <type>: <message>`, so they group and alert the same way. Errors are grouped by log message and error type, not the full text, because that text can contain IDs.
- `Site returning errors`: 10 or more 5xx responses from kamal-proxy (service `bip-web-web`) in 10 minutes. The threshold is higher than the other apps (5) because bip's traffic is much higher.
- `Site unreachable`: the `bip-healthcheck` uptime check failing or reporting nothing.
- `Nightly backup missing`: no nightly Postgres backup upload logged in 26 hours.
- `Postgres down`, `Redis down`.

bip-specific rules: `Weekly Supabase auth backup missing` (paused until that backup has logged its first run), `Postgres connections high`, `Postgres long transaction`, `Postgres memory high`.

Backup failures (`ERROR` in any backup log) alert from the box-wide `Backup failed` rule in `doncote/hetzner`; the missed-backup rules stay here.

## Paging

`Site returning errors`, `Site unreachable`, `Postgres down` and `Redis down` from folder `bip` page through Grafana IRM: schedule `bip on-call` → escalation chain `bip-page` → contact point `page`, which also emails. The schedule and chain are configured in Grafana; the contact point and notification policy are in `doncote/hetzner`. Everything else is email only.

## Browser errors

The `Browser errors` dashboard table shows what visitors' browsers report to `/api/client-errors`. These are logged as warnings because anyone can post to that endpoint, so they don't trigger the app error alerts.

## Uptime check

Synthetic Monitoring check `bip-healthcheck` requests `/healthcheck` every 5 minutes from Ohio and Oregon. It is defined in `doncote/hetzner` (`grafana/checks/`) with the other apps' checks and applied with `gcx`. It uses `/healthcheck` because Cloudflare can serve `/` from cache while the server is down.
