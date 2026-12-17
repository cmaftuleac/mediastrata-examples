# Connecting an MCP client to MediaStrata

MediaStrata's remote MCP server is at `https://mediastrata.pro/mcp` (Streamable HTTP). Every REST endpoint is a tool
of the same name (`get_account`, `list_languages`, `estimate_order`, `place_order`, `get_job_outcomes`, ...), acting on
your account only. Full setup: https://mediastrata.pro/docs/mcp

Sign in with OAuth (the client opens mediastrata.pro, you sign in and allow access), or send an API key as a header
for clients that let you set one. An API key acts as you with every tool: keep it out of shared configuration.

## Claude Code

```sh
claude mcp add --transport http mediastrata https://mediastrata.pro/mcp
# then run /mcp in Claude Code and choose Authenticate
```

## Claude (web and desktop)

Settings → Connectors → Add custom connector. Name it MediaStrata, paste `https://mediastrata.pro/mcp` and connect.

## Cursor and other clients with a JSON configuration

See [`cursor-mcp.json`](cursor-mcp.json). Leave out `headers` to sign in with OAuth instead.

## VS Code

See [`vscode-mcp.json`](vscode-mcp.json): it goes in `.vscode/mcp.json`, under `servers`, with `"type": "http"`.

## Gemini CLI

See [`gemini-settings.json`](gemini-settings.json): the entry for your `settings.json`.

## MCP Inspector (a quick check from the shell)

```sh
export MEDIASTRATA_KEY="msk_..."
npx @modelcontextprotocol/inspector --cli https://mediastrata.pro/mcp \
  --transport http --header "Authorization: Bearer $MEDIASTRATA_KEY" \
  --method tools/list
```

## Your own client in TypeScript

[`client.ts`](client.ts) connects with the official MCP SDK and an API key, lists the tools, and calls three
read-only ones (`get_account`, `list_languages`, `estimate_order`). Nothing is charged.

```sh
cd mcp
npm install
export MEDIASTRATA_KEY="msk_..."
npm start
```

## Payments

Prices come from `create_quote` or `estimate_order`. `charge_saved_card` and `create_checkout` need the quote's exact
amounts and `"confirmed": true`, and are marked as payment steps, so clients ask before running them. Card numbers
never pass through MediaStrata or the assistant: cards are entered on Stripe's own page.

## Troubleshooting

- 401 with a key that works on the REST API: the client did not send the header. Check that it supports custom
  headers for HTTP servers, or sign in with OAuth instead.
- Tool arguments carry files as base64, at most 8 MiB per call. For anything larger, upload through the REST API
  (see `../curl`, `../python`, `../node`) and pass the upload id to the assistant.
