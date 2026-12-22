.DEFAULT_GOAL := help
.PHONY: help install start dev build preview test lint check clean

PORT ?= 5173
NPM  ?= npm
OPEN ?= --open

# Installed dependencies, refreshed whenever package-lock.json changes.
DEPS := node_modules/.package-lock.json

help: ## Show this help
	@awk 'BEGIN {FS = ":.*## "} /^[a-zA-Z_-]+:.*## / {printf "  \033[36m%-10s\033[0m %s\n", $$1, $$2}' $(MAKEFILE_LIST)
	@echo ""
	@echo "  Defaults to http://localhost:$(PORT). Change the port with PORT=3000,"
	@echo "  or keep the browser closed with OPEN="

$(DEPS): package.json package-lock.json
	$(NPM) ci
	@touch $@

install: $(DEPS) ## Install dependencies (only when the lockfile changed)

start: $(DEPS) ## Start the dev server and open it in the browser
	$(NPM) run dev -- --port $(PORT) $(OPEN)

dev: start ## Alias for start

build: $(DEPS) ## Build the production bundle into dist/
	$(NPM) run build

preview: build ## Build, then serve the production bundle
	$(NPM) run preview -- --port $(PORT) $(OPEN)

test: $(DEPS) ## Run the unit tests
	$(NPM) test

lint: $(DEPS) ## Run ESLint
	$(NPM) run lint

check: lint test build ## Lint, test and build (run before committing)

clean: ## Remove dist/ and node_modules/
	rm -rf dist node_modules
