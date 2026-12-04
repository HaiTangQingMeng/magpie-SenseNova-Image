#!/usr/bin/env node
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const SERVER_NAME = "SenseNova-Image";
const DEFAULT_MODEL = "sensenova-u1.6-lite";
const DEFAULT_GATEWAY = "http://127.0.0.1:3425";
const DEFAULT_OUTPUT_DIR = path.join(
  os.homedir(),
  "Pictures",
  "SenseNova-Image",
);
const REQUEST_TIMEOUT_MS = 5 * 60 * 1000;
const MAX_INLINE_IMAGE_BASE64_LENGTH = 16 * 1024 * 1024;

const OUTPUT_FORMATS = ["png", "jpeg", "webp"];
const RESPONSE_FORMATS = ["b64_json", "url"];

const IMAGE_SIZE_DESCRIPTION =
  'Image size. Use "auto", a WIDTHxHEIGHT value such as "2048x2048", ' +
  'or a resolution constant such as "2K"/"4K". Width and height must be ' +
  "multiples of 32, between 512 and 4096, with an aspect ratio no greater " +
  "than 3:1 or 1:3.";

const TOOL_DEFINITION = {
  name: "generate_image",
  description:
    "Generate an image with SenseNova U1.6 Lite through the running Magpie " +
    "gateway. Exposes all SenseNova image-generation request parameters and " +
    "defaults to no watermark. Returns the saved file path and the image.",
  inputSchema: {
    type: "object",
    additionalProperties: false,
    properties: {
      prompt: {
        type: "string",
        description: "What to draw. Required and must not be empty.",
      },
      model: {
        type: "string",
        default: "sensenova-token-plan/" + DEFAULT_MODEL,
        description:
          "Magpie model ID. A bare model ID is prefixed with " +
          '"sensenova-token-plan/".',
      },
      size: {
        type: "string",
        default: "auto",
        description: IMAGE_SIZE_DESCRIPTION,
      },
      n: {
        type: "integer",
        minimum: 1,
        maximum: 1,
        default: 1,
        description: "Number of images. SenseNova currently supports only 1.",
      },
      watermark: {
        type: "boolean",
        default: false,
        description:
          "Add the official SenseNova watermark. Defaults to false.",
      },
      response_format: {
        type: "string",
        enum: RESPONSE_FORMATS,
        default: "b64_json",
        description:
          "Return base64 image data or a temporary 24-hour URL. When path is " +
          "set, URL responses are downloaded to that file.",
      },
      output_format: {
        type: "string",
        enum: OUTPUT_FORMATS,
        default: "png",
        description: "Generated image file format.",
      },
      prompt_extend: {
        type: "boolean",
        default: true,
        description:
          "Automatically refine the prompt. The original prompt is used if " +
          "refinement fails.",
      },
      self_correction: {
        type: "boolean",
        default: true,
        description:
          "Enable SenseNova self-correction for text accuracy and image " +
          "quality.",
      },
      path: {
        type: "string",
        description:
          "Output file or folder. Absolute paths are recommended. Relative " +
          "paths resolve from the MCP server's working directory. Defaults to " +
          DEFAULT_OUTPUT_DIR +
          ".",
      },
    },
    required: ["prompt"],
  },
};

const EDIT_TOOL_DEFINITION = {
  name: "edit_image",
  description:
    "Edit or combine images with SenseNova U1.6 Lite. Provide one to five " +
    "local files, public URLs, or data URLs. All SenseNova image-editing " +
    "parameters are exposed and the watermark defaults to off.",
  inputSchema: {
    type: "object",
    additionalProperties: false,
    properties: {
      images: {
        type: "array",
        minItems: 1,
        maxItems: 5,
        items: { type: "string" },
        description:
          "One to five input images. Each may be an absolute local file " +
          "path, an HTTP(S) URL, or a data URL. The first image is the " +
          "primary edit target.",
      },
      ...TOOL_DEFINITION.inputSchema.properties,
    },
    required: ["prompt", "images"],
  },
};

const TOOL_DEFINITIONS = [TOOL_DEFINITION, EDIT_TOOL_DEFINITION];

function fail(message) {
  throw new Error(message);
}

function asBoolean(value, name, fallback) {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== "boolean") fail(`${name} must be true or false`);
  return value;
}

function oneOf(value, name, allowed, fallback) {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value !== "string" || !allowed.includes(value)) {
    fail(`${name} must be one of: ${allowed.join(", ")}`);
  }
  return value;
}

function normalizeModel(value) {
  if (value === undefined || value === null || value === "") {
    return `sensenova-token-plan/${DEFAULT_MODEL}`;
  }
  if (typeof value !== "string" || !value.trim() || /\s/.test(value)) {
    fail("model must be a non-empty model ID without whitespace");
  }
  return value.includes("/") ? value : `sensenova-token-plan/${value}`;
}

function validateSize(value) {
  if (value === undefined || value === null || value === "") return "auto";
  if (typeof value !== "string" || !value.trim() || value.length > 64) {
    fail("size must be auto, a resolution constant, or WIDTHxHEIGHT");
  }
  const size = value.trim();
  if (size === "auto" || /^[24]K$/i.test(size)) return size.toUpperCase();
  const match = /^(\d{3,4})x(\d{3,4})$/i.exec(size);
  if (!match) fail('size must look like "auto", "2K", or "2048x2048"');
  const width = Number(match[1]);
  const height = Number(match[2]);
  if (width < 512 || height < 512 || width > 4096 || height > 4096) {
    fail("size width and height must be between 512 and 4096");
  }
  if (width % 32 !== 0 || height % 32 !== 0) {
    fail("size width and height must be multiples of 32");
  }
  const ratio = Math.max(width / height, height / width);
  if (ratio > 3) fail("size aspect ratio must not exceed 3:1");
  return `${width}x${height}`;
}

function extensionFor(outputFormat) {
  return outputFormat === "jpeg" ? "jpg" : outputFormat;
}

function uniqueFile(target) {
  if (!fs.existsSync(target)) return target;
  const parsed = path.parse(target);
  for (let version = 2; version < 10_000; version += 1) {
    const candidate = path.join(
      parsed.dir,
      `${parsed.name}-v${version}${parsed.ext}`,
    );
    if (!fs.existsSync(candidate)) return candidate;
  }
  fail("could not find an unused output filename");
}

function resolveOutputPath(requestedPath, outputFormat) {
  const extension = extensionFor(outputFormat);
  const baseDir =
    process.env.SENSENOVA_IMAGE_OUTPUT_DIR || DEFAULT_OUTPUT_DIR;
  let target;

  if (requestedPath !== undefined && requestedPath !== null) {
    if (typeof requestedPath !== "string" || !requestedPath.trim()) {
      fail("path must be a non-empty file or folder path");
    }
    if (requestedPath.includes("\0")) fail("path contains a NUL character");
    target = path.resolve(process.cwd(), requestedPath.trim());
    if (
      fs.existsSync(target) &&
      fs.statSync(target).isDirectory()
    ) {
      target = path.join(
        target,
        `sensenova-${Date.now()}.${extension}`,
      );
    } else if (
      /[\\/]$/.test(requestedPath) ||
      path.extname(target) === ""
    ) {
      target = path.join(
        target,
        `sensenova-${Date.now()}.${extension}`,
      );
    }
  } else {
    target = path.join(
      baseDir,
      `sensenova-${Date.now()}.${extension}`,
    );
  }

  fs.mkdirSync(path.dirname(target), { recursive: true });
  return uniqueFile(target);
}

function resolveGatewayUrl() {
  if (process.env.MAGPIE_GATEWAY_URL) {
    return process.env.MAGPIE_GATEWAY_URL.replace(/\/+$/u, "");
  }
  try {
    const configPath = path.join(
      os.homedir(),
      ".config",
      "magpie",
      "gateway.json",
    );
    const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
    if (typeof config.addr === "string" && config.addr.trim()) {
      const addr = config.addr.trim();
      const host = addr.startsWith("0.0.0.0:")
        ? addr.replace("0.0.0.0", "127.0.0.1")
        : addr;
      return `http://${host}`.replace(/\/+$/u, "");
    }
  } catch {
    // Fall through to the default local gateway.
  }
  return DEFAULT_GATEWAY;
}

function gatewayHeaders() {
  const headers = { "Content-Type": "application/json" };
  const key = process.env.MAGPIE_GATEWAY_KEY;
  if (key) headers.Authorization = `Bearer ${key}`;
  return headers;
}

function imageMimeType(outputFormat) {
  if (outputFormat === "jpeg") return "image/jpeg";
  if (outputFormat === "webp") return "image/webp";
  return "image/png";
}

const IMAGE_MIME_BY_EXTENSION = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

function imageInputToUrl(value, label) {
  if (typeof value !== "string" || !value.trim()) {
    fail(`${label} must be a non-empty local path, URL, or data URL`);
  }
  const input = value.trim();
  if (/^https?:\/\//i.test(input) || /^data:image\//i.test(input)) {
    return input;
  }
  const filePath = path.resolve(process.cwd(), input);
  if (!fs.existsSync(filePath)) {
    fail(`${label} is not an existing file: ${filePath}`);
  }
  const mimeType =
    IMAGE_MIME_BY_EXTENSION[path.extname(filePath).toLowerCase()];
  if (!mimeType) {
    fail(`${label} must be PNG, JPEG, WebP, or a supported image URL`);
  }
  const data = fs.readFileSync(filePath).toString("base64");
  return `data:${mimeType};base64,${data}`;
}

function buildEditImages(value) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 5) {
    fail("images must contain one to five input images");
  }
  return value.map((image, index) => ({
    image_url: imageInputToUrl(image, `images[${index}]`),
  }));
}

async function requestImage(
  args,
  signal,
  endpoint = "/v1/images/generations",
  extraPayload = null,
) {
  const prompt = args.prompt;
  if (typeof prompt !== "string" || !prompt.trim()) {
    fail("prompt is required and must not be empty");
  }

  const model = normalizeModel(args.model);
  const size = validateSize(args.size);
  const n = args.n === undefined ? 1 : args.n;
  if (n !== 1) fail("n must be 1; SenseNova currently supports one image");

  const responseFormat = oneOf(
    args.response_format,
    "response_format",
    RESPONSE_FORMATS,
    "b64_json",
  );
  const outputFormat = oneOf(
    args.output_format,
    "output_format",
    OUTPUT_FORMATS,
    "png",
  );
  const watermark = asBoolean(args.watermark, "watermark", false);
  const promptExtend = asBoolean(
    args.prompt_extend,
    "prompt_extend",
    true,
  );
  const selfCorrection = asBoolean(
    args.self_correction,
    "self_correction",
    true,
  );

  const payload = {
    model,
    prompt,
    n,
    size,
    watermark,
    response_format: responseFormat,
    output_format: outputFormat,
    prompt_extend: promptExtend,
    self_correction: selfCorrection,
  };
  if (extraPayload) Object.assign(payload, extraPayload);

  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const combinedSignal = signal
    ? AbortSignal.any([timeout, signal])
    : timeout;
  const url = `${resolveGatewayUrl()}${endpoint}`;
  const response = await fetch(url, {
    method: "POST",
    headers: gatewayHeaders(),
    body: JSON.stringify(payload),
    signal: combinedSignal,
  });
  const text = await response.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = undefined;
  }
  if (!response.ok) {
    const message =
      body?.error?.message ||
      body?.message ||
      text.slice(0, 2_000) ||
      `HTTP ${response.status}`;
    fail(`Magpie gateway returned ${response.status}: ${message}`);
  }
  if (!body || !Array.isArray(body.data) || !body.data.length) {
    fail("Magpie gateway returned no image data");
  }
  return {
    body,
    payload,
    responseFormat,
    outputFormat,
  };
}

function decodeBase64Image(value) {
  if (typeof value !== "string" || !value.trim()) {
    fail("image data is empty or not base64 text");
  }
  return Buffer.from(value, "base64");
}

async function downloadImage(url, signal) {
  if (typeof url !== "string" || !/^https?:\/\//i.test(url)) {
    fail("image URL is not an HTTP(S) URL");
  }
  const response = await fetch(url, {
    signal: signal || AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    fail(`image download returned HTTP ${response.status}`);
  }
  return Buffer.from(await response.arrayBuffer());
}

async function saveGeneratedImage(result, args, signal) {
  const first = result.body.data[0];
  const outputPath = resolveOutputPath(args.path, result.outputFormat);
  let bytes;
  let remoteUrl;

  if (result.responseFormat === "b64_json") {
    bytes = decodeBase64Image(first?.b64_json);
  } else {
    remoteUrl = first?.url;
    if (!remoteUrl) fail("Magpie gateway returned no image URL");
    bytes = await downloadImage(remoteUrl, signal);
  }

  fs.writeFileSync(outputPath, bytes, { flag: "wx" });
  const summary = {
    file: outputPath,
    model: result.payload.model,
    size: result.body.size ?? result.payload.size,
    output_format: result.body.output_format ?? result.outputFormat,
    watermark: result.payload.watermark,
    prompt_extend: result.payload.prompt_extend,
    self_correction: result.payload.self_correction,
    response_format: result.payload.response_format,
    usage: result.body.usage ?? null,
    ...(remoteUrl ? { url: remoteUrl } : {}),
  };

  return {
    summary,
    image: {
      data: bytes.toString("base64"),
      mimeType: imageMimeType(result.outputFormat),
    },
  };
}

async function generateImage(args, signal) {
  if (args === null || typeof args !== "object" || Array.isArray(args)) {
    fail("arguments must be an object");
  }
  const result = await requestImage(args, signal);
  return saveGeneratedImage(result, args, signal);
}

async function editImage(args, signal) {
  if (args === null || typeof args !== "object" || Array.isArray(args)) {
    fail("arguments must be an object");
  }
  const images = buildEditImages(args.images);
  const result = await requestImage(
    args,
    signal,
    "/v1/images/edits",
    { images },
  );
  return saveGeneratedImage(result, args, signal);
}

const server = new Server(
  { name: SERVER_NAME, version: "1.0.0" },
  { capabilities: { tools: {} } },
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: TOOL_DEFINITIONS,
}));

server.setRequestHandler(CallToolRequestSchema, async (request, extra) => {
  const handler =
    request.params.name === TOOL_DEFINITION.name
      ? generateImage
      : request.params.name === EDIT_TOOL_DEFINITION.name
        ? editImage
        : null;
  if (!handler) {
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: `Unknown tool: ${request.params.name}`,
        },
      ],
    };
  }
  try {
    const generated = await handler(
      request.params.arguments ?? {},
      extra.signal,
    );
    const content = [
      {
        type: "text",
        text: JSON.stringify(generated.summary, null, 2),
      },
    ];
    if (
      generated.image.data.length <= MAX_INLINE_IMAGE_BASE64_LENGTH
    ) {
      content.push({
        type: "image",
        data: generated.image.data,
        mimeType: generated.image.mimeType,
      });
    } else {
      content[0].text +=
        "\n\nInline preview omitted because the base64 image payload " +
        "exceeds 16 MiB. Open the saved file path above.";
    }
    return {
      content,
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : String(error);
    console.error(`${SERVER_NAME}: ${message}`);
    return {
      isError: true,
      content: [{ type: "text", text: message }],
    };
  }
});

const transport = new StdioServerTransport();
await server.connect(transport);
