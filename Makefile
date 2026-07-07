# Authoring workflow for the static site.
#
# The public site is a read-only static bundle (GitHub Pages); its data is a
# snapshot of the local backend's org tree baked into frontend/public/org.json.
# Edit content/layout locally against `docker compose up`, then:
#
#   make export      # refresh org.json from the running backend
#   git add -A && git commit && git push   # CI builds & deploys to Pages
#
# `GET /api/org` already returns exactly the shape the frontend consumes, so the
# export is just that response, pretty-printed for clean diffs.

BACKEND ?= http://localhost:8080
ORG_JSON := frontend/public/org.json

.PHONY: export
export:
	@curl -sf $(BACKEND)/api/org | jq . > $(ORG_JSON)
	@echo "wrote $(ORG_JSON) ($$(wc -c < $(ORG_JSON) | tr -d ' ') bytes)"
