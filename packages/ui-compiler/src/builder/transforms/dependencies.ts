import type { ValueOrigin } from '@bedrock-core/ui-runtime/compile';
import { combineOrigins } from '../valueDependencies.ts';
import * as ts from './syntax.ts';

type Reference = { prop: string | undefined; owner: ts.Identifier; field?: string } | { context: ts.Identifier; field?: string };
type Origins = readonly (ValueOrigin | Reference)[];

function componentOf(node: ts.Node): ts.Identifier | undefined {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (ts.isFunctionDeclaration(parent) || ts.isFunctionExpression(parent) || ts.isArrowFunction(parent)) {
      const name = !ts.isArrowFunction(parent) && parent.name
        ? parent.name
        : ts.isVariableDeclaration(parent.parent) ? parent.parent.name : undefined;

      if (name && ts.isIdentifier(name) && /^[A-Z]/.test(name.text)) { return name; }
    }
  }

  return undefined;
}

export function writesIn(file: ts.SourceFile, symbol: (node: ts.Node) => ts.Symbol | undefined): Set<ts.Symbol> {
  const writes = new Set<ts.Symbol>();

  const target = (node: ts.Node): void => {
    if (ts.isIdentifier(node)) {
      const binding = symbol(node);

      if (binding) { writes.add(binding); }
    } else if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
      target(node.expression);
    } else {
      node.forEachChild(target);
    }
  };

  const visit = (node: ts.Node): void => {
    if (ts.isBinaryExpression(node) && node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && node.operatorToken.kind <= ts.SyntaxKind.LastAssignment) {
      target(node.left);
    } else if (ts.isPostfixUnaryExpression(node) || (ts.isPrefixUnaryExpression(node)
      && [ts.SyntaxKind.PlusPlusToken, ts.SyntaxKind.MinusMinusToken].includes(node.operator))) {
      target(node.operand);
    } else if (ts.isDeleteExpression(node)) {
      target(node.expression);
    } else if ((ts.isForOfStatement(node) || ts.isForInStatement(node)) && !ts.isVariableDeclarationList(node.initializer)) {
      target(node.initializer);
    }

    node.forEachChild(visit);
  };

  visit(file);

  return writes;
}

/** Keep caller and provider references symbolic until the component actually renders. */
export function dependencyReader(
  file: ts.SourceFile,
  symbol: (node: ts.Node) => ts.Symbol | undefined,
  coreName: (node: ts.Expression) => string | undefined,
  unwrap: (node: ts.Expression) => ts.Expression,
  constant: (node: ts.Expression) => boolean,
  writes = writesIn(file, symbol),
): (input: ts.Expression) => Origins {
  const cache = new Map<ts.Symbol, Origins>();

  const reference = (input: ts.Expression, path: string[] = [], seen = new Set<ts.Symbol>()): Reference | undefined => {
    const node = unwrap(input);

    if (path.length > 2) { return undefined; }

    if (ts.isPropertyAccessExpression(node)) { return reference(node.expression, [node.name.text, ...path], seen); }

    if (ts.isElementAccessExpression(node) && ts.isStringLiteral(node.argumentExpression)) {
      return reference(node.expression, [node.argumentExpression.text, ...path], seen);
    }

    if (ts.isCallExpression(node) && coreName(node.expression) === 'useContext' && node.arguments.length === 1
      && ts.isIdentifier(node.arguments[0]) && path.length <= 1) {
      return { context: node.arguments[0], field: path[0] };
    }

    if (!ts.isIdentifier(node)) { return undefined; }

    const binding = symbol(node);

    if (!binding || seen.has(binding) || writes.has(binding)) { return undefined; }

    seen.add(binding);

    let declaration: ts.Node | undefined = binding.valueDeclaration?.resolve();

    if (declaration && ts.isBindingElement(declaration) && ts.isObjectBindingPattern(declaration.parent)
      && !declaration.dotDotDotToken && (!declaration.initializer || constant(declaration.initializer))) {
      const key = declaration.propertyName ?? declaration.name;

      if (!key || (!ts.isIdentifier(key) && !ts.isStringLiteral(key))) { return undefined; }

      path = [key.text, ...path];
      declaration = declaration.parent.parent;
    }

    if (declaration && ts.isVariableDeclaration(declaration) && declaration.initializer && (declaration.parent.flags & ts.NodeFlags.Const)) {
      return reference(declaration.initializer, path, seen);
    }

    if (declaration && ts.isParameterDeclaration(declaration) && !declaration.dotDotDotToken
      && (ts.isFunctionDeclaration(declaration.parent) || ts.isFunctionExpression(declaration.parent) || ts.isArrowFunction(declaration.parent))
      && path.length <= 2 && declaration.parent.parameters[0] === declaration) {
      const owner = componentOf(declaration);

      if (owner && (owner.parent === declaration.parent || owner.parent === declaration.parent.parent)) {
        return { prop: path[0], owner, field: path[1] };
      }
    }

    return undefined;
  };

  const read = (input: ts.Expression): Origins => {
    const node = unwrap(input);
    const ref = reference(node);

    if (ref) { return [ref]; }

    if (ts.isIdentifier(node)) {
      const value = symbol(node);

      if (!value || writes.has(value)) { return ['unknown']; }

      const known = cache.get(value);

      if (known) { return known; }

      const declaration = value.valueDeclaration?.resolve();

      if (!declaration) { return ['unknown']; }

      if (ts.isBindingElement(declaration) && ts.isArrayBindingPattern(declaration.parent)
        && declaration.parent.elements[0] === declaration && !declaration.initializer && !declaration.dotDotDotToken) {
        const tuple = declaration.parent.parent;

        if (ts.isVariableDeclaration(tuple) && (tuple.parent.flags & ts.NodeFlags.Const) && tuple.initializer) {
          const call = unwrap(tuple.initializer);
          const name = ts.isCallExpression(call) && coreName(unwrap(call.expression));

          if (name === 'useClientState') { return ['client']; }

          if (name === 'useState' || name === 'useReducer') { return ['runtime']; }
        }
      }

      if (!ts.isVariableDeclaration(declaration) || !ts.isIdentifier(declaration.name)
        || !(declaration.parent.flags & ts.NodeFlags.Const) || !declaration.initializer) { return ['unknown']; }

      const initializer = unwrap(declaration.initializer);

      if (ts.isObjectLiteralExpression(initializer) || ts.isArrayLiteralExpression(initializer)) { return ['unknown']; }

      cache.set(value, ['unknown']);
      const origins = read(initializer);

      cache.set(value, origins);

      return origins;
    }

    if (ts.isConditionalExpression(node)) {
      return combineOrigins([read(node.condition), read(node.whenTrue), read(node.whenFalse)]);
    }

    if (ts.isTemplateExpression(node)) { return combineOrigins(node.templateSpans.map(span => read(span.expression))); }

    if (ts.isTypeOfExpression(node)) { return read(node.expression); }

    if (ts.isBinaryExpression(node)) {
      const op = node.operatorToken.kind;

      if (op >= ts.SyntaxKind.FirstAssignment && op <= ts.SyntaxKind.LastAssignment) { return ['unknown']; }

      return combineOrigins([read(node.left), read(node.right)]);
    }

    if (ts.isPrefixUnaryExpression(node)) {
      return node.operator === ts.SyntaxKind.PlusPlusToken || node.operator === ts.SyntaxKind.MinusMinusToken
        ? ['unknown']
        : read(node.operand);
    }

    if (constant(node)) { return ['build']; }

    if (ts.isCallExpression(node)) { return combineOrigins([['unknown'], read(node.expression), ...node.arguments.map(read)]); }

    if (ts.isArrayLiteralExpression(node)) { return combineOrigins(node.elements.map(read)); }

    if (ts.isObjectLiteralExpression(node)) {
      return combineOrigins(node.properties.map(item =>
        ts.isPropertyAssignment(item) && !ts.isComputedPropertyName(item.name) ? read(item.initializer) : ['unknown']));
    }

    if (ts.isPropertyAccessExpression(node)) { return combineOrigins([['unknown'], read(node.expression)]); }

    if (ts.isElementAccessExpression(node)) { return combineOrigins([['unknown'], read(node.expression), read(node.argumentExpression)]); }

    return ['unknown'];
  };

  return read;
}

/** Match the last writer of a value. A later spread can replace an explicit attribute. */
export function annotateSources(
  source: string, file: ts.SourceFile, identity: string, coreName: (node: ts.Expression) => string | undefined,
  factory: (node: ts.Expression) => boolean, read: (node: ts.Expression) => Origins,
  inScope: (id: ts.Identifier, site: ts.Node) => boolean,
): string {
  const edits: { at: number; text: string }[] = [];
  let helper = '__coreInputs';

  while (source.includes(helper)) { helper += '_'; }

  const refCode = (ref: Reference, site: ts.Node): string => {
    if ('prop' in ref ? ref.prop === undefined || componentOf(site) !== ref.owner || !inScope(ref.owner, site) : !inScope(ref.context, site)) {
      return '{origins:["unknown"]}';
    }

    const lookup = 'prop' in ref ? 'prop(' + ref.owner.text + ',' + JSON.stringify(ref.prop) : 'context(' + ref.context.text;

    return helper + '.' + lookup + (ref.field === undefined ? '' : ',' + JSON.stringify(ref.field)) + ')';
  };

  const forwarded = (expr: ts.Expression, site: ts.Node): ts.Identifier | undefined => {
    const parts = read(expr);
    const ref = parts[0];

    return parts.length === 1 && typeof ref === 'object' && 'prop' in ref && ref.prop === undefined
      && ref.owner === componentOf(site) && inScope(ref.owner, site)
      ? ref.owner
      : undefined;
  };

  const encode = (origins: Origins, site: ts.Node): string => {
    if (origins.every(value => typeof value === 'string')) { return JSON.stringify(origins); }

    const parts = origins.map(value => typeof value === 'string' ? JSON.stringify(value) : '...' + refCode(value, site) + '.origins');

    return helper + '.merge([' + parts.join(',') + '])';
  };

  // A literal in an alternative return can occupy the same channel as a
  // different literal. JSX child conditions have separate visibility gates.
  const guarded = (origins: Origins, site: ts.Node): Origins => {
    const parts: Origins[] = [origins];

    for (let node = site.parent; node; node = node.parent) {
      if (ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) || ts.isArrowFunction(node)) { break; }

      if (ts.isConditionalExpression(node) && !(identity.endsWith('.screen.tsx') && ts.isJsxExpression(node.parent))) {
        parts.push(read(node.condition));
      }

      if (ts.isIfStatement(node)) { parts.push(read(node.expression)); }

      if (ts.isReturnStatement(node) && ts.isBlock(node.parent)) {
        for (const previous of node.parent.statements) {
          if (previous === node) { break; }

          if (ts.isIfStatement(previous) && (ts.isReturnStatement(previous.thenStatement)
            || (ts.isBlock(previous.thenStatement) && previous.thenStatement.statements.some(ts.isReturnStatement)))) {
            parts.push(read(previous.expression));
          }
        }
      }
    }

    return parts.length === 1 ? origins : combineOrigins(parts);
  };

  const describe = (input: Origins, site: ts.Node, expression?: ts.Expression): string => {
    const origins = guarded(input, site);

    if (origins.length === 1 && typeof origins[0] !== 'string') { return refCode(origins[0], site); }

    const fields = new Map<string, string>();

    if (expression && ts.isObjectLiteralExpression(expression)) {
      for (const prop of expression.properties) {
        if (ts.isSpreadAssignment(prop) || ts.isComputedPropertyName(prop.name)) { fields.clear(); continue; }

        const key = ts.isStringLiteral(prop.name) ? prop.name.text : prop.name.getText(file);
        const member = ts.isPropertyAssignment(prop)
          ? read(prop.initializer)
          : ts.isShorthandPropertyAssignment(prop) ? read(prop.name) : ['unknown'] as const;

        fields.set(key, encode(guarded(member, site), site));
      }
    }

    const members = [...fields].map(([key, value]) => '[' + JSON.stringify(key) + ']:' + value);

    return '{origins:' + encode(origins, site) + (members.length ? ',fields:{' + members.join(',') + '}' : '') + '}';
  };

  let line = 1;
  let lineStart = 0;
  let next = source.indexOf('\n');

  const metadata = (node: ts.Node, origins: Origins): string => {
    const start = node.getStart(file);

    while (next !== -1 && next < start) {
      line++;
      lineStart = next + 1;
      next = source.indexOf('\n', lineStart);
    }

    const site = [identity, line, start - lineStart + 1].join(':');

    return '{"site":' + JSON.stringify(site) + ',"origins":' + encode(guarded(origins, node), node) + '}';
  };

  const child = (item: ts.JsxChild): Origins => {
    if (ts.isJsxText(item)) { return ['build']; }

    if (ts.isJsxExpression(item)) { return item.expression ? read(item.expression) : ['build']; }

    return ['unknown'];
  };

  const visit = (node: ts.Node): void => {
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
      const opening = ts.isJsxElement(node) ? node.openingElement : node;
      const tag = !ts.isJsxNamespacedName(opening.tagName) && coreName(opening.tagName);

      if (tag && /^[A-Z]/.test(tag)) {
        const key = tag === 'Text' ? 'children' : tag === 'Image' ? 'texture' : undefined;
        let origins: Origins | undefined;
        let visible: Origins | undefined;

        for (const attr of opening.attributes.properties) {
          if (ts.isJsxSpreadAttribute(attr)) {
            const owner = forwarded(attr.expression, node);

            if (key) { origins = owner ? [{ prop: key, owner }] : ['unknown']; }

            visible = owner ? [{ prop: 'visible', owner }] : visible && ['unknown'];
            continue;
          }

          const name = attr.name.getText(file);

          if (name === '__valueSource' || name === '__visibleSource') { return; }

          if (name === key || name === 'visible') {
            const value: Origins = !attr.initializer || ts.isStringLiteral(attr.initializer) ? ['build'] : child(attr.initializer);

            if (name === 'visible') { visible = value; } else { origins = value; }
          }
        }

        if (tag === 'Text' && ts.isJsxElement(node) && node.children.some(item =>
          ts.isJsxText(item) ? item.text.trim().length > 0 : !ts.isJsxExpression(item) || item.expression !== undefined)) {
          origins = combineOrigins(node.children.map(child));
        }

        if (origins) {
          edits.push({ at: opening.attributes.end, text: ' __valueSource={' + metadata(opening, origins) + '}' });
        }

        if (visible) {
          edits.push({ at: opening.attributes.end, text: ' __visibleSource={' + metadata(opening, visible) + '}' });
        }
      } else if (!tag && /^[A-Z]/.test(opening.tagName.getText(file))) {
        const inputs = new Map<string, string>();
        let spread: ts.Identifier | undefined;

        for (const attr of opening.attributes.properties) {
          if (ts.isJsxSpreadAttribute(attr)) {
            inputs.clear();
            spread = forwarded(attr.expression, node);
            continue;
          }

          const key = attr.name.getText(file);

          if (key === 'key' || key === 'ref') { continue; }

          const value = attr.initializer;
          const expression = value && ts.isJsxExpression(value) ? value.expression : undefined;

          inputs.set(key, describe(!value || ts.isStringLiteral(value) ? ['build'] : child(value), node, expression));
        }

        if (ts.isJsxElement(node)) {
          const children = node.children.filter(item => ts.isJsxText(item)
            ? item.text.trim().length > 0
            : !ts.isJsxExpression(item) || item.expression !== undefined);

          if (children.length) { inputs.set('children', describe(combineOrigins(children.map(child)), node)); }
        }

        const entries = [...inputs].map(([key, value]) => '[' + JSON.stringify(key) + ',' + value + ']');

        if (spread) { entries.unshift('...' + helper + '.forward(' + spread.text + ')'); }

        if (entries.length) {
          edits.push({ at: opening.attributes.end, text: ' ' + helper + '={[' + entries.join(',') + ']}' });
        }
      }
    } else if (ts.isCallExpression(node)) {
      const jsx = factory(node.expression);
      const target = jsx ? node.arguments[0] : node.expression;
      const tag = target && coreName(target);
      const props = node.arguments[jsx ? 1 : 0];

      if (!jsx && tag === 'createContext' && props) {
        edits.push({ at: node.getStart(file), text: helper + '.register(' },
          { at: node.end, text: ',' + describe(read(props), node, props) + ')' });
      }

      if (tag && /^[A-Z]/.test(tag) && props && ts.isObjectLiteralExpression(props)) {
        const key = tag === 'Text' ? 'children' : tag === 'Image' ? 'texture' : undefined;
        let origins: Origins | undefined;
        let visible: Origins | undefined;

        for (const prop of props.properties) {
          if (ts.isSpreadAssignment(prop) || ts.isComputedPropertyName(prop.name)) {
            if (key) { origins = ['unknown']; }

            if (visible) { visible = ['unknown']; }

            continue;
          }

          const name = ts.isStringLiteral(prop.name) ? prop.name.text : prop.name.getText(file);

          if (name === '__valueSource' || name === '__visibleSource') { return; }

          if (name === key || name === 'visible') {
            const value: Origins = ts.isPropertyAssignment(prop)
              ? read(prop.initializer)
              : ts.isShorthandPropertyAssignment(prop) ? read(prop.name) : ['unknown'];

            if (name === 'visible') { visible = value; } else { origins = value; }
          }
        }

        if (origins || visible) {
          const prefix = props.properties.length && !props.properties.hasTrailingComma ? ', ' : ' ';
          const fields: string[] = [];

          if (origins) { fields.push('__valueSource: ' + metadata(node, origins)); }

          if (visible) { fields.push('__visibleSource: ' + metadata(node, visible)); }

          edits.push({ at: props.end - 1, text: prefix + fields.join(', ') });
        }
      }
    }

    node.forEachChild(visit);
  };

  visit(file);
  let result = source;

  for (const edit of edits.sort((a, b) => b.at - a.at)) {
    result = result.slice(0, edit.at) + edit.text + result.slice(edit.at);
  }

  return result.includes(helper)
    ? result + '\nimport { __valueInputs as ' + helper + ' } from "@bedrock-core/ui-runtime/compile";\n'
    : result;
}

/** Preserve JSX until conditional lowering finishes. The marker never reaches component props. */
export function attachValueInputs(source: string, fileName: string): string {
  const helper = source.match(/import \{ __valueInputs as (__coreInputs_*) \}/)?.[1];

  if (!helper || !source.includes(' ' + helper + '={')) { return source; }

  using parsed = ts.parseSource(fileName, source);
  const { file } = parsed;
  const edits: { start: number; end: number; text: string }[] = [];

  const visit = (node: ts.Node): void => {
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
      const opening = ts.isJsxElement(node) ? node.openingElement : node;
      const attr = opening.attributes.properties.find(item => ts.isJsxAttribute(item) && item.name.getText(file) === helper);

      if (attr && ts.isJsxAttribute(attr) && attr.initializer && ts.isJsxExpression(attr.initializer) && attr.initializer.expression) {
        const start = node.getStart(file);
        const nested = ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent) || ts.isJsxAttribute(node.parent);
        const args = attr.initializer.expression.getText(file);

        edits.push({ start, end: start, text: (nested ? '{' : '') + helper + '.attach(' },
          { start: attr.getStart(file), end: attr.end, text: '' },
          { start: node.end, end: node.end, text: ',' + args + ')' + (nested ? '}' : '') });
      }
    }

    node.forEachChild(visit);
  };

  visit(file);
  let result = source;

  for (const edit of edits.reverse().sort((a, b) => b.start - a.start)) {
    result = result.slice(0, edit.start) + edit.text + result.slice(edit.end);
  }

  return result;
}
