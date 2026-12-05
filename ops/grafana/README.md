# Grafana Cloud

Stack: https://playfulfennec1443.grafana.net (personal account). Metrics and logs for the whole box come from one Grafana Alloy container managed in the `doncote/hetzner` repo, along with the contact points, the notification policy and the box-wide alerts (low memory, disk low, out-of-memory kill, monitoring agent stopped, in folder `hetzner`). This folder holds only bip's own rules and dashboard.

- `bip-overview.json`: the "bip: overview" dashboard (folder `bip`). Edit it in Grafana, then export it here with **Share → Export → Save to file**. To push this file instead:
  ```bash
  doppler run -p bip -c prd_hetzner --only-secrets GRAFANA_CLI_TOKEN -- sh -c '
    python3 -c "import json; print(json.dumps({\"dashboard\": json.load(open(\"ops/grafana/bip-overview.json\")), \"folderUid\": \"bip\", \"overwrite\": True}))" \
    | curl -s -H "Authorization: Bearer $GRAFANA_CLI_TOKEN" -H "Content-Type: application/json" -d @- https://playfulfennec1443.grafana.net/api/dashboards/db'
  ```

- `alert-rules.json`: the alert rules (folder `bip`, group `bip`, every 1 minute), sent by email through the `email` contact point. The weekly auth backup rule stays paused until that backup has logged its first run. Backup failures (`ERROR` in any backup log) alert from the box-wide `Backup failed` rule in `doncote/hetzner`; the missed-backup rules stay here.

- App errors: `App error burst` and `New app error` email when the app logs `level: error` lines. `New app error` looks back 7 days, so it runs in group `bip-slow` every 15 minutes. `handleError` in `entry.server.tsx` logs uncaught errors as `Uncaught server error: <type>: <message>`, so they group and alert the same way. Both the table and `New app error` group by log message and error type, not the full error text, because that text can contain IDs.

- Browser errors: the `Browser errors` table shows what visitors' browsers report to `/api/client-errors`. These are logged as warnings because anyone can post to that endpoint, so they don't trigger the app error alerts.

- Paging (Grafana IRM; the schedule and escalation chain are configured in Grafana, the contact point and policy in `doncote/hetzner`): schedule `bip on-call` → escalation chain `bip-page` → contact point `page`, which also emails. The notification policy sends `Site returning errors`, `Postgres down`, `Redis down` and `Site unreachable` from folder `bip` to `page`. Everything else is email only.

- Uptime (Synthetic Monitoring, configured in Grafana, not stored here): check `bip-healthcheck` requests `/healthcheck` every 2 minutes from Ohio and Oregon. It uses `/healthcheck` because Cloudflare can serve `/` from cache while the server is down.

Token in Doppler `bip/prd_hetzner`:
- `GRAFANA_CLI_TOKEN`: service account (Editor) for dashboards and alerts. Never on the server.
