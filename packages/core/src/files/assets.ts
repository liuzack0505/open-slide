import fs from 'node:fs/promises';
import path from 'node:path';
import { SLIDE_ID_RE } from '../editing/slide-ops.ts';

export const GLOBAL_SCOPE = '@global';
export const ASSET_MAX_BYTES = 25 * 1024 * 1024;

// biome-ignore lint/suspicious/noControlCharactersInRegex: explicit control-char block list for filename safety
const ASSET_FORBIDDEN_RE = /[\x00-\x1F\x7F/\\:*?"<>|]/;

const MIME_BY_EXT: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  webp: 'image/webp',
  avif: 'image/avif',
  ico: 'image/x-icon',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
  json: 'application/json',
  txt: 'text/plain; charset=utf-8',
  md: 'text/markdown; charset=utf-8',
};

export function mimeForFilename(name: string): string {
  const dot = name.lastIndexOf('.');
  if (dot < 0) return 'application/octet-stream';
  const ext = name.slice(dot + 1).toLowerCase();
  return MIME_BY_EXT[ext] ?? 'application/octet-stream';
}

export function assetCreatedAt(birthtimeMs: number, mtimeMs: number): number {
  return Number.isFinite(birthtimeMs) && birthtimeMs > 0 ? birthtimeMs : mtimeMs;
}

export function validateAssetName(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const trimmed = v.trim();
  if (trimmed.length < 1 || trimmed.length > 120) return null;
  // No path separators, control chars, or characters Windows/macOS can't store.
  if (ASSET_FORBIDDEN_RE.test(trimmed)) return null;
  // Block leading dots / tildes (hidden files, home expansion) and any `..` segment.
  if (trimmed.startsWith('.') || trimmed.startsWith('~')) return null;
  if (trimmed === '..' || trimmed.split(/[/\\]/).includes('..')) return null;
  // Require an extension so authors get sensible MIME / dev-server behavior.
  const dot = trimmed.lastIndexOf('.');
  if (dot <= 0 || dot === trimmed.length - 1) return null;
  return trimmed;
}

const ASSET_DIR_MAX_LENGTH = 400;

export function isAssetFolderName(name: string): boolean {
  return (
    name.length >= 1 &&
    name.length <= 120 &&
    name === name.trim() &&
    !ASSET_FORBIDDEN_RE.test(name) &&
    !name.startsWith('.') &&
    !name.startsWith('~')
  );
}

export function validateAssetDir(v: unknown): string | null {
  if (v === null || v === undefined || v === '') return '';
  if (typeof v !== 'string' || v.length > ASSET_DIR_MAX_LENGTH) return null;
  return v.split('/').every(isAssetFolderName) ? v : null;
}

export function assetImportPath(scope: string, dir: string, name: string): string {
  const rel = dir ? `${dir}/${name}` : name;
  return scope === GLOBAL_SCOPE ? `@assets/${rel}` : `./assets/${rel}`;
}

function resolveAssetsDir(slidesRoot: string, slideId: string): string | null {
  if (!SLIDE_ID_RE.test(slideId)) return null;
  const slideDir = path.resolve(slidesRoot, slideId);
  if (!slideDir.startsWith(slidesRoot + path.sep)) return null;
  return path.join(slideDir, 'assets');
}

export function resolveScopedAssetsDir(
  slidesRoot: string,
  globalAssetsRoot: string,
  scope: string,
): string | null {
  if (scope === GLOBAL_SCOPE) return globalAssetsRoot;
  return resolveAssetsDir(slidesRoot, scope);
}

export function resolveScopedAssetFile(
  slidesRoot: string,
  globalAssetsRoot: string,
  scope: string,
  filename: string,
  dir = '',
): string | null {
  const assetsDir = resolveScopedAssetsDir(slidesRoot, globalAssetsRoot, scope);
  if (!assetsDir) return null;
  if (!validateAssetName(filename)) return null;
  if (validateAssetDir(dir) !== dir) return null;
  const file = path.resolve(assetsDir, dir, filename);
  if (!file.startsWith(assetsDir + path.sep)) return null;
  return file;
}

// A folder inside assets that is a link, or sits under one, would list and
// write files outside the assets folder.
export async function resolveAssetSubdir(assetsDir: string, dir: string): Promise<string | null> {
  if (validateAssetDir(dir) !== dir) return null;
  if (!dir) return assetsDir;
  const target = path.join(assetsDir, dir);
  try {
    const [realRoot, realTarget] = await Promise.all([fs.realpath(assetsDir), fs.realpath(target)]);
    if (realTarget !== path.join(realRoot, dir)) return null;
    return (await fs.stat(realTarget)).isDirectory() ? target : null;
  } catch {
    return null;
  }
}
