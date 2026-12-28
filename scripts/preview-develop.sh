#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ $# -gt 1 || ( $# -eq 1 && $1 != --migrate ) ]]; then
  echo 'Uso: ./scripts/preview-develop.sh [--migrate]' >&2
  exit 2
fi
if [[ $(git branch --show-current) != develop || -n $(git status --porcelain) ]]; then
  echo 'Se requiere develop sin cambios locales.' >&2
  exit 1
fi
if [[ $(docker compose port web 80) != 127.0.0.1:8088 ]]; then
  echo 'Comprueba que este es el clon de integración y que web está activo en 127.0.0.1:8088.' >&2
  exit 1
fi
git fetch origin develop
if ! git merge-base --is-ancestor HEAD origin/develop; then
  echo 'La rama local contiene commits ajenos a origin/develop. Revisa la divergencia.' >&2
  exit 1
fi
git merge --ff-only origin/develop
docker compose build api web
if [[ ${1:-} == --migrate ]]; then
  docker compose up -d --wait db
  docker compose --profile maintenance run --no-deps --build --rm migrate
fi
docker compose up -d --no-build --no-deps --wait api web
curl -fsS --retry 6 --retry-delay 2 --retry-connrefused http://localhost:8088/api/ready
curl -fsS -o /dev/null http://localhost:8088/
printf '\nVista integrada de develop (%s) en http://localhost:8088\n' "$(git rev-parse --short HEAD)"
