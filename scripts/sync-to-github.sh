#!/usr/bin/env bash
set -euo pipefail

WITH_SNAPSHOT=false
COMMIT_MSG=""

for arg in "$@"; do
  if [ "$arg" = "--with-snapshot" ]; then
    WITH_SNAPSHOT=true
  elif [ -z "$COMMIT_MSG" ]; then
    COMMIT_MSG="$arg"
  else
    COMMIT_MSG="$COMMIT_MSG $arg"
  fi
done

echo "Refreshing AI Knowledge Base index (docs/AUTO_KNOWLEDGE_INDEX.md)..."
npm run kb:update

if [ "$WITH_SNAPSHOT" = true ]; then
  echo "Exporting current local database snapshot to prisma/demo-snapshot.json.gz..."
  npm run db:snapshot:export
fi

if ! git remote get-url origin >/dev/null 2>&1; then
  echo "No GitHub 'origin' remote is configured yet."
  echo "Run: git remote add origin https://github.com/<username>/<repo>.git"
  exit 1
fi

git add -A

if git diff --cached --quiet; then
  echo "Working tree clean — checking if branch needs push..."
else
  if [ -z "$COMMIT_MSG" ]; then
    COMMIT_MSG="Update Samanvay ($(date '+%Y-%m-%d %H:%M'))"
  fi
  git commit -m "$COMMIT_MSG"
fi

CURRENT_BRANCH="$(git rev-parse --abbrev-ref HEAD)"
echo "Pushing branch '$CURRENT_BRANCH' to GitHub origin..."
git push -u origin "$CURRENT_BRANCH"
echo "Done! Changes (and updated Knowledge Base) are on GitHub and Vercel auto-deployment has been triggered."
