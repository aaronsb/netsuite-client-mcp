## Self-documenting Makefile. Run `make` with no args to print this help.
## Each target with a double-hash comment shows up in the list.

.DEFAULT_GOAL := help
.PHONY: help install typecheck lint test build clean outdated check link

help: ## Show this help
	@awk 'BEGIN { FS = ":.*##"; printf "\nUsage:\n  make \033[36m<target>\033[0m\n\nTargets:\n" } \
		/^[a-zA-Z_-]+:.*?##/ { printf "  \033[36m%-12s\033[0m %s\n", $$1, $$2 }' $(MAKEFILE_LIST)
	@echo ""
	@echo "CLI:"
	@echo "  ./ns <command>        Run the dev CLI directly (e.g. ./ns status)"
	@echo "  make link             Symlink ./ns into ~/.local/bin for PATH access"
	@echo ""

install: ## Install npm dependencies
	npm install

typecheck: ## Run TypeScript compiler in check-only mode
	npm run typecheck

lint: typecheck ## Lint the codebase (typecheck-only for now; linter TBD)

test: ## Run tests (not wired yet — see .claude/context/next-session-brief.md)
	@echo "No test framework wired yet. Deferred per next-session-brief.md out-of-scope list."
	@echo "When added, this target will run the suite."
	@exit 0

build: ## Compile TypeScript to dist/
	npm run build

outdated: ## List outdated npm dependencies
	npm outdated || true

clean: ## Remove build output and node_modules
	rm -rf dist node_modules

check: typecheck test ## Quick pre-commit sanity gate (typecheck + tests)

link: ## Symlink ./ns into ~/.local/bin so `ns` is on PATH
	@mkdir -p "$$HOME/.local/bin"
	@ln -sf "$$PWD/ns" "$$HOME/.local/bin/ns"
	@echo "Linked $$HOME/.local/bin/ns -> $$PWD/ns"
	@echo "Make sure ~/.local/bin is on your PATH."
