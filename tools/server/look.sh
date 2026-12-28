#!/usr/bin/env bash
# Phase 12.1a, step 1: ONLY LOOKS at the server. Installs nothing, writes nothing, stops nothing, restarts nothing.
# Prints one page of facts for planning (no passwords, no keys, no content of any file but the address / port lines of nginx).
# Started by the owner in the Browser terminal of hPanel:
#   curl -fsSL https://raw.githubusercontent.com/gitproductshub/aangan/main/tools/server/look.sh | bash
set -u
export LC_ALL=C
have() { command -v "$1" >/dev/null 2>&1; }
ms() { # time of one connection to an address, in ms
  curl -s -o /dev/null -m 8 -w '%{time_namelookup} %{time_connect}' "https://$1/" 2>/dev/null | awk '{ if ($2 > 0) printf "%d ms", ($2-$1)*1000; else printf "NO" }'
}

echo "===== AANGAN: SERVER KI JAANCH (yahan se copy karein) ====="
. /etc/os-release 2>/dev/null
echo "system : ${PRETTY_NAME:-?} | $(uname -r) | $(uname -m) | user $(id -un)"
echo "cpu/mem: $(nproc) cpu, load $(cut -d' ' -f1-3 /proc/loadavg) | $(free -m | awk '/^Mem/{printf "memory %d MB, free to use %d MB", $2, $7} /^Swap/{printf ", swap %d MB", $2}')"
echo "disk   : $(df -h / | awk 'NR==2{print $2" total, "$4" free"}') | up $(uptime -p 2>/dev/null) | restart waiting: $([ -f /var/run/reboot-required ] && echo yes || echo no)"
echo "tools  : $(for t in nginx apache2 caddy docker podman certbot pm2 ufw fail2ban-client needrestart; do have $t && printf '%s ' "$t"; done)"
have docker && echo "docker : $(docker ps -q 2>/dev/null | wc -l) running"

echo "--- open ports (address port program)"
ss -Htlnp 2>/dev/null | awk '{ n=split($4,a,":"); port=a[n]; addr=$4; sub(":" port "$","",addr); prog="?"; if (match($0,/\(\("[^"]+"/)) prog=substr($0,RSTART+3,RLENGTH-4); print port, addr, prog }' | sort -n -u | awk '{printf "%s %s %s\n",$2,$1,$3}'

echo "--- nginx (only address and port lines)"
if [ -d /etc/nginx ]; then
  for f in /etc/nginx/nginx.conf /etc/nginx/conf.d/*.conf /etc/nginx/sites-enabled/*; do
    [ -f "$f" ] || continue
    lines=$(sed 's/#.*//' "$f" 2>/dev/null | grep -oE '\b(listen|server_name|return|include)[[:space:]]+[^;]+' | tr -s ' \t' ' ' | paste -sd'|' -)
    echo "${f#/etc/nginx/}: $lines"
  done
  echo "nginx runs: $(systemctl is-active nginx 2>/dev/null)"
else echo "no /etc/nginx"; fi

echo "--- certificates, firewall, updates"
echo "certificates: $(ls /etc/letsencrypt/live 2>/dev/null | grep -v README | paste -sd' ' -)"
echo "renewal     : $(systemctl is-active certbot.timer 2>/dev/null) $(systemctl is-active snap.certbot.renew.timer 2>/dev/null)"
have ufw && echo "ufw         : $(ufw status 2>/dev/null | tr -s ' ' | paste -sd';' - | cut -c1-300)"
echo "auto updates: $(systemctl is-active unattended-upgrades 2>/dev/null)"

echo "--- services that are not from Ubuntu itself"
find /etc/systemd/system -maxdepth 1 -type f -name '*.service' -printf '%f ' 2>/dev/null; echo

echo "--- way out (time of one connection)"
echo "Mumbai $(ms s3.ap-south-1.amazonaws.com) | Singapore $(ms s3.ap-southeast-1.amazonaws.com) | images $(ms ghcr.io) | certificate $(ms acme-v02.api.letsencrypt.org) | captcha $(ms challenges.cloudflare.com) | google $(ms oauth2.googleapis.com)"
echo "mail 2525: $(timeout 6 bash -c '</dev/tcp/smtp-relay.brevo.com/2525' 2>/dev/null && echo ok || echo NO) | database 5432 / 6543: $(timeout 6 bash -c '</dev/tcp/aws-0-ap-southeast-1.pooler.supabase.com/5432' 2>/dev/null && echo ok || echo NO) / $(timeout 6 bash -c '</dev/tcp/aws-0-ap-southeast-1.pooler.supabase.com/6543' 2>/dev/null && echo ok || echo NO)"
echo "name   : $(hostname -f 2>/dev/null) -> $(getent ahosts "$(hostname -f 2>/dev/null)" | awk '{print $1}' | sort -u | paste -sd' ' -)"
echo "===== KHATAM (yahan tak copy karein) ====="
