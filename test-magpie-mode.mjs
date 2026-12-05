import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const directory = path.dirname(fileURLToPath(import.meta.url));
const tempDir = fs.mkdtempSync(
  path.join(os.tmpdir(), "sensenova-image-magpie-"),
);
const configPath = path.join(tempDir, "config.json");
const outputPath = path.join(tempDir, "generated.png");
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=",
  "base64",
);
const requests = [];

const mock = http.createServer((request, response) => {
  let raw = "";
  request.setEncoding("utf8");
  request.on("data", (chunk) => {
    raw += chunk;
  });
  request.on("end", () => {
    const body = JSON.parse(raw);
    requests.push({
      url: request.url,
      authorization: request.headers.authorization,
      body,
    });
    response.writeHead(200, { "content-type": "application/json" });
    response.end(
      JSON.stringify({
        data: [{ b64_json: png.toString("base64") }],
        size: body.size,
        output_format: body.output_format,
      }),
    );
  });
});

let client;
const watchdog = setTimeout(() => {
  console.error("magpie-mode test timed out");
  process.exit(1);
}, 30_000);

try {
  await new Promise((resolve) => mock.listen(0, "127.0.0.1", resolve));
  const address = mock.address();
  if (!address || typeof address === "string") {
    throw new Error("mock server did not expose a TCP port");
  }
  fs.writeFileSync(configPath, JSON.stringify({ mode: 0 }, null, 2));

  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.join(directory, "index.js")],
    cwd: directory,
    env: {
      ...process.env,
      SENSENOVA_IMAGE_CONFIG: configPath,
      MAGPIE_GATEWAY_URL: `http://127.0.0.1:${address.port}`,
      MAGPIE_GATEWAY_KEY: "gateway-test-key",
    },
    stderr: "inherit",
  });
  client = new Client({
    name: "SenseNova-Image Magpie Test",
    version: "1.1.0",
  });
  await client.connect(transport);

  const generated = await client.callTool({
    name: "generate_image",
    arguments: {
      prompt: "test magpie generation",
      size: "512x512",
      path: outputPath,
    },
  });
  const summary = JSON.parse(
    generated.content.find((item) => item.type === "text").text,
  );
  assert.equal(summary.provider, "magpie");
  assert.equal(summary.mode, 0);
  assert.equal(
    summary.runtime,
    process.versions.bun ? "bun" : "node",
  );
  assert.equal(
    summary.model,
    "sensenova-token-plan/sensenova-u1.6-lite",
  );
  assert.equal(fs.statSync(outputPath).size, png.length);

  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, "/v1/images/generations");
  assert.equal(
    requests[0].authorization,
    "Bearer gateway-test-key",
  );
  assert.equal(
    requests[0].body.model,
    "sensenova-token-plan/sensenova-u1.6-lite",
  );
  assert.equal(requests[0].body.prompt_extend, false);
  const inlineImage = generated.content.find(
    (item) => item.type === "image",
  );
  assert.equal(inlineImage.data, png.toString("base64"));

  console.log("magpie mode test passed");
} finally {
  clearTimeout(watchdog);
  if (client) {
    await client.close().catch(() => {});
  }
  await new Promise((resolve) => mock.close(resolve));
  fs.rmSync(tempDir, { recursive: true, force: true });
}
