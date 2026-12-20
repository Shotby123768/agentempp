#!/usr/bin/env bash
# Envia o estado atual da branch live/ui e espera a sessão ao vivo devolver os prints.
# Uso: .preview/ver.sh ["mensagem do commit"]
# Os prints ficam em .preview/saida/<hora>-<sha>/ (fora do git).
set -u
cd "$(git rev-parse --show-toplevel)"
MSG="${1:-ajuste de UI}"
git add -A
git -c user.name="Shotby123768" -c user.email="Shotby123768@users.noreply.github.com" commit -qm "$MSG" || true
git push -q fork HEAD:live/ui || { echo "falha no push"; exit 1; }
SHA=$(git rev-parse HEAD); SHORT=${SHA:0:8}
echo "enviado $SHORT; esperando o Mac..."
T0=$(date +%s)
while :; do
  sleep 15
  git fetch -q fork live/preview-out 2>/dev/null || continue
  ST=$(git show FETCH_HEAD:status.json 2>/dev/null) || continue
  if echo "$ST" | grep -q "\"$SHA\"" && ! echo "$ST" | grep -q '"compilando"'; then break; fi
  [ $(( $(date +%s) - T0 )) -gt 1800 ] && { echo "sem resposta em 30 min; a sessão está ligada?"; exit 2; }
done
DIR=".preview/saida/$(date +%H%M%S)-$SHORT"
mkdir -p "$DIR"
git archive FETCH_HEAD | tar -x -C "$DIR"
echo "$ST"
echo "tempo: $(( $(date +%s) - T0 )) s"
echo "pasta: $PWD/$DIR"
ls "$DIR/prints"
