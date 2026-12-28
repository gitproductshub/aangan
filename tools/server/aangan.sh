#!/usr/bin/env bash
# Aangan on the owner's own server, next to another product (Phase 12.1a, 28/12/2026; plan: DECISIONS.md).
# Started by the owner in the Browser terminal, as root:   aangan.sh install <name of the server>
# Later, by hand:  aangan status | keys | update | rollback | logs [api|web|proxy] | remove
#
# What it never does: stop, restart or change anything that is not Aangan's. In the web server (nginx) that is already there it
# adds ONE file of its own and says "reload"; the other product is looked at before and after, and when anything about it is
# different the file is taken out again. Keys stand only in /etc/aangan/api.env (root alone can read it).
# This script does not renew itself: whoever may change the repository must not become root here.
# NOT READY (28/12/2026): the part with nginx goes out, Aangan gets a door of its own (DECISIONS.md "STRICT (owner)").
echo "Yeh script abhi taiyaar nahi hai. Kuch nahi kiya."; exit 1
set -uo pipefail
export LC_ALL=C
umask 077

REGISTRY=${AANGAN_REGISTRY:-ghcr.io/gitproductshub}
PROXY_IMAGE=nginx:stable-alpine
ETC=/etc/aangan
VAR=/var/lib/aangan
KEYS=$ETC/api.env
SITE=$ETC/site.env
ACME=/var/www/aangan-acme

REQUIRED=(DATABASE_URL HASH_SECRET TURNSTILE_SITE_KEY TURNSTILE_SECRET_KEY GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET BREVO_SMTP_LOGIN BREVO_SMTP_KEY BREVO_FROM
  S3_ENDPOINT S3_REGION S3_ACCESS_KEY_ID S3_SECRET_ACCESS_KEY)
OPTIONAL=(SUPER_ADMIN_EMAIL SENTRY_DSN SUPPORT_PHONE SUPPORT_WHATSAPP GEMINI_API_KEY OLA_MAPS_API_KEY GOOGLE_MAPS_BROWSER_KEY GOOGLE_MAPS_SERVER_KEY
  RECAPTCHA_SITE_KEY RECAPTCHA_SECRET_KEY S3_BUCKET MAP_CLIENT_NAME BREVO_SMTP_PORT APP_MIN_BUILD APP_BLOCKED_VERSIONS)

say() { printf '%s\n' "$*"; }
ok() { printf '  [ok] %s\n' "$*"; }
die() { printf '\n[RUKA] %s\nYeh poora likha hua chat me bhej do. Aapka doosra product chhua nahi gaya.\n' "$*" >&2; exit 1; }
state() { cat "$VAR/$1" 2>/dev/null; }

# ---------- 1. Docker ----------
install_docker() {
  if ! command -v docker >/dev/null; then
    command -v apt-get >/dev/null || die "apt-get nahi mila"
    say "Docker laga raha hoon (1-3 minute)..."
    # Ubuntu 24.04 likes to restart other programs after an install: switched off for this install.
    export DEBIAN_FRONTEND=noninteractive NEEDRESTART_SUSPEND=1 NEEDRESTART_MODE=l
    apt-get update -qq || die "apt-get update nahi chala"
    local plan
    plan=$(apt-get install -s --no-install-recommends docker.io) || die "Docker ka plan nahi bana"
    # "Inst name [old version]" = an upgrade, "Remv" = something goes away: both could touch the other product.
    if grep -qE '^Remv |^Inst [^ ]+ \[' <<<"$plan"; then grep -E '^Remv |^Inst [^ ]+ \[' <<<"$plan"; die "Docker lagane se purane program badalte, isliye nahi lagaya"; fi
    mkdir -p /etc/docker
    # Nothing Docker opens is ever open to the internet by accident; logs cannot fill the disk.
    [ -e /etc/docker/daemon.json ] || printf '%s\n' '{ "ip": "127.0.0.1", "live-restore": true, "log-driver": "json-file", "log-opts": { "max-size": "10m", "max-file": "3" } }' > /etc/docker/daemon.json
    apt-get install -y -qq --no-install-recommends docker.io >/dev/null || die "Docker nahi laga"
  fi
  docker info >/dev/null 2>&1 || die "Docker chal nahi raha"
  ok "Docker taiyaar"
}

# ---------- 2. Keys ----------
clean_value() { # spaces, CR and one pair of outer quotes go away
  local v=${1//$'\r'/}
  v=${v//$'\e[200~'/}; v=${v//$'\e[201~'/}
  v="${v#"${v%%[![:space:]]*}"}"; v="${v%"${v##*[![:space:]]}"}"
  if [[ ${#v} -ge 2 && ( $v == \"*\" || $v == \'*\' ) ]]; then v=${v:1:${#v}-2}; fi
  printf '%s' "$v"
}
known() { local n; for n in "${REQUIRED[@]}" "${OPTIONAL[@]}"; do [ "$n" = "$1" ] && return 0; done; return 1; }

declare -A VALUE=()
read_keys_file() {
  local line
  [ -f "$KEYS" ] || return 0
  while IFS= read -r line; do known "${line%%=*}" && VALUE[${line%%=*}]=${line#*=}; done < "$KEYS"
}
ask_keys() {
  local line name v n
  read_keys_file
  say ""
  say "Render ki saari keys ek saath paste karo (NAAM=value wali lines). Likha hua yahan DIKHEGA NAHI, yeh sahi hai."
  say "Paste ke baad ek baar Enter, phir  END  likho aur Enter dabao."
  while IFS= read -rs line; do
    line=$(clean_value "$line"); line=${line#export }
    [ "$line" = END ] && break
    [[ $line == *=* && $line != \#* ]] || continue
    name=$(clean_value "${line%%=*}")
    v=$(clean_value "${line#*=}")
    [ -n "$v" ] && known "$name" && VALUE[$name]=$v
  done
  for n in "${REQUIRED[@]}"; do
    while [ -z "${VALUE[$n]:-}" ]; do
      printf '%s nahi mila. Sirf iski value paste karo aur Enter (dikhega nahi): ' "$n"
      IFS= read -rs line || die "keys poori nahi mili"
      say ""
      v=$(clean_value "$line"); v=${v#"$n="}
      VALUE[$n]=$(clean_value "$v")
    done
  done
  [[ ${VALUE[DATABASE_URL]} =~ ^postgres(ql)?:// ]] || { unset 'VALUE[DATABASE_URL]'; die "DATABASE_URL postgresql:// se shuru hona chahiye. 'keys' dobara chalao"; }
  [ ${#VALUE[HASH_SECRET]} -ge 32 ] || die "HASH_SECRET adhoora hai. Render se poora copy karke dobara chalao"
  write_keys
  for n in "${REQUIRED[@]}" "${OPTIONAL[@]}"; do [ -n "${VALUE[$n]:-}" ] && ok "$n mil gaya (${#VALUE[$n]} akshar)"; done
}
write_keys() {
  local n
  mkdir -p "$ETC"
  {
    # 4: Render's copy, this one and the next version during a change share the 15 connections of the free database.
    printf '%s\n' APP_ENV=staging API_DOCS=true TRUST_PROXY_HOPS=1 DATABASE_POOL_MAX=4 "GOOGLE_REDIRECT_URI=https://$HOST/api/v1/auth/google/callback"
    for n in "${REQUIRED[@]}" "${OPTIONAL[@]}"; do [ -n "${VALUE[$n]:-}" ] && printf '%s=%s\n' "$n" "${VALUE[$n]}"; done
  } > "$KEYS.new" && chmod 600 "$KEYS.new" && mv "$KEYS.new" "$KEYS"
}
# HASH_SECRET must be the one the numbers in the database were hidden with; else logins and phones break without a word.
check_hash() {
  local out
  out=$(docker run --rm --env-file "$KEYS" --entrypoint node "$1" --input-type=module -e '
    import pg from "pg";
    const { decryptText } = await import("/repo/apps/api/dist/common/crypto.js");
    const { buildPoolConfig } = await import("/repo/apps/api/dist/database/pool-config.js");
    const pool = new pg.Pool(buildPoolConfig(process.env.DATABASE_URL, process.env.DATABASE_SSL ?? "verify", 1));
    try {
      const { rows } = await pool.query("SELECT phone_encrypted p FROM users WHERE phone_encrypted IS NOT NULL ORDER BY created_at LIMIT 20");
      const good = rows.filter((r) => decryptText(process.env.HASH_SECRET, "phone", r.p) !== null).length;
      console.log(rows.length === 0 ? "EMPTY" : good > 0 ? "SAME" : "OTHER");
    } catch (e) { console.log("DB " + (e.code ?? e.message)); }
    await pool.end();' 2>&1 | tail -n 1)
  case "$out" in
    SAME) ok "Database khula, HASH_SECRET wahi hai jo Render par hai";;
    EMPTY) ok "Database khula (abhi koi number nahi, HASH_SECRET ki jaanch nahi ho saki)";;
    OTHER) die "HASH_SECRET Render wala nahi hai. Render se dobara copy karke:  aangan keys";;
    *) die "Database nahi khula (${out:0:120}). DATABASE_URL Render se dobara copy karke:  aangan keys";;
  esac
}

# ---------- 3. Versions ----------
version_of() { docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.version"}}' "$1" 2>/dev/null; }
pull() { docker pull -q "$1" >/dev/null 2>&1 || { sleep 5; docker pull -q "$1" >/dev/null 2>&1; }; }
newest() { pull "$REGISTRY/aangan-api:main" || return 1; version_of "$REGISTRY/aangan-api:main"; }

box() { # name, network, alias, memory, rest
  local name=$1 net=$2 alias=$3 mem=$4; shift 4
  docker run -d --name "$name" --network "$net" --network-alias "$alias" --restart unless-stopped --memory "$mem" --cpus 1.5 --pids-limit 512 \
    --cap-drop ALL --security-opt no-new-privileges --log-opt max-size=10m --log-opt max-file=3 "$@" >/dev/null
}
drop() { # one version: its two programs and their network
  local v=$1
  [ -n "$v" ] || return 0
  docker rm -f "aangan-web-$v" "aangan-api-$v" >/dev/null 2>&1
  docker network disconnect -f "aangan-$v" aangan-proxy >/dev/null 2>&1
  docker network rm "aangan-$v" >/dev/null 2>&1
}
proxy_conf() {
  # The names are looked up while running (resolver), so a restarted program is found again under its new inner address.
  cat <<CONF
server {
  listen 8080;
  resolver 127.0.0.11 valid=5s ipv6=off;
  client_max_body_size 100m;
  proxy_http_version 1.1;
  proxy_set_header Host \$http_host;
  proxy_set_header Connection "";
  gzip on; gzip_proxied any; gzip_min_length 1000;
  gzip_types application/json application/javascript text/javascript text/css image/svg+xml application/manifest+json;
  set \$api http://aangan-api-$1:4000;
  set \$web http://aangan-web-$1:3000;
  location /api/v1/ { proxy_pass \$api; proxy_buffering off; proxy_request_buffering off; proxy_read_timeout 1h; proxy_send_timeout 10m; }
  location / { proxy_pass \$web; }
}
CONF
}
answers() { # address -> the version /health/ready names, only when all is well
  curl -fsS -m 10 "$1/api/v1/health/ready" 2>/dev/null | grep -o '"status":"ok".*"version":"[^"]*"' | sed 's/.*"version":"//; s/"$//'
}
point_to() { # let the proxy send people to this version
  mkdir -p "$VAR/proxy" && chmod 755 "$VAR" "$VAR/proxy"
  proxy_conf "$1" > "$VAR/proxy/default.conf" && chmod 644 "$VAR/proxy/default.conf"
  if docker inspect aangan-proxy >/dev/null 2>&1; then
    docker network connect "aangan-$1" aangan-proxy 2>/dev/null
    docker exec aangan-proxy nginx -t >/dev/null 2>&1 && docker exec aangan-proxy nginx -s reload >/dev/null 2>&1
  else
    docker run -d --name aangan-proxy --network "aangan-$1" --restart unless-stopped --memory 128m --log-opt max-size=10m --log-opt max-file=3 \
      -p "127.0.0.1:$PORT:8080" -v "$VAR/proxy:/etc/nginx/conf.d:ro" "$PROXY_IMAGE" >/dev/null
  fi
}
deploy() { # version -> 0 = people see it, 1 = the old one stays
  local v=$1 old i seen=''
  old=$(state current)
  [[ $v =~ ^[0-9a-f]{7}$ ]] || { say "ajeeb version: $v"; return 1; }
  pull "$REGISTRY/aangan-api:$v" && pull "$REGISTRY/aangan-web:$v" || { say "version $v download nahi hua"; return 1; }
  [ "$v" = "$old" ] || drop "$v"
  [ "$v" = "$old" ] && { docker rm -f "aangan-web-$v" "aangan-api-$v" >/dev/null 2>&1; }
  docker network inspect "aangan-$v" >/dev/null 2>&1 || docker network create "aangan-$v" >/dev/null || return 1
  box "aangan-api-$v" "aangan-$v" api 1g --env-file "$KEYS" "$REGISTRY/aangan-api:$v" || return 1
  box "aangan-web-$v" "aangan-$v" web 1g -e APP_ENV=staging "$REGISTRY/aangan-web:$v" || return 1
  for i in $(seq 1 60); do
    seen=$(docker exec "aangan-web-$v" wget -qO- -T 5 http://127.0.0.1:3000/api/v1/health/ready 2>/dev/null | grep -o '"version":"[^"]*"' | cut -d'"' -f4)
    [ "$seen" = "$v" ] && break
    sleep 3
  done
  if [ "$seen" != "$v" ]; then
    say "Naya version $v theek se shuru nahi hua:"; docker logs --tail 15 "aangan-api-$v" 2>&1 | cut -c1-300
    [ "$v" = "$old" ] || drop "$v"
    return 1
  fi
  point_to "$v"
  for i in 1 2 3 4 5 6 7 8 9 10; do seen=$(answers "http://127.0.0.1:$PORT"); [ "$seen" = "$v" ] && break; sleep 2; done
  if [ "$seen" != "$v" ]; then
    say "Naya version $v bahar se nahi khula, purana wapas."
    if [ -n "$old" ] && [ "$old" != "$v" ]; then point_to "$old"; sleep 2; drop "$v"; fi
    return 1
  fi
  if [ "$old" != "$v" ]; then
    echo "$v" > "$VAR/current"
    if [ -n "$old" ]; then echo "$old" > "$VAR/previous"; sleep 10; drop "$old"; fi
  fi
  tidy
  return 0
}
tidy() { # keep the images of this and the last version, nothing of anybody else is touched
  local img
  docker images --format '{{.Repository}}:{{.Tag}}' | grep -E "^$REGISTRY/aangan-(api|web):[0-9a-f]{7}$" | grep -vE ":($(state current)|$(state previous))$" | while read -r img; do docker rmi "$img" >/dev/null 2>&1; done
}

# ---------- 4. The web server that is already there ----------
other_names() { grep -rhsoE '^[[:space:]]*server_name[[:space:]]+[^;]+' /etc/nginx/sites-enabled /etc/nginx/conf.d /etc/nginx/nginx.conf --exclude='*aangan*' | sed 's/^[[:space:]]*server_name//' | tr -s ' \t' '\n' | grep -E '^[A-Za-z0-9.-]+\.[A-Za-z]+$' | grep -vx "$HOST" | sort -u; }
picture() { # how the other product answers: code, forwarding and certificate of each of its names, and of the bare server
  local n
  for n in $(other_names); do
    curl -s -o /dev/null -m 10 -w "$n 80 %{http_code} %{redirect_url}\n" --resolve "$n:80:127.0.0.1" "http://$n/"
    curl -sk -o /dev/null -m 10 -w "$n 443 %{http_code} %{redirect_url} %{ssl_verify_result}\n" --resolve "$n:443:127.0.0.1" "https://$n/"
  done
  curl -s -o /dev/null -m 10 -w "bare 80 %{http_code} %{redirect_url}\n" http://127.0.0.1/
  curl -sk -o /dev/null -m 10 -w "bare 443 %{http_code} %{redirect_url}\n" https://127.0.0.1/
  echo | timeout 10 openssl s_client -connect 127.0.0.1:443 2>/dev/null | openssl x509 -noout -subject 2>/dev/null
}
host_conf() { # "first" = only port 80, for getting the certificate; "all" = also 443
  local six80='' six443='' cert=/etc/letsencrypt/live/$HOST
  ss -Hltn | grep -qF '[::]:80 ' && six80='  listen [::]:80;'
  ss -Hltn | grep -qF '[::]:443 ' && six443='  listen [::]:443 ssl;'
  cat <<CONF
# Aangan (made by aangan.sh). Only for the name $HOST; nothing else on this server uses this file.
server {
  listen 80;
$six80
  server_name $HOST;
  location ^~ /.well-known/acme-challenge/ { root $ACME; default_type text/plain; }
  location / { return 301 https://\$host\$request_uri; }
}
CONF
  [ "$1" = all ] || return 0
  cat <<CONF
server {
  listen 443 ssl;
$six443
  server_name $HOST;
  ssl_certificate $cert/fullchain.pem;
  ssl_certificate_key $cert/privkey.pem;
  ssl_protocols TLSv1.2 TLSv1.3;
  client_max_body_size 100m;
  location / {
    proxy_pass http://127.0.0.1:$PORT;
    proxy_http_version 1.1;
    proxy_set_header Host \$host;
    proxy_set_header Connection "";
    proxy_set_header X-Forwarded-For \$remote_addr;
    proxy_set_header X-Forwarded-Proto https;
    proxy_set_header X-Forwarded-Host \$host;
    proxy_buffering off;
    proxy_request_buffering off;
    proxy_read_timeout 1h;
    proxy_send_timeout 10m;
  }
}
CONF
}
take_out() { rm -f "$NGINX_FILE"; nginx -t >/dev/null 2>&1 && systemctl reload nginx; }
put_in() { # writes our file, asks nginx whether all is right, reloads, and looks at the other product again
  local before=$1 kept=''
  [ -f "$NGINX_FILE" ] && kept=$(cat "$NGINX_FILE")
  host_conf "$2" > "$NGINX_FILE"; chmod 644 "$NGINX_FILE"
  if ! nginx -t >/tmp/aangan-nginx.txt 2>&1; then
    if [ -n "$kept" ]; then printf '%s\n' "$kept" > "$NGINX_FILE"; else rm -f "$NGINX_FILE"; fi
    tail -n 5 /tmp/aangan-nginx.txt; die "nginx ne hamari file nahi maani. File hata di, reload nahi hua"
  fi
  systemctl reload nginx || { take_out; die "nginx reload nahi hua, hamari file hata di"; }
  sleep 3
  if [ "$(picture)" != "$before" ]; then
    # Once more: one slow answer of the other product is no reason to stop.
    sleep 5
    if [ "$(picture)" != "$before" ]; then diff <(echo "$before") <(picture); take_out; die "Doosre product ka jawab badla dikha, isliye hamari file turant hata di"; fi
  fi
}
install_front() {
  local before names bad
  command -v nginx >/dev/null || die "nginx nahi mila"
  command -v certbot >/dev/null || die "certbot nahi mila"
  nginx -t >/dev/null 2>&1 || die "nginx ki purani files me pehle se galti hai, isliye kuch nahi joda"
  grep -qE '^[[:space:]]*include[[:space:]]+/etc/nginx/sites-enabled/\*;' /etc/nginx/nginx.conf || die "nginx sites-enabled nahi padhta, mujhe alag tareeka dekhna hoga"
  grep -rlsw -- "$HOST" /etc/nginx/sites-enabled /etc/nginx/conf.d --exclude='*aangan*' && die "Server ka naam nginx me pehle se kisi aur ke paas hai"
  # Our file must be the LAST: nginx gives unknown visitors to the first one, and that has to stay the other product.
  NGINX_FILE=/etc/nginx/sites-enabled/zz-aangan.conf
  bad=$(find /etc/nginx/sites-enabled -mindepth 1 -maxdepth 1 ! -name zz-aangan.conf -printf '%f\n' | awk '$0 > "zz-aangan.conf"')
  [ -z "$bad" ] || die "nginx ki file $bad hamari file ke baad aati hai"
  before=$(picture)
  names=$(other_names | paste -sd' ' -)
  say "Doosra product: ${names:-koi naam nahi mila}. Uska jawab likh liya, baad me milaunga."
  mkdir -p "$ACME" && chmod 755 "$ACME"
  if [ ! -s "/etc/letsencrypt/live/$HOST/fullchain.pem" ]; then
    put_in "$before" first
    ok "Certificate ke liye darwaza khula"
    local account=(--register-unsafely-without-email)
    [ -n "$(find /etc/letsencrypt/accounts -name regr.json 2>/dev/null | head -n 1)" ] && account=()
    if ! certbot certonly --non-interactive --agree-tos "${account[@]}" --webroot -w "$ACME" -d "$HOST" --cert-name "$HOST" --deploy-hook "systemctl reload nginx" >/tmp/aangan-certbot.txt 2>&1; then
      tail -n 12 /tmp/aangan-certbot.txt; take_out; die "HTTPS certificate nahi mila, hamari file hata di"
    fi
    ok "HTTPS certificate mil gaya (khud naya hota rahega)"
  fi
  put_in "$before" all
  ok "Doosra product pehle jaisa hi jawab de raha hai"
}

# ---------- 5. New versions by themselves ----------
install_timer() {
  install -m 755 "$0" /usr/local/sbin/aangan 2>/dev/null || [ "$0" -ef /usr/local/sbin/aangan ] || die "script save nahi hui"
  cat > /etc/systemd/system/aangan-update.service <<'UNIT'
[Unit]
Description=Aangan: fetch a new version
After=docker.service network-online.target
Wants=network-online.target
[Service]
Type=oneshot
ExecStart=/usr/local/sbin/aangan update
UNIT
  cat > /etc/systemd/system/aangan-update.timer <<'UNIT'
[Unit]
Description=Aangan: look for a new version every 2 minutes
[Timer]
OnBootSec=2min
OnUnitInactiveSec=2min
[Install]
WantedBy=timers.target
UNIT
  chmod 644 /etc/systemd/system/aangan-update.*
  systemctl daemon-reload && systemctl enable --now aangan-update.timer >/dev/null 2>&1 || die "naye version dekhne ki ghadi nahi lagi"
  ok "Naye version ab khud aayenge (har 2 minute dekhta hai)"
}

free_port() { local p; for p in $(seq 3910 3929); do ss -Hltn | grep -qE "[:.]$p " || { echo "$p"; return; }; done; }
load_site() { [ -f "$SITE" ] || die "Aangan abhi laga nahi hai"; HOST=$(sed -n 's/^HOST=//p' "$SITE"); PORT=$(sed -n 's/^PORT=//p' "$SITE"); }
only_one() { mkdir -p "$VAR"; exec 9>"$VAR/lock"; flock -w "$1" 9; }

[ "$(id -u)" = 0 ] || die "root se chalana hai"
case "${1:-}" in
  install)
    HOST=${2:-}
    [[ $HOST =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+$ ]] || die "server ka naam likho:  aangan.sh install <naam>"
    only_one 300 || die "ek aur kaam chal raha hai"
    free=$(free -m | awk '/^Mem/{print $7}')
    [ -f "$VAR/current" ] || [ "$free" -ge 1500 ] || die "memory kam hai ($free MB khaali)"
    [ "$(df -Pm /var | awk 'NR==2{print $4}')" -ge 6000 ] || die "disk me jagah kam hai"
    mkdir -p "$ETC"
    if [ -f "$SITE" ]; then PORT=$(sed -n 's/^PORT=//p' "$SITE"); else PORT=$(free_port); fi
    [ -n "$PORT" ] || die "khaali port nahi mila"
    printf 'HOST=%s\nPORT=%s\n' "$HOST" "$PORT" > "$SITE"
    say "1/5 Docker"; install_docker
    say "2/5 Keys"
    if [ -f "$KEYS" ]; then read_keys_file; write_keys; ok "Keys pehle se hain (badalne ke liye: aangan keys)"; else ask_keys; fi
    say "3/5 Aangan ka version"
    v=$(newest) && [ -n "$v" ] || die "Aangan ka version download nahi hua"
    ok "version $v"; check_hash "$REGISTRY/aangan-api:main"
    say "4/5 Aangan chalu (1-3 minute)"
    if [ "$(state current)" != "$v" ] || [ -z "$(answers "http://127.0.0.1:$PORT")" ]; then deploy "$v" || die "Aangan shuru nahi hua"; fi
    ok "Aangan server ke andar chal raha hai"
    say "5/5 Bahar ka darwaza"; install_front; install_timer
    seen=$(answers "https://$HOST")
    [ "$seen" = "$v" ] || die "https://$HOST abhi nahi khula"
    say ""; say "===== HO GAYA: https://$HOST  (version $v) =====";;
  keys)
    load_site; only_one 300 || die "ek aur kaam chal raha hai"
    ask_keys; check_hash "$REGISTRY/aangan-api:main"
    if [ -n "$(state current)" ]; then deploy "$(state current)" || die "nayi keys ke saath shuru nahi hua"; fi
    ok "Nayi keys lag gayi";;
  update)
    load_site; only_one 1 || exit 0
    v=$(newest) && [ -n "$v" ] || { say "naya version nahi dekh saka"; exit 0; }
    [ "$v" = "$(state current)" ] && exit 0
    # A version that did not start, or that was taken back by hand, is not tried again; the next one is.
    [ "$v" = "$(state skip)" ] && exit 0
    say "naya version $v"
    if deploy "$v"; then say "version $v chalu"; else echo "$v" > "$VAR/skip"; say "version $v nahi chala, purana $(state current) chal raha hai"; exit 1; fi;;
  rollback)
    load_site; only_one 300 || die "ek aur kaam chal raha hai"
    old=$(state current); v=$(state previous)
    [ -n "$v" ] || die "pichhla version nahi hai"
    deploy "$v" || die "pichhla version shuru nahi hua"
    echo "$old" > "$VAR/skip"; ok "Wapas version $v par ($old ab khud nahi aayega, agla naya aayega)";;
  status)
    load_site
    say "pata: https://$HOST | version: $(state current) | pichhla: $(state previous) | chhoda hua: $(state skip)"
    say "andar: $(answers "http://127.0.0.1:$PORT") | bahar: $(answers "https://$HOST")"
    docker stats --no-stream --format '{{.Name}} {{.MemUsage}} {{.CPUPerc}}' $(docker ps --format '{{.Names}}' | grep '^aangan-')
    systemctl list-timers aangan-update.timer --no-pager 2>/dev/null | sed -n 2p;;
  logs)
    load_site
    case "${2:-api}" in proxy) n=aangan-proxy;; api|web) n=aangan-${2:-api}-$(state current);; *) die "api, web ya proxy";; esac
    docker logs --tail 80 "$n" 2>&1;;
  remove)
    # Takes Aangan off this server. The database and the files are at Supabase and stay. Docker stays.
    load_site; only_one 300 || die "ek aur kaam chal raha hai"
    systemctl disable --now aangan-update.timer >/dev/null 2>&1; rm -f /etc/systemd/system/aangan-update.*; systemctl daemon-reload
    NGINX_FILE=/etc/nginx/sites-enabled/zz-aangan.conf; [ -f "$NGINX_FILE" ] && take_out
    [ -d "/etc/letsencrypt/live/$HOST" ] && certbot delete --non-interactive --cert-name "$HOST" >/dev/null 2>&1
    drop "$(state current)"; docker rm -f aangan-proxy >/dev/null 2>&1
    rm -rf "$VAR" "$ACME" "$SITE"
    ok "Aangan hat gaya. Keys abhi $KEYS me hain (mitane ke liye: rm $KEYS)";;
  *) say "aangan.sh install <naam> | status | keys | update | rollback | logs [api|web|proxy] | remove";;
esac
