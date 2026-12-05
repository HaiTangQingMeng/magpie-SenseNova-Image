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
  path.join(os.tmpdir(), "sensenova-image-direct-"),
);
const configPath = path.join(tempDir, "config.json");
const inputPath = path.join(tempDir, "input.png");
const generatedPath = path.join(tempDir, "generated.png");
const editedPath = path.join(tempDir, "edited.png");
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
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      response.writeHead(400, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: { message: "invalid JSON" } }));
      return;
    }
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
        usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 },
      }),
    );
  });
});

let client;
const watchdog = setTimeout(() => {
  console.error("direct-mode test timed out");
  process.exit(1);
}, 30_000);

try {
  await new Promise((resolve) => mock.listen(0, "127.0.0.1", resolve));
  const address = mock.address();
  if (!address || typeof address === "string") {
    throw new Error("mock server did not expose a TCP port");
  }
  fs.writeFileSync(inputPath, png);
  fs.writeFileSync(
    configPath,
    JSON.stringify(
      {
        mode: 1,
        apiKey: "test-key",
        baseUrl: `http://127.0.0.1:${address.port}`,
        model: "sensenova-u1.6-lite",
      },
      null,
      2,
    ),
  );

  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.join(directory, "index.js")],
    cwd: directory,
    env: {
      ...process.env,
      SENSENOVA_IMAGE_CONFIG: configPath,
    },
    stderr: "inherit",
  });
  client = new Client({
    name: "SenseNova-Image Direct Test",
    version: "1.1.0",
  });
  await client.connect(transport);

  const generated = await client.callTool({
    name: "generate_image",
    arguments: {
      prompt: "test generation",
      size: "512x512",
      path: generatedPath,
    },
  });
  const generateSummary = JSON.parse(
    generated.content.find((item) => item.type === "text").text,
  );
  assert.equal(generateSummary.provider, "sensenova");
  assert.equal(generateSummary.mode, 1);
  assert.equal(
    generateSummary.runtime,
    process.versions.bun ? "bun" : "node",
  );
  assert.equal(generateSummary.model, "sensenova-u1.6-lite");
  assert.equal(generateSummary.watermark, false);
  assert.equal(fs.statSync(generatedPath).size, png.length);

  const edited = await client.callTool({
    name: "edit_image",
    arguments: {
      images: [inputPath],
      prompt: "test edit",
      size: "512x512",
      path: editedPath,
    },
  });
  const editSummary = JSON.parse(
    edited.content.find((item) => item.type === "text").text,
  );
  assert.equal(editSummary.provider, "sensenova");
  assert.equal(editSummary.mode, 1);
  assert.equal(
    editSummary.runtime,
    process.versions.bun ? "bun" : "node",
  );
  assert.equal(fs.statSync(editedPath).size, png.length);

  assert.equal(requests.length, 2);
  assert.equal(requests[0].url, "/v1/images/generations");
  assert.equal(requests[0].authorization, "Bearer test-key");
  assert.equal(requests[0].body.model, "sensenova-u1.6-lite");
  assert.equal(requests[0].body.watermark, false);
  assert.equal(requests[0].body.prompt_extend, false);
  assert.equal(requests[1].url, "/v1/images/edits");
  assert.equal(requests[1].authorization, "Bearer test-key");
  assert.equal(requests[1].body.images.length, 1);
  assert.match(
    requests[1].body.images[0].image_url,
    /^data:image\/png;base64,/u,
  );
  const inlineImage = generated.content.find(
    (item) => item.type === "image",
  );
  assert.equal(inlineImage.data, png.toString("base64"));

  console.log("direct mode test passed");
} finally {
  clearTimeout(watchdog);
  if (client) {
    await client.close().catch(() => {});
  }
  await new Promise((resolve) => mock.close(resolve));
  fs.rmSync(tempDir, { recursive: true, force: true });
}
