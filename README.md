# BRP UGE SRD MCP Server

Unofficial, public, read-only remote **Model Context Protocol (MCP)** server exposing the English edition of the *Basic Roleplaying: Universal Game Engine (BRP UGE)* SRD ([brpugesrd.xyz](https://brpugesrd.xyz)) on Cloudflare Workers.

- **Live MCP endpoint:** `https://mcp.brpugesrd.xyz/mcp` (Streamable HTTP)
- **Landing page:** `https://mcp.brpugesrd.xyz/`
- **Health JSON:** `https://mcp.brpugesrd.xyz/health`
- **Upstream SRD source:** [`raleel/brpugesrd`](https://github.com/raleel/brpugesrd) (`rules/en/` and `LICENSE`)
- **Sister server:** [`mythras-srd-mcp`](https://github.com/raleel/mythras-srd-mcp) (`https://mcp.mythras.net/mcp`)

## Connecting an MCP Client

### Streamable HTTP (VTTs, web clients, agents)
```text
https://mcp.brpugesrd.xyz/mcp
```

### Claude Desktop (via `mcp-remote`)
```json
{
  "mcpServers": {
    "brp-uge-srd": {
      "command": "npx",
      "args": ["mcp-remote", "https://mcp.brpugesrd.xyz/mcp"]
    }
  }
}
```

### Cursor (`.cursor/mcp.json`)
```json
{
  "mcpServers": {
    "brp-uge-srd": {
      "url": "https://mcp.brpugesrd.xyz/mcp"
    }
  }
}
```

### MCP Inspector
```bash
npx @modelcontextprotocol/inspector
```
Select **Streamable HTTP** and connect to `https://mcp.brpugesrd.xyz/mcp`.

## Architecture

Stateless Cloudflare Worker using `@modelcontextprotocol/server` v2 + `createMcpHandler` (`agents/mcp/server`)—no D1, KV, Vectorize, or Durable Objects:

| Component | File | Responsibility |
|---|---|---|
| **Tools** | `src/mcp/server.ts` | `list_chapters`, `list_sections`, `search_rules`, `get_section` (safe 30,000-char cap) |
| **Resources** | `src/mcp/server.ts` | `srd://brp-uge/toc`, `srd://brp-uge/license`, 12 chapter resources, and `srd://brp-uge/sections/{chapterSlug}/{sectionSlug}` |
| **Prompts** | `src/mcp/server.ts` | `explain_rule`, `gm_ruling`, `lookup_stat_block` |
| **Parser** | `src/parser/markdown-parser.ts` | Parses `_sidebar.md`, unescapes BRP heading punctuation (`# 6\. Combat`), splits `H1`–`H4`, keeps `H5`–`H6` intact |
| **Search** | `src/search/search-engine.ts` | Compact tuple-encoded BM25 index (`title` 3x, `breadcrumb` 2x, `body` 1x) with word-boundary snippet centering |
| **Sync Script** | `scripts/sync-srd.ts` | Fetches English chapters + `LICENSE` from `raleel/brpugesrd` (skips unchanged commits unless `--force`) |
| **Worker Entry** | `src/index.ts` | Stateless `createMcpHandler` at `/mcp` with MCP SDK v2 CORS headers, `/` HTML landing page, and `/health` JSON |

## Local Development

```bash
npm install
npm run sync       # Refresh English SRD chapters & rebuild src/generated/
npm run typecheck  # TypeScript check
npm test           # Vitest unit, MCP protocol, and HTTP tests
npm run dev        # Run locally with Wrangler
```

## Deployment & CI/CD

Deployments to `https://mcp.brpugesrd.xyz` are handled directly by **Cloudflare Workers Builds** on push to `main` (no `CLOUDFLARE_API_TOKEN` secret required in GitHub Actions).

`.github/workflows/deploy.yml`:
- **`test`**: runs `npm run typecheck` and `npm test` on PRs and pushes to `main`.
- **`sync`**: runs weekly (and via `workflow_dispatch`), executes `npm run sync`, validates the bundle, and opens a pull request **only** if `src/generated/` changed.

## Security Note on Public CORS / Origin Handling

Because this server is strictly public, unauthenticated, and read-only, `src/index.ts` configures `allowedOriginHostnames: "*"` and permissive CORS headers (including `Mcp-Method` and `Mcp-Name`) so browser VTTs and web MCP clients can connect from any origin. **If authentication, user state, or write tools are ever added, restrict `allowedOriginHostnames` to explicit trusted hostnames and tighten CORS accordingly.**

## ORC License & Attribution

This is an **unofficial** SRD reference server hosting only Licensed Material under the ORC License from [`raleel/brpugesrd`](https://github.com/raleel/brpugesrd).

- **ORC Notice:** This product is licensed under the ORC License held in the Library of Congress at TX 9-307-067 and available online at [www.chaosium.com/orclicense](https://www.chaosium.com/orclicense), [www.azoralaw.com/orclicense](https://www.azoralaw.com/orclicense), [www.paizo.com/orclicense](https://paizo.com/orclicense) and others. All warranties are disclaimed as set forth therein. This product is the original work of Chaosium.
- **Attribution:** *Based on Basic Roleplaying: Universal Game Engine, Written by Jason Durall and Steve Perrin, published by Chaosium Inc., Copyright © 2024 by Chaosium Inc. Based on Basic Roleplaying created by Steve Perrin, Steve Henderson, Warren James, Greg Stafford, Sandy Petersen, Ray Turney, and Lynn Willis.*
- **Trademarks:** *Basic Roleplaying* is the trademark of Chaosium Inc. *Chaosium Inc.* and the Chaosium logo are registered trademarks of Chaosium Inc.
