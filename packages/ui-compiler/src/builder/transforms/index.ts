import { callbackSourceId, cacheInlineCallbacks } from './callbacks.ts';
import { markPureComponents } from './pure.ts';
import { desugarJsxConditionals } from './sugar.ts';
import { markRuntimeText, markValueSources } from './text.ts';
import { withSyntax } from './syntax.ts';
import { transformClientState } from './client-state.ts';
import { cacheDerivedValues } from './values.ts';
import { attachValueInputs } from './dependencies.ts';

export function transformUi(source: string, file: string, root: string, warn?: (message: string) => void, analyze = false): string {
  return withSyntax(() => {
    const identity = callbackSourceId(file, root);
    const state = transformClientState(analyze ? markValueSources(source, file, identity) : source, file);
    const withConditionals = file.endsWith('.screen.tsx') ? desugarJsxConditionals(state, file) : state;
    const marked = markPureComponents(markRuntimeText(withConditionals, file, warn), file);
    const callbacks = cacheInlineCallbacks(marked, file, identity);

    const result = cacheDerivedValues(callbacks, file, identity);

    return analyze ? attachValueInputs(result, file) : result;
  });
}
