#!/usr/bin/env bash
# The whole of Aangan on one server, next to another product (Phase 12.1a, 28/12/2026; plan: DECISIONS.md).
# In the Browser terminal, as root:   bash aangan.sh install
# Later, by hand:  aangan status | update | rollback | keys | extra | logs [api|web|door|db|files] | remove
#
# Five boxes in Docker, all named aangan-...: door (HTTPS on port 8443), web, api, db (PostgreSQL), files (S3 storage).
# STRICT (owner, 28/12/2026): the other product is never touched. This script never writes to, stops, restarts or reloads
# anything that is not Aangan's: not nginx, not its certificates, not ports 80 / 443. It only asks the other website for its
# start page before and after, to see that it still answers the same.
# Keys stand only in /etc/aangan (root alone can read it). The script does not renew itself: whoever may change the
# repository must not become root here.
set -uo pipefail
export LC_ALL=C
umask 077

REGISTRY=${AANGAN_REGISTRY:-ghcr.io/gitproductshub}
DB_IMAGE=postgres:17-alpine
FILES_IMAGE=versity/versitygw:v1.12.0
ETC=/etc/aangan
VAR=/var/lib/aangan
KEYS=$ETC/api.env
SITE=$ETC/site.env
OWN=$ETC/own.env
NET=aangan
PORT=8443
# How the door proves its name for the certificate: by DNS (the token comes from door.env). Tests set something else.
DOOR_TLS=${DOOR_TLS:-$'\t\tdns duckdns {env.DUCKDNS_TOKEN}\n\t\tresolvers 1.1.1.1 8.8.8.8\n\t\tpropagation_delay 20s'}

say() { printf '%s\n' "$*"; }
ok() { printf '  [ok] %s\n' "$*"; }
die() { printf '\n[RUKA] %s\nIs page ki photo chat me bhej do. Doosre product ko haath nahi lagaya gaya.\n' "$*" >&2; exit 1; }
state() { cat "$VAR/$1" 2>/dev/null; }
has() { docker inspect "$1" >/dev/null 2>&1; }

# ---------- The other product: only looked at ----------
other_names() { cat /etc/nginx/nginx.conf /etc/nginx/conf.d/*.conf /etc/nginx/sites-enabled/* 2>/dev/null | sed 's/#.*//' | grep -oE '\bserver_name[[:space:]]+[^;]+' | sed 's/^server_name//' | tr -s ' \t' '\n' | grep -E '^[A-Za-z0-9.-]+\.[A-Za-z]+$' | sort -u; }
picture() {
  local n
  for n in $(other_names) 127.0.0.1; do
    curl -s -o /dev/null -m 10 -w "$n 80 %{http_code} %{redirect_url}\n" --resolve "$n:80:127.0.0.1" "http://$n/"
    curl -sk -o /dev/null -m 10 -w "$n 443 %{http_code} %{redirect_url}\n" --resolve "$n:443:127.0.0.1" "https://$n/"
  done
}
same_as_before() { # one slow answer is no reason to stop: looked at 3 times
  local i
  for i in 1 2 3; do [ "$(picture)" = "$BEFORE" ] && return 0; sleep $((i * 4)); done
  diff <(echo "$BEFORE") <(picture)
  return 1
}

# ---------- 1. Docker ----------
install_docker() {
  if ! command -v docker >/dev/null; then
    command -v apt-get >/dev/null || die "apt-get nahi mila"
    say "  Docker laga raha hoon (1-3 minute)..."
    # Ubuntu 24.04 likes to restart other programs after an install: switched off for this install.
    export DEBIAN_FRONTEND=noninteractive NEEDRESTART_SUSPEND=1 NEEDRESTART_MODE=l
    apt-get update -qq || die "apt-get update nahi chala"
    local plan
    plan=$(apt-get install -s --no-install-recommends docker.io) || die "Docker ka plan nahi bana"
    # "Inst name [old version]" = an upgrade, "Remv" = something goes away: both could touch the other product.
    if grep -E '^Remv |^Inst [^ ]+ \[' <<<"$plan"; then die "Docker lagane se purane program badalte, isliye nahi lagaya"; fi
    mkdir -p /etc/docker
    # Nothing Docker opens is open to the internet by accident; logs cannot fill the disk.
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
ask() { # name, where from, pattern, what is wrong, show? -> ANSWER
  local line
  local had
  had=$(sed -n "s/^$1=//p" "$ETC/asked.env" 2>/dev/null)
  while :; do
    printf '\n%s\n  (%s)\n  yahan paste karke Enter%s: ' "$1" "$2" "${had:+ (sahi hai to khaali Enter)}"
    if [ "${5:-}" = show ]; then IFS= read -r line || die "adhoora reh gaya"; else IFS= read -rs line || die "adhoora reh gaya"; say ""; fi
    line=$(clean_value "$line"); line=${line:-$had}; line=${line#"$1="}; ANSWER=$(clean_value "$line")
    if [[ $ANSWER =~ $3 ]]; then ok "mil gaya (${#ANSWER} akshar)"; return 0; fi
    say "  Yeh theek nahi lagta: $4. Phir se."
  done
}
duck() { # tells DuckDNS that the name lives on this server; the token goes in through stdin, never seen in the list of programs
  [ "$(curl -s -m 20 -K - <<<"url = \"https://www.duckdns.org/update?domains=$1&token=$2&ip=\"")" = OK ]
}
ask_keys() {
  local name token out
  say ""
  say "Ab 10 cheezein ek-ek karke paste karni hain. Chaabi paste karne par yahan KUCH DIKHTA NAHI, yeh sahi hai."
  while :; do
    ask "DuckDNS ka naam" "jo naam aapne duckdns.org par banaya, jaise aangan-test" '^[A-Za-z0-9-]+(\.duckdns\.org)?$' "sirf naam likho" show
    name=${ANSWER%.duckdns.org}; name=${name,,}
    ask "DuckDNS ka token" "duckdns.org par upar 'token' ke saamne" '^[0-9a-f]{8}-[0-9a-f-]{27}$' "token aisa hota hai: 8 akshar, phir - ke saath tukde"
    token=$ANSWER
    if duck "$name" "$token"; then break; fi
    say "  DuckDNS ne mana kiya: naam ya token galat hai. Dono phir se."
  done
  ok "$name.duckdns.org ab is server par aata hai"
  out="GOOGLE_REDIRECT_URI=https://$name.duckdns.org:$PORT/api/v1/auth/google/callback"$'\n'
  ask GOOGLE_CLIENT_ID "Google Cloud > Google Auth Platform > Clients > Aangan staging" '\.apps\.googleusercontent\.com$' "ant me .apps.googleusercontent.com hota hai"; out+="GOOGLE_CLIENT_ID=$ANSWER"$'\n'
  ask GOOGLE_CLIENT_SECRET "wahi page > Client secrets" '^[^[:space:]]{10,}$' "bahut chhota hai"; out+="GOOGLE_CLIENT_SECRET=$ANSWER"$'\n'
  ask TURNSTILE_SITE_KEY "Cloudflare > Turnstile > Aangan" '^[^[:space:]]{10,}$' "bahut chhota hai"; out+="TURNSTILE_SITE_KEY=$ANSWER"$'\n'
  ask TURNSTILE_SECRET_KEY "Cloudflare > Turnstile > Aangan" '^[^[:space:]]{10,}$' "bahut chhota hai"; out+="TURNSTILE_SECRET_KEY=$ANSWER"$'\n'
  ask BREVO_SMTP_LOGIN "Brevo > SMTP & API > Login" '^[^[:space:]]+@[^[:space:]]+$' "yeh email jaisa hota hai"; out+="BREVO_SMTP_LOGIN=$ANSWER"$'\n'
  ask BREVO_SMTP_KEY "Brevo > SMTP & API > SMTP key" '^[^[:space:]]{10,}$' "bahut chhota hai"; out+="BREVO_SMTP_KEY=$ANSWER"$'\n'
  ask BREVO_FROM "bhejne wale ka naam aur email, jaise Aangan <naam@gmail.com>" '@[^[:space:]]+\.' "isme email hota hai"; out+="BREVO_FROM=$ANSWER"$'\n'
  ask SUPER_ADMIN_EMAIL "aapka email, jisse Super Admin login hoga" '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' "poora email likho" show; out+="SUPER_ADMIN_EMAIL=$ANSWER"$'\n'
  mkdir -p "$ETC"
  printf 'NAME=%s\nHOST=%s.duckdns.org\n' "$name" "$name" > "$SITE"
  printf 'DUCKDNS_TOKEN=%s\n' "$token" > "$ETC/door.env"
  printf '%s' "$out" > "$ETC/asked.env"
}
# Keys Aangan also runs without: support number, error alerts, translation of the Terms. Empty Enter = as it is now.
ask_extra() {
  local n where shape line had out=
  say ""; say "3 cheezein. Jo aapke paas na ho uspar khaali Enter dabao. Paste karne par KUCH DIKHTA NAHI, yeh sahi hai."
  for n in SUPPORT_PHONE SENTRY_DSN GEMINI_API_KEY; do
    case $n in
      SUPPORT_PHONE) where="madad wala number: +91 aur 10 ank"; shape='^\+91[6-9][0-9]{9}$';;
      SENTRY_DSN) where="Sentry > node-nestjs project > Client Keys (DSN)"; shape='^https://[^[:space:]]+@[^[:space:]]+$';;
      *) where="Google AI Studio > API key"; shape='^[^[:space:]]{20,}$';;
    esac
    had=$(sed -n "s/^$n=//p" "$ETC/extra.env" 2>/dev/null)
    while :; do
      printf '\n%s\n  (%s)\n  paste karke Enter, ya khaali Enter: ' "$n" "$where"; IFS= read -rs line || die "adhoora reh gaya"; say ""
      line=$(clean_value "$line"); line=$(clean_value "${line#"$n="}")
      [ "$n" != SUPPORT_PHONE ] || line=${line// /}
      if [ -z "$line" ]; then if [ -n "$had" ]; then ok "wahi rahega"; else say "  [--] khaali chhoda"; fi; line=$had; break; fi
      if [[ $line =~ $shape ]]; then ok "mil gaya (${#line} akshar)"; break; fi
      say "  Yeh theek nahi lagta. Phir se, ya khaali Enter."
    done
    [ -z "$line" ] || out+="$n=$line"$'\n'
  done
  touch "$ETC/extra.env"; cp -p "$ETC/extra.env" "$ETC/extra.old"
  printf '%s' "$out" > "$ETC/extra.env"
}
random() { head -c 48 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 40; }
write_keys() { # what this server makes itself (once: a new HASH_SECRET would lock out everybody) + what he typed
  if [ ! -s "$OWN" ]; then printf 'DB_PASSWORD=%s\nHASH_SECRET=%s\nS3_ID=%s\nS3_SECRET=%s\n' "$(random)" "$(random)" "$(random)" "$(random)" > "$OWN.new" && mv "$OWN.new" "$OWN"; fi
  # shellcheck disable=SC1090 # our own file: letters and digits only
  . "$OWN"
  {
    printf '%s\n' APP_ENV=staging API_DOCS=true TRUST_PROXY_HOPS=1 DATABASE_POOL_MAX=10 DATABASE_SSL=off \
      "DATABASE_URL=postgresql://postgres:$DB_PASSWORD@aangan-db:5432/aangan" "HASH_SECRET=$HASH_SECRET" \
      S3_ENDPOINT=http://aangan-files:7070 S3_REGION=us-east-1 "S3_ACCESS_KEY_ID=$S3_ID" "S3_SECRET_ACCESS_KEY=$S3_SECRET"
    cat "$ETC/asked.env"; [ ! -f "$ETC/extra.env" ] || cat "$ETC/extra.env"
  } > "$KEYS.new" && mv "$KEYS.new" "$KEYS"
  printf 'POSTGRES_DB=aangan\nPOSTGRES_PASSWORD=%s\n' "$DB_PASSWORD" > "$ETC/db.env"
  printf 'ROOT_ACCESS_KEY=%s\nROOT_SECRET_KEY=%s\n' "$S3_ID" "$S3_SECRET" > "$ETC/files.env"
}

# ---------- 3. Boxes ----------
pull() { docker pull -q "$1" >/dev/null 2>&1 || { sleep 5; docker pull -q "$1" >/dev/null 2>&1; }; }
newest() { pull "$REGISTRY/aangan-api:main" && docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.version"}}' "$REGISTRY/aangan-api:main"; }
box() { # name, then the rest of docker run
  local name=$1; shift
  docker run -d --name "$name" --network "$NET" --restart unless-stopped --security-opt no-new-privileges --log-opt max-size=10m --log-opt max-file=3 "$@" >/dev/null
}
store() { # database and files: started once, never replaced by a new version
  local i
  docker network inspect "$NET" >/dev/null 2>&1 || docker network create "$NET" >/dev/null || die "Docker ka network nahi bana"
  if ! has aangan-db; then
    pull "$DB_IMAGE" || die "database download nahi hua"
    box aangan-db --env-file "$ETC/db.env" --shm-size 256m -v aangan-db:/var/lib/postgresql/data "$DB_IMAGE" || die "database shuru nahi hua"
  fi
  if ! has aangan-files; then
    pull "$FILES_IMAGE" || die "file storage download nahi hua"
    box aangan-files --env-file "$ETC/files.env" -v aangan-files:/data "$FILES_IMAGE" --port :7070 posix /data || die "file storage shuru nahi hua"
  fi
  docker start aangan-db aangan-files >/dev/null 2>&1
  for i in $(seq 1 40); do docker exec aangan-db pg_isready -q -h 127.0.0.1 -U postgres -d aangan && return 0; sleep 2; done
  docker logs --tail 10 aangan-db; die "database ne jawab nahi diya (koshish $i)"
}
door_conf() { # version
  cat <<CONF
{
	admin localhost:2019
	auto_https disable_redirects
	servers {
		protocols h1 h2
	}
}
$HOST:443 {
	tls {
$DOOR_TLS
	}
	encode zstd gzip
	request_body {
		max_size 100MB
	}
	handle /api/v1/* {
		reverse_proxy aangan-api-$1:4000 {
			flush_interval -1
		}
	}
	handle {
		reverse_proxy aangan-web-$1:3000
	}
}
CONF
}
point_to() { # let the door send people to this version
  mkdir -p "$VAR/door"
  door_conf "$1" > "$VAR/door/Caddyfile"
  if has aangan-door; then
    docker start aangan-door >/dev/null 2>&1
    docker exec aangan-door caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1 || docker restart -t 3 aangan-door >/dev/null
  else
    pull "$REGISTRY/aangan-door:main" || { say "darwaza download nahi hua"; return 1; }
    box aangan-door --env-file "$ETC/door.env" -p "0.0.0.0:$PORT:443" -v "$VAR/door:/etc/caddy:ro" -v aangan-door:/data "$REGISTRY/aangan-door:main"
  fi
}
answers() { # the version people see through the door on this server, only when all is well
  curl -fsS -k -m 10 --resolve "$HOST:$PORT:127.0.0.1" "https://$HOST:$PORT/api/v1/health/ready" 2>/dev/null | grep -o '"status":"ok".*"version":"[^"]*"' | sed 's/.*"version":"//; s/"$//'
}
drop() { [ -n "$1" ] && docker rm -f "aangan-web-$1" "aangan-api-$1" >/dev/null 2>&1; return 0; }
healthy() { # both programs of this version answer inside
  docker exec "aangan-api-$1" wget -qO- -T 5 http://127.0.0.1:4000/api/v1/health/ready 2>/dev/null | grep -q "\"status\":\"ok\".*\"version\":\"$1\"" &&
    docker exec "aangan-web-$1" wget -qO- -T 5 http://127.0.0.1:3000/app-version 2>/dev/null | grep -q "\"version\":\"$1\""
}
deploy() { # version -> 0 = people see it, 1 = the old one stays
  local v=$1 old i good='' seen=''
  old=$(state current)
  [[ $v =~ ^[0-9a-f]{7}$ ]] || { say "ajeeb version: $v"; return 1; }
  { pull "$REGISTRY/aangan-api:$v" && pull "$REGISTRY/aangan-web:$v"; } || { say "version $v download nahi hua"; return 1; }
  drop "$v"
  box "aangan-api-$v" --cap-drop ALL --env-file "$KEYS" "$REGISTRY/aangan-api:$v" || return 1
  box "aangan-web-$v" --cap-drop ALL -e APP_ENV=staging -e "API_ORIGIN=http://aangan-api-$v:4000" "$REGISTRY/aangan-web:$v" || return 1
  for i in $(seq 1 60); do
    healthy "$v" && { good=1; break; }
    # It stopped by itself 3 times: waiting longer does not help.
    [ "$(docker inspect -f '{{.RestartCount}}' "aangan-api-$v" 2>/dev/null || echo 9)" -ge 3 ] && break
    sleep 3
  done
  if [ -z "$good" ]; then
    say "  Version $v theek se shuru nahi hua (koshish $i). Wajah:"
    docker logs "aangan-api-$v" 2>&1 | sed 's/\x1b\[[0-9;]*m//g' | grep -A6 -iE 'error|failed' | tail -n 8 | cut -c1-240
    [ "$v" = "$old" ] || drop "$v"
    return 1
  fi
  point_to "$v" || return 1
  # The very first time the door still has to get its certificate: that can take some minutes.
  for i in $(seq 1 "$([ -n "$old" ] && echo 20 || echo 120)"); do seen=$(answers); [ "$seen" = "$v" ] && break; sleep 3; done
  if [ "$seen" != "$v" ]; then
    say "Version $v darwaze se nahi khula (koshish $i):"; docker logs aangan-door 2>&1 | grep -E '"(error|warn)"' | tail -n 5 | cut -c1-400
    if [ -n "$old" ] && [ "$old" != "$v" ]; then point_to "$old"; sleep 2; drop "$v"; fi
    return 1
  fi
  if [ "$old" != "$v" ]; then
    echo "$v" > "$VAR/current"
    if [ -n "$old" ]; then echo "$old" > "$VAR/previous"; sleep 5; drop "$old"; fi
  fi
  tidy
}
tidy() { # the images of this and the last version stay; nothing of anybody else is touched
  docker images --format '{{.Repository}}:{{.Tag}}' | grep -E "^$REGISTRY/aangan-(api|web):[0-9a-f]{7}$" | grep -vE ":($(state current)|$(state previous))$" | while read -r img; do docker rmi "$img" >/dev/null 2>&1; done
  return 0
}

# ---------- 4. New versions by themselves ----------
install_timer() {
  [ "$0" -ef /usr/local/sbin/aangan ] || install -m 755 "$0" /usr/local/sbin/aangan || die "script save nahi hui"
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
OnActiveSec=2min
OnBootSec=2min
OnUnitInactiveSec=2min
[Install]
WantedBy=timers.target
UNIT
  chmod 644 /etc/systemd/system/aangan-update.*
  { systemctl daemon-reload && systemctl enable --now aangan-update.timer >/dev/null 2>&1; } || die "naye version dekhne ki ghadi nahi lagi"
  ok "Naye version ab khud aayenge"
}

load_site() { [ -f "$SITE" ] || die "Aangan abhi laga nahi hai"; HOST=$(sed -n 's/^HOST=//p' "$SITE"); }
only_one() { mkdir -p "$VAR"; exec 9>"$VAR/lock"; flock -w "$1" 9 || { [ "$1" = 1 ] && exit 0; die "ek aur kaam chal raha hai, 5 minute baad phir chalao"; }; }

[ "$(id -u)" = 0 ] || die "root se chalana hai"
case "${1:-}" in
  install)
    only_one 300
    say "===== AANGAN lagana shuru ====="
    free=$(free -m | awk '/^Mem/{print $7}'); disk=$(df -Pm /var | awk 'NR==2{print $4}')
    ok "$(. /etc/os-release; echo "$PRETTY_NAME") | khaali memory $free MB | khaali disk $((disk / 1024)) GB"
    if [ -z "$(state current)" ]; then
      [ "$free" -ge 1500 ] || die "memory kam hai"
      [ "$disk" -ge 8000 ] || die "disk me jagah kam hai"
      if ! { command -v docker >/dev/null && has aangan-door; }; then ss -Hltn | grep -qE "[:.]$PORT " && die "darwaza $PORT kisi aur ke paas hai"; fi
    fi
    BEFORE=$(picture)
    ok "Doosre product ka jawab likh liya (sirf dekha): $(other_names | paste -sd' ' -)"
    say "1/4 Docker"; install_docker
    same_as_before || die "Docker lagne ke baad doosra product alag jawab de raha hai"
    ok "Doosra product pehle jaisa chal raha hai"
    say "2/4 Chaabiyan (keys)"
    if [ -s "$ETC/asked.env" ] && [ -s "$SITE" ]; then ok "pehle se hain (badalne ke liye: aangan keys)"; else ask_keys; fi
    load_site; write_keys
    say "3/4 Database aur files"; store; ok "dono chal rahe hain"
    say "4/4 Website aur back end (2-5 minute, ruko)"
    v=$(newest) && [ -n "$v" ] || die "Aangan ka version download nahi hua"
    deploy "$v" || die "Aangan shuru nahi hua. Upar kisi KEY ka naam ho to use theek karne ke liye:  bash $0 keys  aur phir  bash $0 install"
    install_timer
    same_as_before || { docker stop aangan-door >/dev/null; die "Doosra product alag jawab de raha hai, isliye Aangan ka darwaza band kar diya"; }
    ok "Doosra product pehle jaisa chal raha hai"
    if curl -fsS -m 15 -o /dev/null --resolve "$HOST:$PORT:127.0.0.1" "https://$HOST:$PORT/" 2>/dev/null; then ok "HTTPS certificate sahi hai"; else say "  [dhyan] HTTPS certificate abhi nahi aaya. 5 minute baad: aangan status"; fi
    say ""; say "===== HO GAYA: https://$HOST:$PORT  (version $v) =====";;
  keys)
    load_site; only_one 300; ask_keys; load_site; write_keys
    docker rm -f aangan-door >/dev/null 2>&1
    v=$(state current); if [ -n "$v" ]; then deploy "$v" || die "nayi keys ke saath shuru nahi hua"; fi
    ok "Nayi keys lag gayi: https://$HOST:$PORT";;
  extra)
    load_site; only_one 300
    v=$(state current); [ -n "$v" ] || die "Aangan abhi laga nahi hai"
    ask_extra
    # The saved copy must know about these keys too, or its next "keys" would leave them out.
    [ "$0" -ef /usr/local/sbin/aangan ] || install -m 755 "$0" /usr/local/sbin/aangan || die "script save nahi hui"
    write_keys; say ""; say "Aangan in keys ke saath shuru ho raha hai (1 minute, ruko)"
    if ! deploy "$v"; then
      mv "$ETC/extra.old" "$ETC/extra.env"; write_keys; deploy "$v"
      die "in keys ke saath shuru nahi hua, isliye pehle wali keys wapas laga di"
    fi
    rm -f "$ETC/extra.old"
    say ""; say "===== HO GAYA: https://$HOST:$PORT =====";;
  update)
    load_site; only_one 1
    v=$(newest) && [ -n "$v" ] || { say "naya version nahi dekh saka"; exit 0; }
    # A version that did not start, or that was taken back by hand, is not tried again; the next one is.
    if [ "$v" = "$(state current)" ] || [ "$v" = "$(state skip)" ]; then exit 0; fi
    say "naya version $v"
    if deploy "$v"; then say "version $v chalu"; else echo "$v" > "$VAR/skip"; say "version $v nahi chala, purana $(state current) chal raha hai"; exit 1; fi;;
  rollback)
    load_site; only_one 300
    old=$(state current); v=$(state previous)
    [ -n "$v" ] || die "pichhla version nahi hai"
    deploy "$v" || die "pichhla version shuru nahi hua"
    echo "$old" > "$VAR/skip"; ok "Wapas version $v par ($old khud nahi aayega, agla naya aayega)";;
  status)
    load_site
    say "pata: https://$HOST:$PORT | version: $(state current) | pichhla: $(state previous) | chhoda hua: $(state skip) | jawab: $(answers)"
    curl -fsS -m 15 -o /dev/null --resolve "$HOST:$PORT:127.0.0.1" "https://$HOST:$PORT/" && ok "HTTPS certificate sahi hai"
    docker ps -a --filter name=^/aangan- --format '{{.Names}} | {{.Status}}'
    free -m | awk '/^Mem/{print "khaali memory " $7 " MB"}'; df -h /var | awk 'NR==2{print "khaali disk " $4}';;
  logs)
    load_site
    case "${2:-api}" in api | web) n=aangan-${2:-api}-$(state current);; door | db | files) n=aangan-$2;; *) die "api, web, door, db ya files";; esac
    docker logs --tail 80 "$n" 2>&1;;
  remove)
    # Takes Aangan off this server, with its database and files. Docker itself and the other product stay as they are.
    load_site
    printf 'Aangan aur uska SAARA data is server se hat jayega. Pakka ho to HATAO likho: '; read -r line; [ "$line" = HATAO ] || die "kuch nahi hataya"
    only_one 300
    systemctl disable --now aangan-update.timer >/dev/null 2>&1; rm -f /etc/systemd/system/aangan-update.service /etc/systemd/system/aangan-update.timer; systemctl daemon-reload
    drop "$(state current)"; docker rm -f aangan-door aangan-db aangan-files >/dev/null 2>&1
    docker volume rm aangan-door aangan-db aangan-files >/dev/null 2>&1; docker network rm "$NET" >/dev/null 2>&1
    docker images --format '{{.Repository}}:{{.Tag}}' | grep "^$REGISTRY/aangan-" | while read -r img; do docker rmi "$img" >/dev/null 2>&1; done
    rm -rf "$VAR" "$ETC" /usr/local/sbin/aangan
    ok "Aangan hat gaya";;
  *) say "aangan install | status | update | rollback | keys | extra | logs [api|web|door|db|files] | remove";;
esac
