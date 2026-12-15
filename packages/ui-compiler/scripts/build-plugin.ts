import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const source = fileURLToPath(new URL('../src/builder/', import.meta.url));
const output = fileURLToPath(new URL('../dist/builder/', import.meta.url));

for (const name of await readdir(source, { recursive: true })) {
  if (!name.endsWith('.ts') || name === 'compile.ts' || name === 'server-ui.ts') { continue; }

  const file = join(source, name);
  const target = join(output, relative(source, file).replace(/\.ts$/, '.js'));
  const { outputText } = ts.transpileModule(await readFile(file, 'utf8'), {
    fileName: file,
    compilerOptions: {
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.ESNext,
      verbatimModuleSyntax: true,
      rewriteRelativeImportExtensions: true,
    },
  });

  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, outputText);
}
