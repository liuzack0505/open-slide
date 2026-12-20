import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  assetCreatedAt,
  assetImportPath,
  mimeForFilename,
  resolveAssetSubdir,
  resolveScopedAssetFile,
  validateAssetDir,
  validateAssetName,
} from './assets.ts';

describe('validateAssetName', () => {
  it('accepts simple filenames with extensions', () => {
    expect(validateAssetName('logo.svg')).toBe('logo.svg');
    expect(validateAssetName('a-b_c.1.png')).toBe('a-b_c.1.png');
  });

  it('accepts spaces, parens, and unicode in names', () => {
    expect(validateAssetName('hello world.png')).toBe('hello world.png');
    expect(validateAssetName('IMG (1).jpg')).toBe('IMG (1).jpg');
    expect(validateAssetName('café.png')).toBe('café.png');
    expect(validateAssetName('截圖.png')).toBe('截圖.png');
  });

  it('rejects names without an extension', () => {
    expect(validateAssetName('README')).toBeNull();
    expect(validateAssetName('foo.')).toBeNull();
  });

  it('rejects path-traversal and separators', () => {
    expect(validateAssetName('../foo.png')).toBeNull();
    expect(validateAssetName('foo/bar.png')).toBeNull();
    expect(validateAssetName('foo\\bar.png')).toBeNull();
  });

  it('rejects leading dots, tildes, and shell-unsafe characters', () => {
    expect(validateAssetName('.hidden.png')).toBeNull();
    expect(validateAssetName('~foo.png')).toBeNull();
    expect(validateAssetName('foo\x00bar.png')).toBeNull();
    expect(validateAssetName('foo*.png')).toBeNull();
    expect(validateAssetName('foo?.png')).toBeNull();
  });

  it('rejects empty / non-string / overlong names', () => {
    expect(validateAssetName('')).toBeNull();
    expect(validateAssetName(null)).toBeNull();
    expect(validateAssetName(42)).toBeNull();
    expect(validateAssetName(`${'x'.repeat(120)}.png`)).toBeNull();
  });
});

describe('mimeForFilename', () => {
  it('maps known extensions', () => {
    expect(mimeForFilename('a.png')).toBe('image/png');
    expect(mimeForFilename('a.JPG')).toBe('image/jpeg');
    expect(mimeForFilename('a.svg')).toBe('image/svg+xml');
    expect(mimeForFilename('a.woff2')).toBe('font/woff2');
    expect(mimeForFilename('a.mp4')).toBe('video/mp4');
  });

  it('falls back to octet-stream for unknown / missing extensions', () => {
    expect(mimeForFilename('a.xyz')).toBe('application/octet-stream');
    expect(mimeForFilename('noext')).toBe('application/octet-stream');
  });
});

describe('assetCreatedAt', () => {
  it('uses the filesystem birth time when available', () => {
    expect(assetCreatedAt(100, 200)).toBe(100);
  });

  it('falls back to the modification time when birth time is unavailable', () => {
    expect(assetCreatedAt(0, 200)).toBe(200);
    expect(assetCreatedAt(-1, 200)).toBe(200);
    expect(assetCreatedAt(Number.NaN, 200)).toBe(200);
    expect(assetCreatedAt(Number.POSITIVE_INFINITY, 200)).toBe(200);
  });
});

describe('validateAssetDir', () => {
  it('reads a missing folder as the assets folder itself', () => {
    expect(validateAssetDir(null)).toBe('');
    expect(validateAssetDir('')).toBe('');
  });

  it('accepts nested folder paths', () => {
    expect(validateAssetDir('pictures')).toBe('pictures');
    expect(validateAssetDir('figures/run 2')).toBe('figures/run 2');
  });

  it('rejects traversal, hidden folders and empty segments', () => {
    expect(validateAssetDir('..')).toBeNull();
    expect(validateAssetDir('pictures/../..')).toBeNull();
    expect(validateAssetDir('.git')).toBeNull();
    expect(validateAssetDir('/pictures')).toBeNull();
    expect(validateAssetDir('pictures/')).toBeNull();
    expect(validateAssetDir('a\\b')).toBeNull();
  });
});

describe('assetImportPath', () => {
  it('puts the folder between the assets root and the name', () => {
    expect(assetImportPath('deck', '', 'a.png')).toBe('./assets/a.png');
    expect(assetImportPath('deck', 'pictures/run', 'a.png')).toBe('./assets/pictures/run/a.png');
    expect(assetImportPath('@global', 'logos', 'a.svg')).toBe('@assets/logos/a.svg');
  });
});

describe('asset folders on disk', () => {
  let root: string;
  let assets: string;

  beforeEach(async () => {
    root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'osd-assets-')));
    assets = path.join(root, 'slides', 'deck', 'assets');
    await fs.mkdir(path.join(assets, 'pictures', 'run'), { recursive: true });
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it('resolves a file inside a nested folder', () => {
    const slides = path.join(root, 'slides');
    expect(
      resolveScopedAssetFile(slides, path.join(root, 'assets'), 'deck', 'a.png', 'pictures/run'),
    ).toBe(path.join(assets, 'pictures', 'run', 'a.png'));
    expect(
      resolveScopedAssetFile(slides, path.join(root, 'assets'), 'deck', 'a.png', '../x'),
    ).toBeNull();
  });

  it('resolves an existing folder and refuses a missing one or a file', async () => {
    await fs.writeFile(path.join(assets, 'a.png'), '');
    expect(await resolveAssetSubdir(assets, '')).toBe(assets);
    expect(await resolveAssetSubdir(assets, 'pictures/run')).toBe(
      path.join(assets, 'pictures', 'run'),
    );
    expect(await resolveAssetSubdir(assets, 'videos')).toBeNull();
    expect(await resolveAssetSubdir(assets, 'a.png')).toBeNull();
  });

  it('refuses a folder that is a link, or sits under one', async () => {
    const outside = path.join(root, 'outside');
    await fs.mkdir(path.join(outside, 'deep'), { recursive: true });
    await fs.symlink(outside, path.join(assets, 'linked'));
    expect(await resolveAssetSubdir(assets, 'linked')).toBeNull();
    expect(await resolveAssetSubdir(assets, 'linked/deep')).toBeNull();
  });
});
