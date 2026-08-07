# Product decisions (owner-approved)
| ID | Decision | Status | Value |
|----|----------|--------|-------|
| D1 | Free-plan limits | OPEN | proposal: 1 concurrent run |
| D2 | $1 per month USD? | OPEN | proposal: yes |
| D3 | Payment provider | OPEN | proposal: Stripe |
| D4 | Billing anchor | OPEN | proposal: per workspace |
| D5 | Launch batch providers | OPEN | proposal: OpenAI + Anthropic |
| D6 | Parsing languages | ASSUMED | TS/JS + Python (tree-sitter) |
| D7 | Retention defaults | OPEN | |
| D8 | Workspace mapping | ASSUMED | 1 Falcone WS per product WS |
| D9 | Public snippets default | OPEN | |
Agents: ASSUMED values may be built against but must stay isolated
behind config so a reversal is cheap.
