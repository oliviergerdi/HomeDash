#!/usr/bin/env bash
# Fixed read-only export. Never export environment variables or health-check logs.
set -euo pipefail
temp_dir=$(mktemp -d)
trap 'rm -rf "$temp_dir"' EXIT
docker_status=ok
tailscale_status=ok
errors='[]'
printf '[]' > "$temp_dir/containers"
printf '[]' > "$temp_dir/events"
printf '{}' > "$temp_dir/tailscale"
if ids=$(timeout 3 docker ps -aq 2>/dev/null); then
    if [[ -n "$ids" ]]; then
        mapfile -t container_ids <<< "$ids"
        if ! timeout 4 docker inspect --format '{"id":{{json .Id}},"name":{{json .Name}},"image":{{json .Config.Image}},"state":{"status":{{json .State.Status}},"running":{{json .State.Running}},"exit_code":{{json .State.ExitCode}},"finished_at":{{json .State.FinishedAt}},"health":{{if .State.Health}}{{json .State.Health.Status}}{{else}}null{{end}}},"labels":{"project":{{json (index .Config.Labels "com.docker.compose.project")}},"service":{{json (index .Config.Labels "com.docker.compose.service")}},"replica":{{json (index .Config.Labels "com.docker.compose.container-number")}}}}' "${container_ids[@]:0:500}" 2>/dev/null | jq -s 'map(.name |= ltrimstr("/"))' > "$temp_dir/containers"; then
            docker_status=error; printf '[]' > "$temp_dir/containers"
        fi
    fi
else docker_status=error; fi
now=$(date +%s)
if ! timeout 2 docker events --since "$((now-180))" --until "$now" --filter type=container --filter event=stop --filter event=die --format '{{json .}}' 2>/dev/null | jq -s 'map({id:.Actor.ID,action:.Action,time:.time}) | .[-1000:]' > "$temp_dir/events"; then
    printf '[]' > "$temp_dir/events"
fi
if ! timeout 3 tailscale status --json 2>/dev/null | jq '{BackendState, Self:(.Self|{ID,HostName,Online,TailscaleIPs,PrimaryRoutes}), Peer:(.Peer // {} | with_entries(.value |= {ID,HostName,DNSName,Online,Active,LastSeen,CurAddr,Relay,PeerRelay,TailscaleIPs,PrimaryRoutes}))}' > "$temp_dir/tailscale"; then
    tailscale_status=error; printf '{}' > "$temp_dir/tailscale"
fi
if [[ "$docker_status" != ok || "$tailscale_status" != ok ]]; then errors='["Some host metadata is unavailable"]'; fi
jq -n --argjson ts "$now" --arg ds "$docker_status" --arg tss "$tailscale_status" --argjson errors "$errors" \
    --slurpfile containers "$temp_dir/containers" --slurpfile events "$temp_dir/events" --slurpfile tsstate "$temp_dir/tailscale" \
    '{schema_version:1,sampled_at:$ts,docker:{status:$ds,containers:$containers[0],events:$events[0]},tailscale:{status:$tss,state:$tsstate[0]},errors:$errors}'
