export const GLOBAL_SCOPE = '@global';

export function assetImportPath(scope: string, dir: string, name: string): string {
  const rel = dir ? `${dir}/${name}` : name;
  return scope === GLOBAL_SCOPE ? `@assets/${rel}` : `./assets/${rel}`;
}
