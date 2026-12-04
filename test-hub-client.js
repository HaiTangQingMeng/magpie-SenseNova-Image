import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import path from "node:path";
import { fileURLToPath } from "node:url";

const hubUrl =
  process.argv.slice(2).find((arg) => arg.startsWith("http")) ||
  "http://127.0.0.1:3425/mcp/magpie/hub/codex";
const directory = path.dirname(fileURLToPath(import.meta.url));
const outputDirectory =
  process.env.SENSENOVA_IMAGE_OUTPUT_DIR || path.join(directory, "output");
const url = new URL(hubUrl);
const transport = new StreamableHTTPClientTransport(url);
const client = new Client({ name: "SenseNova-Image Hub Test", version: "1.0.0" });
await client.connect(transport);
if (process.argv.includes("--edit")) {
  const index = process.argv.indexOf("--edit");
  const image = process.argv[index + 1];
  const prompt =
    process.argv.slice(index + 2).join(" ") ||
    "把圆形改成橙色，纯白背景，极简图标，无文字";
  const result = await client.callTool({
    name: "SenseNova-Image__edit_image",
    arguments: {
      images: [image],
      prompt,
      size: "512x512",
      path: path.join(outputDirectory, "sensenova-image-hub-edit-test.png"),
    },
  });
  for (const item of result.content ?? []) {
    if (item.type === "text") console.log(item.text);
    else if (item.type === "image") {
      console.log(
        `IMAGE ${item.mimeType} ${Buffer.from(item.data, "base64").length} bytes`,
      );
    }
  }
  if (result.isError) process.exitCode = 1;
} else if (process.argv.includes("--call")) {
  const result = await client.callTool({
    name: "SenseNova-Image__generate_image",
    arguments: {
      prompt: "纯白背景中央一个绿色圆形，极简图标，无文字",
      size: "512x512",
      path: path.join(outputDirectory, "sensenova-image-hub-test.png"),
    },
  });
  for (const item of result.content ?? []) {
    if (item.type === "text") console.log(item.text);
    else if (item.type === "image") {
      console.log(
        `IMAGE ${item.mimeType} ${Buffer.from(item.data, "base64").length} bytes`,
      );
    }
  }
  if (result.isError) process.exitCode = 1;
} else {
  const listed = await client.listTools();
  console.log(
    JSON.stringify(
      listed.tools
        .filter((tool) => tool.name.startsWith("SenseNova-Image__"))
        .map((tool) => ({
          name: tool.name,
          description: tool.description,
          inputSchema: tool.inputSchema,
        })),
      null,
      2,
    ),
  );
}
await client.close();
