import * as ts from './syntax.ts';
import { desugarJsxConditionals } from './sugar.ts';
import { pressEffects, type PressAction } from './press.ts';

/** Lower reads and setter closures while their lexical bindings are still available. */
export function transformClientState(source: string, name: string): string {
  const delegates = /\bonPress\s*=\s*\{/.test(source) && source.includes('@bedrock-core/ui');

  if ((!source.includes('useClientState') && !delegates) || source.includes('/* @bedrock-core/client-state */') || !/\.[cm]?[jt]sx?$/.test(name)) { return source; }

  using analysis = ts.analyzeSource(name, source);
  const { file, checker } = analysis;
  const symbol = (node: ts.Node): ts.Symbol | undefined => checker.getSymbolAtLocation(node);
  const hooks = new Map<ts.Symbol, string>();
  const namespaces = new Set<ts.Symbol>();

  for (const statement of file.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)
      || !/^@bedrock-core\/(ui|ui-runtime)$/.test(statement.moduleSpecifier.text)) { continue; }

    const bindings = statement.importClause?.namedBindings;

    if (!bindings || statement.importClause?.phaseModifier === ts.SyntaxKind.TypeKeyword) { continue; }

    if (ts.isNamespaceImport(bindings)) { namespaces.add(symbol(bindings.name)!); continue; }

    for (const imported of bindings.elements) {
      if (!imported.isTypeOnly) { hooks.set(symbol(imported.name)!, (imported.propertyName ?? imported.name).text); }
    }
  }

  const coreName = (node: ts.Expression): string | undefined =>
    ts.isPropertyAccessExpression(node) && namespaces.has(symbol(node.expression)!) ? node.name.text : hooks.get(symbol(node)!);

  if (!hooks.size && !namespaces.size) { return source; }

  const setters = new Map<ts.Symbol, string>();
  const values = new Map<ts.Symbol, string>();
  const slots = new Map<ts.Symbol, ts.Symbol>();
  const edits: { start: number; end: number; text: string }[] = [];
  let helper = '__coreClientState';

  while (source.includes(helper)) { helper += '_'; }

  const fail = (node: ts.Node, reason: string): never => {
    throw new Error(name + ':' + source.slice(0, node.getStart(file)).split('\n').length + ': ' + reason);
  };

  const edit = (node: ts.Node, text: string): void => { edits.push({ start: node.getStart(file), end: node.end, text }); };

  const collect = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && node.initializer && ts.isCallExpression(node.initializer)) {
      const callee = node.initializer.expression;

      if (coreName(callee) === 'useClientState') {
        if (!ts.isArrayBindingPattern(node.name)) { fail(node, 'Destructure useClientState as [value, setValue].'); } else {
          const [read, write] = node.name.elements;
          let setter: string;

          if (write && ts.isBindingElement(write) && write.name && ts.isIdentifier(write.name)) {
            setter = write.name.text;
            const binding = symbol(write.name)!;

            setters.set(binding, setter);

            if (read && ts.isBindingElement(read) && read.name) { slots.set(symbol(read.name)!, binding); }
          } else {
            setter = helper + 'Setter' + values.size;
            edits.push({ start: node.name.end - 1, end: node.name.end - 1, text: (node.name.elements.hasTrailingComma ? ' ' : ', ') + setter });
          }

          if (read && ts.isBindingElement(read) && read.name) { values.set(symbol(read.name)!, setter); }
        }
      }
    }

    node.forEachChild(collect);
  };

  collect(file);

  if (!values.size && !setters.size && !delegates) { return source; }

  const unwrap = (node: ts.Expression): ts.Expression => ts.isParenthesizedExpression(node) || ts.isAsExpression(node)
    || ts.isNonNullExpression(node) || ts.isSatisfiesExpression(node)
    ? unwrap(node.expression)
    : node;
  const stateOf = (node: ts.Expression): string | undefined => values.get(symbol(unwrap(node))!);

  type Predicate = { state: string; setter?: string; invert: boolean };
  const predicates = new Map<ts.Symbol, Predicate>();
  const isRead = (node: ts.Node): boolean => ts.isIdentifier(node) && (values.has(symbol(node)!) || predicates.has(symbol(node)!));
  const containsRead = (node: ts.Node): boolean => isRead(node) || !!node.forEachChild(containsReadOrContinue);

  function containsReadOrContinue(node: ts.Node): true | undefined { return containsRead(node) || undefined; }

  const jsxConditions = new Set<number>();

  const collectReads = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer
      && node.parent && ts.isVariableDeclarationList(node.parent) && (node.parent.flags & ts.NodeFlags.Const)) {
      const read = stateOf(node.initializer);

      if (read) {
        const binding = symbol(node.name)!;
        const slot = slots.get(symbol(unwrap(node.initializer))!);

        values.set(binding, read);

        if (slot) { slots.set(binding, slot); }
      } else {
        const test = predicate(node.initializer);

        if (test) { predicates.set(symbol(node.name)!, test); }
      }
    }

    if (ts.isJsxExpression(node) && node.expression) {
      const expr = unwrap(node.expression);
      const cond = ts.isConditionalExpression(expr)
        ? expr.condition
        : ts.isBinaryExpression(expr) && expr.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ? expr.left : undefined;

      if (cond && containsRead(cond)) { jsxConditions.add(cond.getStart(file)); }
    }

    node.forEachChild(collectReads);
  };

  const binding = (setter: string): string => helper + '.__clientBinding(' + setter + ')';

  const predicate = (node: ts.Expression): Predicate | undefined => {
    node = unwrap(node);
    const setter = stateOf(node);

    if (setter) { return { state: binding(setter), setter, invert: false }; }

    if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.ExclamationToken) {
      const inner = predicate(node.operand);

      if (inner) { return { ...inner, invert: !inner.invert }; }
    }

    if (ts.isBinaryExpression(node) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken].includes(node.operatorToken.kind)) {
      const left = stateOf(node.left);
      const right = stateOf(node.right);

      if (left || right) {
        if (left && right) { fail(node, 'Comparing two client state slots is unsupported.'); }

        if (containsRead(left ? node.right : node.left)) { fail(node, 'Compare client state with a build-time value.'); }

        return { state: helper + '.__clientEquals(' + (left ?? right) + ', ' + (left ? node.right : node.left).getText(file) + ')',
          invert: node.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsEqualsToken };
      }
    }

    return ts.isIdentifier(node) ? predicates.get(symbol(node)!) : undefined;
  };

  collectReads(file);

  if (jsxConditions.size) {
    const expanded = desugarJsxConditionals(source, name, jsxConditions);

    if (expanded !== source) { return transformClientState(expanded, name); }
  }

  const select = (test: NonNullable<ReturnType<typeof predicate>>, on: string, off: string): string => {
    if (test.invert) { [on, off] = [off, on]; }

    return test.setter
      ? helper + '.__clientSelect(' + test.setter + ', ' + on + ', ' + off + ')'
      : test.state + '.select(' + on + ', ' + off + ')';
  };

  const { expression, effect, lower, delegate, checkChoice } = pressEffects({ file, symbol, unwrap, slots, coreName, setters, fail });

  // Hoisted writers can appear before their hook or after the JSX. Materialize
  // them in dependency order at the first statement that consumes the action.
  type Writer = { statement: ts.Statement; declaration: string };
  const writers = new Map<ts.Block, Map<ts.Symbol, Writer>>();

  const declarePress = (node: ts.FunctionDeclaration | ts.FunctionExpression | ts.ArrowFunction, action: PressAction): void => {
    let statement: ts.Statement | undefined;
    let id: ts.Identifier | undefined;

    if (ts.isFunctionDeclaration(node)) {
      statement = node;
      id = node.name;
    } else if (action.forward && ts.isVariableDeclaration(node.parent) && ts.isIdentifier(node.parent.name)) {
      const list = node.parent.parent;

      if (ts.isVariableDeclarationList(list) && list.declarations.length === 1 && (list.flags & ts.NodeFlags.Const)
        && ts.isVariableStatement(list.parent)) {
        statement = list.parent;
        id = node.parent.name;
      }
    }

    if (!statement || !ts.isBlock(statement.parent) || !id) {
      if (ts.isFunctionDeclaration(node)) { fail(node, 'Declare a client press inside a component.'); }

      return edit(node, action.expression);
    }

    const bindings = writers.get(statement.parent) ?? new Map<ts.Symbol, Writer>();

    bindings.set(symbol(id)!, { statement, declaration: 'const ' + id.text + ' = ' + action.expression + ';' });
    writers.set(statement.parent, bindings);
    edit(statement, '');
  };

  const visit = (node: ts.Node): void => {
    if (ts.isJsxAttribute(node) && node.name.getText(file) === 'onRouteChange'
      && node.initializer && ts.isJsxExpression(node.initializer) && node.initializer.expression) {
      const handler = unwrap(node.initializer.expression);

      if (ts.isIdentifier(handler) && effect(handler)?.kind === 'setter') { return; }

      if (ts.isArrowFunction(handler) || ts.isFunctionExpression(handler)) {
        const call = expression(handler.body);
        const setter = call && ts.isCallExpression(call) && effect(call.expression)?.kind === 'setter' && call.expression.getText(file);

        if (setter && call && ts.isCallExpression(call)) {
          if (call.arguments.length !== 1 || containsRead(call.arguments[0]) || ts.isArrowFunction(call.arguments[0])
            || ts.isFunctionExpression(call.arguments[0])) { return fail(call, 'Derive the client value from the active route.'); }

          edit(handler, helper + '.__clientChange(' + setter + ', (' + handler.parameters.map(p => p.getText(file)).join(', ')
          + ') => (' + call.arguments[0].getText(file) + '))');

          return;
        }
      }
    }

    if (ts.isArrowFunction(node) || ts.isFunctionExpression(node) || ts.isFunctionDeclaration(node)) {
      const action = lower(node, helper);

      if (action) {
        declarePress(node, action);

        return;
      }

      const calls = delegate(node);

      if (calls) {
        const start = node.getStart(file);

        edits.push({ start, end: start, text: helper + '.__clientHandler(' }, { start: node.end, end: node.end, text: ', ' + calls + ')' });
      }
    }

    if (ts.isConditionalExpression(node)) {
      checkChoice(node);
      const test = predicate(node.condition);

      if (test) {
        if (containsRead(node.whenTrue) || containsRead(node.whenFalse)) {
          fail(node, 'Client ternary branches must resolve to build-time values.');
        }

        edit(node, select(test, node.whenTrue.getText(file), node.whenFalse.getText(file)));

        return;
      }
    }

    if (ts.isJsxExpression(node) && node.expression) {
      const test = predicate(node.expression);

      if (test) {
        const attr = node.parent && ts.isJsxAttribute(node.parent) ? node.parent.name.getText(file) : undefined;
        const asBoolean = attr === 'visible' || test.invert || !stateOf(node.expression);

        edit(node.expression, asBoolean ? select(test, 'true', 'false') : test.state);

        return;
      }
    }

    if (ts.isCallExpression(node) && effect(node.expression)) {
      fail(node, 'Place the client action in a single-write press callback. A client press cannot also run script effects.');
    }

    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer
      && effect(node.initializer)?.kind === 'setter') {
      effect(node.name);

      return;
    }

    if (ts.isTypeNode(node)) { return; }

    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && isRead(node.name)) { return; }

    if (ts.isBindingElement(node)) { return; }

    if (isRead(node)) {
      fail(node, 'This client state read cannot be emitted as JSON UI. Use a direct JSX read, equality comparison, or ternary.');
    }

    if (ts.isIdentifier(node) && effect(node)?.kind === 'setter') {
      fail(node, 'Forward a press callback that calls the client setter.');
    }

    node.forEachChild(visit);
  };

  visit(file);

  for (const [block, bindings] of writers) {
    const declarations = new Set([...bindings.values()].map(writer => writer.statement));

    for (const statement of block.statements) {
      if (!bindings.size) { break; }

      if (declarations.has(statement)) { continue; }

      const needed: string[] = [];

      const collectWriter = (child: ts.Node): void => {
        if (ts.isIdentifier(child)) {
          const key = ts.isShorthandPropertyAssignment(child.parent)
            ? checker.getShorthandAssignmentValueSymbol(child.parent)
            : symbol(child);
          const writer = key && bindings.get(key);

          if (writer && key) {
            bindings.delete(key);
            writer.statement.forEachChild(collectWriter);
            needed.push(writer.declaration);
          }
        } else { child.forEachChild(collectWriter); }
      };

      collectWriter(statement);

      if (needed.length) {
        const start = statement.getStart(file);

        edits.push({ start, end: start, text: needed.join('\n') + '\n' });
      }
    }
  }

  if (!edits.length) { return source; }

  let result = source;

  for (const { start, end, text } of edits.sort((a, b) => b.start - a.start || b.end - a.end)) { result = result.slice(0, start) + text + result.slice(end); }

  return result + '\n/* @bedrock-core/client-state */\nimport * as ' + helper + ' from \'@bedrock-core/ui-runtime/jsx-runtime\';\n';
}

/** Run before JSX erasure, including authored screens imported from linked packages. */
export const clientStateSource = (): { name: string; enforce: 'pre'; transform(code: string, id: string): string | null } => ({
  name: 'bedrock-core-client-state', enforce: 'pre' as const,
  transform(code: string, id: string): string | null {
    const next = transformClientState(code, id);

    return next === code ? null : next;
  },
});
