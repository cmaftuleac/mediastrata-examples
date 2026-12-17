// A minimal MCP client for MediaStrata: connect with an API key, list the tools, call three read-only ones.
//
//   export MEDIASTRATA_KEY="msk_..."
//   npm start
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const key = process.env.MEDIASTRATA_KEY;
if (!key) throw new Error("export MEDIASTRATA_KEY first (an API key from your account page)");

const transport = new StreamableHTTPClientTransport(new URL("https://mediastrata.pro/mcp"), {
  requestInit: { headers: { Authorization: `Bearer ${key}` } },
});
const client = new Client({ name: "mediastrata-examples", version: "1.0.0" });
await client.connect(transport);

const { tools } = await client.listTools();
console.log(`${tools.length} tools:`, tools.map((t) => t.name).join(", "));

const show = async (name: string, args: Record<string, unknown> = {}) => {
  const result = await client.callTool({ name, arguments: args });
  const content = result.content as Array<{ type: string; text?: string }>;
  console.log(`\n${name}:`, content.map((c) => c.text ?? `[${c.type}]`).join("\n"));
};

await show("get_account");
await show("list_languages");
// What a 2-minute video dubbed into Spanish and French would use and cost now. Nothing is charged.
await show("estimate_order", { seconds: "120", languages: "es,fr" });

await client.close();
