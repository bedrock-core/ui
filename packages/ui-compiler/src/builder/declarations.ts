import { resolve } from 'node:path';

export interface AppDeclaration {
  app: string;
  compiled: string;
  [key: string]: unknown;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function declaredApps(declaration: unknown, root: string): { manifest: unknown; apps: AppDeclaration[] } {
  if (!isRecord(declaration)) {
    throw new Error('A UI declaration must export a Core registration object');
  }

  const apps = new Map<string, AppDeclaration>();

  for (const value of Object.values(declaration)) {
    if (!value || typeof value !== 'object' || !('app' in value) || typeof value.app !== 'string'
      || !('compiled' in value) || typeof value.compiled !== 'string') {
      continue;
    }

    const compiled = value.compiled.startsWith('.') ? resolve(root, value.compiled) : value.compiled;

    apps.set(value.app, { ...value, app: value.app, compiled });
  }

  return { manifest: declaration.manifest ?? {}, apps: [...apps.values()] };
}
