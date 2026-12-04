import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import path from "node:path";
import { fileURLToPath } from "node:url";

const directory = path.dirname(fileURLToPath(import.meta.url));
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const transport = new StdioClientTransport({
  command: npm,
  args: [
    "exec",
    "--yes",
    "--package",
    directory,
    "--",
    "sensenova-image-mcp",
  ],
  cwd: directory,
  stderr: "inherit",
});

const client = new Client({
  name: "SenseNova-Image Package Test",
  version: "1.0.0",
});
await client.connect(transport);
const listed = await client.listTools();
console.log(
  JSON.stringify(
    listed.tools.map((tool) => tool.name),
    null,
    2,
  ),
);
await client.close();
