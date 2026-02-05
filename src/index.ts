#!/usr/bin/env node

// Polyfill deprecated util functions removed in Node 22+ but still used by @tensorflow/tfjs-node
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const utilModule = require("node:util");
if (!utilModule.isNullOrUndefined) {
  utilModule.isNullOrUndefined = (v: unknown) => v === null || v === undefined;
}
if (!utilModule.isNull) {
  utilModule.isNull = (v: unknown) => v === null;
}
if (!utilModule.isArray) {
  utilModule.isArray = Array.isArray;
}

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  identifyFile,
  identifyFiles,
  identifyContent,
  identifyDirectory,
  getContentTypeInfo,
  listSupportedTypes,
} from "./magika-service.js";

const server = new McpServer({
  name: "magika-mcp",
  version: "1.0.0",
});

server.registerTool(
  "identify_file",
  {
    description:
      "Identify a single file's type using AI-powered content analysis. Returns the detected content type with MIME type, group, description, extensions, confidence score, and whether it's a text format.",
    inputSchema: {
      path: z.string().describe("Absolute or relative file path"),
    },
    annotations: { readOnlyHint: true },
  },
  async ({ path }) => {
    try {
      const result = await identifyFile(path);
      return {
        content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }],
      };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        content: [{ type: "text" as const, text: `Error: ${message}` }],
        isError: true,
      };
    }
  }
);

server.registerTool(
  "identify_files",
  {
    description:
      "Batch-identify multiple files' types. Accepts an array of file paths and returns an enriched result for each.",
    inputSchema: {
      paths: z
        .array(z.string())
        .describe("Array of absolute or relative file paths"),
    },
    annotations: { readOnlyHint: true },
  },
  async ({ paths }) => {
    try {
      const results = await identifyFiles(paths);
      return {
        content: [{ type: "text" as const, text: JSON.stringify(results, null, 2) }],
      };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        content: [{ type: "text" as const, text: `Error: ${message}` }],
        isError: true,
      };
    }
  }
);

server.registerTool(
  "identify_content",
  {
    description:
      "Identify content type from raw base64-encoded bytes. Useful when you have file content but not a file on disk.",
    inputSchema: {
      content: z.string().describe("Base64-encoded file content"),
    },
    annotations: { readOnlyHint: true },
  },
  async ({ content }) => {
    try {
      const result = await identifyContent(content);
      return {
        content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }],
      };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        content: [{ type: "text" as const, text: `Error: ${message}` }],
        isError: true,
      };
    }
  }
);

server.registerTool(
  "identify_directory",
  {
    description:
      "Recursively scan a directory and identify all files' types. Returns an array of enriched results with file paths.",
    inputSchema: {
      path: z.string().describe("Directory path"),
      recursive: z
        .boolean()
        .optional()
        .default(true)
        .describe("Whether to scan recursively (default: true)"),
      limit: z
        .number()
        .optional()
        .default(1000)
        .describe("Maximum number of files to process (default: 1000)"),
    },
    annotations: { readOnlyHint: true },
  },
  async ({ path, recursive, limit }) => {
    try {
      const results = await identifyDirectory(path, recursive, limit);
      return {
        content: [{ type: "text" as const, text: JSON.stringify(results, null, 2) }],
      };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        content: [{ type: "text" as const, text: `Error: ${message}` }],
        isError: true,
      };
    }
  }
);

server.registerTool(
  "get_content_type_info",
  {
    description:
      "Look up metadata for a known content type label. No file analysis needed — just returns MIME type, group, description, extensions, and is_text flag for the given label.",
    inputSchema: {
      label: z
        .string()
        .describe('Content type label (e.g., "python", "pdf", "jpeg")'),
    },
    annotations: { readOnlyHint: true },
  },
  async ({ label }) => {
    const info = getContentTypeInfo(label);
    if (!info) {
      return {
        content: [
          {
            type: "text" as const,
            text: `Unknown content type label: "${label}"`,
          },
        ],
        isError: true,
      };
    }
    return {
      content: [{ type: "text" as const, text: JSON.stringify(info, null, 2) }],
    };
  }
);

server.registerTool(
  "list_supported_types",
  {
    description:
      'List all content types Magika can detect, with optional group filtering. Groups include: "code", "image", "document", "archive", "audio", "video", "text", "executable", "font", etc.',
    inputSchema: {
      group: z
        .string()
        .optional()
        .describe(
          'Filter by group (e.g., "code", "image", "document", "archive")'
        ),
    },
    annotations: { readOnlyHint: true },
  },
  async ({ group }) => {
    const types = listSupportedTypes(group);
    return {
      content: [{ type: "text" as const, text: JSON.stringify(types, null, 2) }],
    };
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("[magika-mcp] Server running on stdio");
}

main().catch((err) => {
  console.error("[magika-mcp] Fatal error:", err);
  process.exit(1);
});
