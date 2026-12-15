import * as ts from './syntax.ts';
import { annotateSources, dependencyReader } from './dependencies.ts';

/** Mark @bedrock-core text expressions whose values cannot be proven constant from their source. */
export function markRuntimeText(source: string, fileName = 'screen.tsx', warn?: (message: string) => void): string {
  return transform(source, fileName, warn);
}

/** Record the authored expression before client-state and JSX lowering. */
export function markValueSources(source: string, fileName: string, identity: string): string {
  return transform(source, fileName, undefined, identity);
}

function transform(source: string, fileName: string, warn?: (message: string) => void, identity?: string): string {
  if (!/Text|List/.test(source) && (identity === undefined || !/Image|visible|createContext|<[A-Z]/.test(source))) {
    return source;
  }

  const name = fileName.replaceAll('\\', '/');

  using analysis = ts.analyzeSource(name, source);
  const { file, checker } = analysis;
  const imports = new Map<ts.Symbol, string>();
  const namespaces = new Set<ts.Symbol>();
  const localeInstances = new Set<ts.Symbol>();
  const factories = new Set<ts.Symbol>();
  const symbol = (node: ts.Node): ts.Symbol | undefined => identity !== undefined && ts.isIdentifier(node)
    && ts.isShorthandPropertyAssignment(node.parent) && node.parent.name === node
    ? checker.getShorthandAssignmentValueSymbol(node.parent)
    : checker.getSymbolAtLocation(node);

  const remember = (set: Set<ts.Symbol>, node: ts.Node): void => {
    const value = symbol(node);

    if (value !== undefined) {
      set.add(value);
    }
  };

  for (const statement of file.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier) || statement.importClause?.phaseModifier === ts.SyntaxKind.TypeKeyword) {
      continue;
    }

    const specifier = statement.moduleSpecifier.text;
    const core = /^@bedrock-core\/(?:ui|ui-runtime)$/.test(specifier)
      || (name.includes('/ui-runtime/') && specifier.startsWith('.') && /(?:^|\/)(?:Text|components)(?:\.[jt]sx?)?$/.test(specifier));
    const factory = /^@bedrock-core\/(?:ui|ui-runtime)\/jsx(?:-dev)?-runtime$/.test(specifier);
    const bindings = statement.importClause?.namedBindings;

    if (bindings === undefined) {
      continue;
    }

    if (ts.isNamespaceImport(bindings)) {
      if (core) {
        remember(namespaces, bindings.name);
      }
    } else {
      for (const binding of bindings.elements) {
        const imported = binding.propertyName?.text ?? binding.name.text;

        if (!binding.isTypeOnly && imported === 'i18n' && /(?:^|\/)(?:texts|i18n)(?:\/index)?(?:\.[cm]?[jt]s)?$/.test(specifier)) {
          remember(localeInstances, binding.name);
        }

        if (!binding.isTypeOnly && core && (imported === 'Text' || imported === 'List' || identity !== undefined)) {
          const value = symbol(binding.name);

          if (value) { imports.set(value, imported); }
        }

        if (!binding.isTypeOnly && factory && /^(?:jsx|jsxs|jsxDEV)$/.test(imported)) {
          remember(factories, binding.name);
        }
      }
    }
  }

  if (identity === undefined && imports.size === 0 && namespaces.size === 0) {
    return source;
  }

  const unwrap = (node: ts.Expression): ts.Expression =>
    ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isTypeAssertionExpression(node)
    || ts.isNonNullExpression(node) || ts.isSatisfiesExpression(node)
      ? unwrap(node.expression)
      : node;

  const coreName = (input: ts.Expression, seen = new Set<ts.Symbol>()): string | undefined => {
    const node = unwrap(input);

    if (ts.isPropertyAccessExpression(node)) {
      const owner = symbol(node.expression);

      return owner !== undefined && namespaces.has(owner) ? node.name.text : undefined;
    }

    const value = symbol(node);

    if (value === undefined || seen.has(value)) {
      return undefined;
    }

    if (imports.has(value)) { return imports.get(value); }

    seen.add(value);
    const declaration = value.valueDeclaration?.resolve();

    return declaration !== undefined && ts.isVariableDeclaration(declaration) && declaration.initializer !== undefined
      && (declaration.parent.flags & ts.NodeFlags.Const) !== 0
      ? coreName(declaration.initializer, seen)
      : undefined;
  };

  const isText = (input: ts.Expression): boolean => coreName(input) === 'Text';

  const scalar = (expression: ts.Expression): boolean =>
    ts.isStringLiteral(expression) || ts.isNoSubstitutionTemplateLiteral(expression) || ts.isNumericLiteral(expression)
    || expression.kind === ts.SyntaxKind.TrueKeyword || expression.kind === ts.SyntaxKind.FalseKeyword;

  const fixedArguments = (args: ts.Expression): boolean =>
    ts.isArrayLiteralExpression(args)
      ? args.elements.every(scalar)
      : ts.isObjectLiteralExpression(args) && args.properties.every(prop =>
        ts.isPropertyAssignment(prop) && !ts.isComputedPropertyName(prop.name) && scalar(prop.initializer));

  const fixedRowInputs = new Set<ts.Symbol>();

  const constant = (input: ts.Expression, seen = new Set<ts.Symbol>()): boolean => {
    const node = unwrap(input);

    if (fixedRowInputs.size) {
      let base = node;

      while (ts.isPropertyAccessExpression(base)) { base = base.expression; }

      if (ts.isIdentifier(base) && fixedRowInputs.has(symbol(base)!)) { return true; }
    }

    if (ts.isStringLiteral(node) || ts.isNumericLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)
      || node.kind === ts.SyntaxKind.TrueKeyword || node.kind === ts.SyntaxKind.FalseKeyword || node.kind === ts.SyntaxKind.NullKeyword) {
      return true;
    }

    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'raw'
      && (node.arguments.length === 1 || (node.arguments.length === 2 && fixedArguments(node.arguments[1])))) {
      const instance = symbol(node.expression.expression);
      const selector = node.arguments[0];

      if (instance && localeInstances.has(instance) && selector) {
        if (ts.isStringLiteral(selector)) { return true; }

        if (ts.isArrowFunction(selector) && selector.parameters.length === 1 && ts.isIdentifier(selector.parameters[0].name)) {
          let path: ts.Node = selector.body;

          while (ts.isPropertyAccessExpression(path)) { path = path.expression; }

          return ts.isIdentifier(path) && path.text === selector.parameters[0].name.text;
        }
      }
    }

    if (ts.isTemplateExpression(node)) {
      return node.templateSpans.every(span => constant(span.expression, new Set(seen)));
    }

    if (ts.isPrefixUnaryExpression(node)) {
      return constant(node.operand, seen);
    }

    if (ts.isArrayLiteralExpression(node)) {
      return node.elements.every(item => !ts.isSpreadElement(item) && constant(item, new Set(seen)));
    }

    if (ts.isObjectLiteralExpression(node)) {
      return node.properties.every(item => ts.isPropertyAssignment(item) && !ts.isComputedPropertyName(item.name) && constant(item.initializer, new Set(seen)));
    }

    if (!ts.isIdentifier(node)) {
      return false;
    }

    const value = symbol(node);

    if (value === undefined || seen.has(value)) {
      return false;
    }

    seen.add(value);
    const declaration = value.valueDeclaration?.resolve();

    if (declaration === undefined || !ts.isVariableDeclaration(declaration) || declaration.initializer === undefined
      || (declaration.parent.flags & ts.NodeFlags.Const) === 0) {
      return false;
    }

    const initializer = unwrap(declaration.initializer);

    return !ts.isObjectLiteralExpression(initializer) && !ts.isArrayLiteralExpression(initializer) && constant(initializer, seen);
  };

  if (identity !== undefined) {
    const inScope = (id: ts.Identifier, site: ts.Node): boolean => {
      const binding = symbol(id);
      const visible = checker.getSymbolsInScope(site, ts.SymbolFlags.Value | ts.SymbolFlags.Alias).find(value => value.name === id.text);

      return !!binding && !!visible && (visible === binding || checker.getExportSymbolOfSymbol(visible) === binding);
    };

    return annotateSources(source, file, identity, coreName, node => factories.has(symbol(node)!),
      dependencyReader(file, symbol, coreName, unwrap, constant), inScope);
  }

  const fixedItems = (input: ts.Expression): boolean => {
    const node = unwrap(input);

    if (ts.isArrayLiteralExpression(node)) { return constant(node); }

    if (!ts.isIdentifier(node)) { return false; }

    const binding = symbol(node)?.valueDeclaration?.resolve();

    if (!binding || !ts.isVariableDeclaration(binding) || !binding.initializer
      || (binding.parent.flags & ts.NodeFlags.Const) === 0) { return false; }

    const value = binding.initializer;

    return ts.isAsExpression(value) && value.type.getText(file) === 'const'
      && ts.isArrayLiteralExpression(value.expression) && constant(value.expression);
  };

  const edits: { at: number; text: string }[] = [];
  const propertyName = (node: ts.Node & { name?: ts.PropertyName }): string | undefined =>
    node.name && (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name)) ? node.name.text : undefined;

  const checkText = (node: ts.Node, seen = new Set<ts.Symbol>()): void => {
    if (!warn) { return; }

    if (ts.isJsxExpression(node)) {
      if (node.expression) { checkText(node.expression, seen); }

      return;
    }

    if (ts.isIdentifier(node)) {
      const value = symbol(node);
      const declaration = value?.valueDeclaration?.resolve();

      if (value && !seen.has(value) && declaration && ts.isVariableDeclaration(declaration)
        && (declaration.parent.flags & ts.NodeFlags.Const) !== 0 && declaration.initializer) {
        seen.add(value);
        checkText(declaration.initializer, seen);
      }

      return;
    }

    if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isParenthesizedExpression(node)) {
      checkText(node.expression, seen);

      return;
    }

    const literal = ts.isStringLiteral(node) || ts.isJsxText(node) || ts.isNoSubstitutionTemplateLiteral(node) ? node.text.trim() : '';
    const raw = ts.isObjectLiteralExpression(node) && node.properties.some(prop =>
      ['translate', 'rawtext', 'text', 'score', 'selector'].includes(propertyName(prop) ?? ''));

    if (!raw && !/^[a-z_][\w-]*(?:\.[\w-]+)+$/i.test(literal)) { return; }

    const line = source.slice(0, node.getStart(file)).split('\n').length;

    warn(fileName + ':' + String(line) + ': ' + (raw ? 'Hand-written RawMessage' : 'Possible language key ' + JSON.stringify(literal))
      + ' in UI text. Define translations in RP/texts TypeScript and use i18n.raw(...).');
  };

  const markObject = (input: ts.Expression): void => {
    const node = unwrap(input);

    if (!ts.isObjectLiteralExpression(node)) {
      edits.push({ at: input.getStart(file), text: '{ ...(' }, { at: input.end, text: '), __textDynamic: true }' });

      return;
    }

    if (node.properties.some(item => propertyName(item) === '__textDynamic')) {
      return;
    }

    const caption = node.properties.findLast(item => propertyName(item) === 'children');

    if (caption && ts.isPropertyAssignment(caption)) { checkText(caption.initializer); }

    const lastSpread = node.properties.findLastIndex(ts.isSpreadAssignment);

    if (caption === undefined && lastSpread < 0) {
      return;
    }

    if (caption !== undefined && node.properties.indexOf(caption) > lastSpread && ts.isPropertyAssignment(caption) && constant(caption.initializer)) {
      return;
    }

    edits.push({ at: node.end - 1, text: (node.properties.length > 0 && !node.properties.hasTrailingComma ? ', ' : ' ') + '__textDynamic: true' });
  };

  const visit = (node: ts.Node): void => {
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
      const opening = ts.isJsxElement(node) ? node.openingElement : node;

      if (!ts.isJsxNamespacedName(opening.tagName) && coreName(opening.tagName) === 'List') {
        const attrs = opening.attributes.properties;
        const items = attrs.find(attr => ts.isJsxAttribute(attr) && attr.name.getText(file) === 'items');

        if (items && ts.isJsxAttribute(items) && items.initializer && ts.isJsxExpression(items.initializer)
          && items.initializer.expression && fixedItems(items.initializer.expression)
          && !attrs.some(attr => ts.isJsxSpreadAttribute(attr) || ['max', '__fixedItems'].includes(attr.name.getText(file)))) {
          edits.push({ at: opening.attributes.end, text: ' __fixedItems={true}' });

          const row = attrs.find(attr => ts.isJsxAttribute(attr) && attr.name.getText(file) === 'row');
          const input = row && ts.isJsxAttribute(row) && row.initializer && ts.isJsxExpression(row.initializer)
            ? row.initializer.expression
            : undefined;

          if (input && (ts.isArrowFunction(input) || ts.isFunctionExpression(input))) {
            for (const param of input.parameters) {
              if (ts.isIdentifier(param.name)) { remember(fixedRowInputs, param.name); }
            }
          }
        }
      }

      if (!ts.isJsxNamespacedName(opening.tagName) && isText(opening.tagName) && !opening.attributes.properties.some(item => ts.isJsxAttribute(item) && item.name.getText(file) === '__textDynamic')) {
        const attributes = opening.attributes.properties;
        const caption = attributes.find(item => ts.isJsxAttribute(item) && item.name.getText(file) === 'children');

        if (caption && ts.isJsxAttribute(caption) && caption.initializer) { checkText(caption.initializer); }

        if (ts.isJsxElement(node)) { node.children.forEach(child => checkText(child)); }

        const dynamicAttribute = caption !== undefined && ts.isJsxAttribute(caption) && caption.initializer !== undefined
          && ts.isJsxExpression(caption.initializer) && caption.initializer.expression !== undefined && !constant(caption.initializer.expression);
        const dynamicChildren = ts.isJsxElement(node) && node.children.some(child => ts.isJsxExpression(child) && child.expression !== undefined && !constant(child.expression));

        if (dynamicChildren || dynamicAttribute || attributes.some(ts.isJsxSpreadAttribute)) {
          edits.push({ at: opening.attributes.end, text: ' __textDynamic={true}' });
        }
      }
    } else if (ts.isCallExpression(node)) {
      if (isText(node.expression) && node.arguments[0] !== undefined) {
        markObject(node.arguments[0]);
      } else {
        const factory = symbol(node.expression);

        if (factory !== undefined && factories.has(factory) && node.arguments[0] !== undefined && isText(node.arguments[0]) && node.arguments[1] !== undefined) {
          markObject(node.arguments[1]);
        }
      }
    }

    node.forEachChild(visit);
  };

  visit(file);
  edits.sort((a, b) => b.at - a.at);

  let result = source;

  for (const edit of edits) {
    result = result.slice(0, edit.at) + edit.text + result.slice(edit.at);
  }

  return result;
}
