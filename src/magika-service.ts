import { MagikaNode } from "magika/node";
import { readFile, readdir, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import contentTypesKB from "./content-types-kb.json" with { type: "json" };

export interface EnrichedResult {
  path: string;
  label: string;
  mime_type: string | null;
  group: string | null;
  description: string | null;
  extensions: string[];
  is_text: boolean;
  score: number;
  overwrite_reason: string;
}

export interface ContentTypeInfo {
  label: string;
  mime_type: string | null;
  group: string | null;
  description: string | null;
  extensions: string[];
  is_text: boolean;
}

type KBEntry = {
  mime_type: string | null;
  group: string | null;
  description: string | null;
  extensions: string[];
  is_text: boolean;
};

const kb = contentTypesKB as Record<string, KBEntry>;

let initPromise: Promise<MagikaNode> | null = null;

function getMagika(): Promise<MagikaNode> {
  if (!initPromise) {
    initPromise = (async () => {
      console.error("[magika-mcp] Initializing Magika model (first use)...");
      const m = await MagikaNode.create();
      console.error("[magika-mcp] Magika model ready.");
      return m;
    })();
  }
  return initPromise;
}

function enrich(
  label: string,
  is_text: boolean,
  score: number,
  overwrite_reason: string,
  filePath: string
): EnrichedResult {
  const entry = kb[label];
  return {
    path: filePath,
    label,
    mime_type: entry?.mime_type ?? null,
    group: entry?.group ?? null,
    description: entry?.description ?? null,
    extensions: entry?.extensions ?? [],
    is_text: entry ? entry.is_text : is_text,
    score,
    overwrite_reason,
  };
}

export async function identifyFile(filePath: string): Promise<EnrichedResult> {
  const magika = await getMagika();
  const absPath = resolve(filePath);
  const bytes = await readFile(absPath);
  const result = await magika.identifyBytes(new Uint8Array(bytes));
  const { output, score, overwrite_reason } = result.prediction;
  return enrich(output.label, output.is_text, score, overwrite_reason, absPath);
}

export async function identifyFiles(
  paths: string[]
): Promise<EnrichedResult[]> {
  return Promise.all(paths.map((p) => identifyFile(p)));
}

export async function identifyContent(
  base64Content: string
): Promise<EnrichedResult> {
  const magika = await getMagika();
  const buffer = Buffer.from(base64Content, "base64");
  const result = await magika.identifyBytes(new Uint8Array(buffer));
  const { output, score, overwrite_reason } = result.prediction;
  return enrich(output.label, output.is_text, score, overwrite_reason, "<content>");
}

async function collectFiles(
  dirPath: string,
  recursive: boolean,
  limit: number
): Promise<string[]> {
  const files: string[] = [];

  async function walk(dir: string): Promise<void> {
    if (files.length >= limit) return;
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (files.length >= limit) return;
      const fullPath = join(dir, entry.name);
      if (entry.isFile()) {
        files.push(fullPath);
      } else if (entry.isDirectory() && recursive) {
        await walk(fullPath);
      }
    }
  }

  await walk(dirPath);
  return files;
}

export async function identifyDirectory(
  dirPath: string,
  recursive: boolean = true,
  limit: number = 1000
): Promise<EnrichedResult[]> {
  const absPath = resolve(dirPath);
  const s = await stat(absPath);
  if (!s.isDirectory()) {
    throw new Error(`Not a directory: ${absPath}`);
  }
  const files = await collectFiles(absPath, recursive, limit);
  return identifyFiles(files);
}

export function getContentTypeInfo(label: string): ContentTypeInfo | null {
  const entry = kb[label];
  if (!entry) return null;
  return {
    label,
    mime_type: entry.mime_type,
    group: entry.group,
    description: entry.description,
    extensions: entry.extensions,
    is_text: entry.is_text,
  };
}

export function listSupportedTypes(group?: string): ContentTypeInfo[] {
  const results: ContentTypeInfo[] = [];
  for (const [label, entry] of Object.entries(kb)) {
    if (group && entry.group !== group) continue;
    results.push({
      label,
      mime_type: entry.mime_type,
      group: entry.group,
      description: entry.description,
      extensions: entry.extensions,
      is_text: entry.is_text,
    });
  }
  return results;
}
