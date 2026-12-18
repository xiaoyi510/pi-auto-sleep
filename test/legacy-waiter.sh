# Called via /bin/bash -p. Reopen the controlling terminal after Node's nonblocking I/O.
set -eu
exec </dev/tty >/dev/tty 2>&1
saved=$(/bin/stty -g)
# Pi passes a control-character-free session label. Only change the terminal title.
label=$1
restore() {
  printf '\033]0;%s\007' "$label"
  printf '\033[?1004l\033[?2004l'
  /bin/stty "$saved"
}
trap restore EXIT
trap 'exit 1' HUP TERM INT
/bin/stty -echo -icanon min 1 time 0
printf '\033]0;💤 Pi 已进入休眠 · %s\007' "$label"
printf '\033[?2004h\033[?1004h\r\n💤 Pi 已进入休眠 · %s\r\n切回终端或按 Enter 恢复，恢复后再输入。\r\n' "$label"
shift
# Read one byte at a time, including on macOS Bash 3.2. Never evaluate terminal input.
wake=0
pasting=0
sequence=''
while IFS= LC_ALL=C read -rsn1 key; do
  case "$key" in
    $'\033') sequence=$'\033'; continue ;;
    ''|$'\r') if [[ $pasting == 0 ]]; then wake=1; break; fi ;;
  esac
  if [[ -n $sequence ]]; then
    sequence=$sequence$key
    case "$sequence" in
      $'\033[I') if [[ $pasting == 0 ]]; then wake=1; break; fi ;;
      $'\033[200~') pasting=1 ;;
      $'\033[201~') pasting=0 ;;
      $'\033['|$'\033[2'|$'\033[20'|$'\033[200'|$'\033[201') continue ;;
    esac
    sequence=''
  fi
done
[[ $wake == 1 ]] || exit 1
restore
trap - EXIT HUP TERM INT
printf '\r\n正在恢复 Pi…\r\n'
exec "$@"
