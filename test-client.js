import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import path from "node:path";
import { fileURLToPath } from "node:url";

const directory = path.dirname(fileURLToPath(import.meta.url));
const outputDirectory =
  process.env.SENSENOVA_IMAGE_OUTPUT_DIR || path.join(directory, "output");
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [path.join(directory, "index.js")],
  cwd: directory,
  stderr: "inherit",
});

const client = new Client({ name: "SenseNova-Image Test", version: "1.0.0" });
await client.connect(transport);

if (process.argv.includes("--list")) {
  console.log(JSON.stringify(await client.listTools(), null, 2));
} else if (process.argv.includes("--edit")) {
  const index = process.argv.indexOf("--edit");
  const image = process.argv[index + 1];
  const editPrompt =
    process.argv.slice(index + 2).join(" ") || "把圆形改成紫色";
  const result = await client.callTool({
    name: "edit_image",
    arguments: {
      images: [image],
      prompt: editPrompt,
      size: "512x512",
      path: path.join(outputDirectory, "sensenova-image-edit-test.png"),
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
  const prompt = process.argv.slice(2).join(" ") || "纯白背景中央一个红色圆形";
  const result = await client.callTool({
    name: "generate_image",
    arguments: {
      prompt,
      size: "512x512",
      path: path.join(outputDirectory, "sensenova-image-mcp-test.png"),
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
}

await client.close();
