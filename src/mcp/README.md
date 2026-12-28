# MCP server

`rd-flow mcp` serves the operations in `src/services/` to agents over stdio.

| File          | Role |
| ------------- | ---- |
| `tools.js`    | Tool table: name, description, input schema, service call |
| `server.js`   | Protocol: registers the table, reports progress, picks the project root |
| `run-tool.js` | Runs one call in a child process and kills it on cancellation |
| `worker.js`   | That child process |

To add a tool, add an entry to `tools.js`. Setup, the tool list and the
design rationale are in `docs/mcp-boundaries.md`.
