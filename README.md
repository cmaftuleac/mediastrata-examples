# MediaStrata API and MCP examples

Short, runnable examples for [MediaStrata](https://mediastrata.pro), the AI video dubbing service: upload a video,
order a dub into one or more languages, follow it, and download the dubbed video, audio and subtitles. The same
operations are also tools on MediaStrata's remote MCP server, so an AI assistant can run them for you.

- API reference: https://mediastrata.pro/docs/api
- OpenAPI description: https://mediastrata.pro/openapi.json
- MCP setup: https://mediastrata.pro/docs/mcp
- Developers overview: https://mediastrata.pro/docs

## What is here

| Folder | What it shows |
|---|---|
| [`curl/`](curl/) | The whole flow in plain shell: check the key, estimate, upload, order, poll, download |
| [`python/`](python/) | The same flow in one Python file, standard library only |
| [`node/`](node/) | The same flow in one Node.js file (Node 18+, built-in `fetch`) |
| [`mcp/`](mcp/) | Connecting Claude Code, Cursor, VS Code, Gemini CLI and the MCP Inspector to `https://mediastrata.pro/mcp`, plus a small MCP client in TypeScript |

## Before you start

1. Create an account at https://mediastrata.pro/signup and verify your email.
2. Open your account page and create an API key under *API keys*. It is shown once.
3. Export it:

```sh
export MEDIASTRATA_KEY="msk_..."
```

Every request carries it as `Authorization: Bearer $MEDIASTRATA_KEY`. The base URL is
`https://mediastrata.pro/api/v1`.

## The flow the examples follow

1. `GET /orders/estimate?seconds=…&languages=…` shows what an order would use and cost now (trial minutes first,
   then credit, plan minutes, then pay as you go).
2. `POST /uploads` sends the file as raw bytes (up to 64 MiB; larger files use the resumable upload,
   `POST /uploads/resumable`).
3. `POST /orders` orders the dub. The server checks the file, makes a quote for its checked length, pays it the
   way the account pays (trial, plan, balance, then the saved card) and starts the dub.
4. `GET /orders/{orderId}` until the order has a `jobId` (or stops with a reason), then
   `GET /videos/{videoId}/jobs/{jobId}` until the job is done.
5. `GET /videos/{videoId}/jobs/{jobId}/outcomes` lists the delivered files per language, and
   `GET /videos/{videoId}/jobs/{jobId}/media/{outputId}/link` gives a 15-minute download link for each.

Placing an order spends minutes or money. Every example prints the estimate and asks before it orders. The list
price is USD 4.00 per source minute per target language; new accounts get a free trial (see
https://mediastrata.pro/pricing).

A language that fails does not stop the others: the job ends with per-language outcomes and the failed language's
minutes are returned.

## Notes

- Scripts in Python that use `urllib` must send their own `User-Agent`: the default one is blocked at the network
  edge. The Python example does this.
- Download links are presigned and valid for 15 minutes; anyone holding one can download the file, so do not share
  them.
- Questions: support@mediastrata.pro.

## Licence

MIT, see [LICENSE](LICENSE).
