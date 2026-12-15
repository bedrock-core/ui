import * as ts from './syntax.ts';
import { dependencyReader, writesIn } from './dependencies.ts';

type Handler = ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression;
type Effect = { kind: 'setter'; binding: ts.Symbol } | { kind: 'press' };
export interface PressAction {
  expression: string;
  forward?: boolean;
}

interface Scope {
  file: ts.SourceFile;
  symbol(node: ts.Node): ts.Symbol | undefined;
  unwrap(node: ts.Expression): ts.Expression;
  slots: ReadonlyMap<ts.Symbol, ts.Symbol>;
  coreName(node: ts.Expression): string | undefined;
  setters: ReadonlyMap<ts.Symbol, string>;
  fail(node: ts.Node, reason: string): never;
}

/** A handler's effect follows its lexical binding, independently of its label, props or layout. */
export function pressEffects({ file, symbol, unwrap, slots, coreName, setters, fail }: Scope): {
  expression(body: ts.ConciseBody): ts.Expression | undefined;
  effect(node: ts.Expression): Effect | undefined;
  lower(handler: Handler, helper: string): PressAction | undefined;
  delegate(handler: Handler): string | undefined;
  checkChoice(node: ts.ConditionalExpression): void;
} {
  const effects = new Map<ts.Symbol, Effect | undefined>();
  const writes = writesIn(file, symbol);
  const read = dependencyReader(file, symbol, coreName, unwrap, node =>
    ts.isStringLiteral(node) || ts.isNumericLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)
    || node.kind === ts.SyntaxKind.TrueKeyword || node.kind === ts.SyntaxKind.FalseKeyword, writes);

  const expression = (body: ts.ConciseBody): ts.Expression | undefined => {
    if (!ts.isBlock(body)) { return unwrap(body); }

    const [statement] = body.statements;

    return body.statements.length === 1 && (ts.isReturnStatement(statement) || ts.isExpressionStatement(statement)) && statement.expression
      ? unwrap(statement.expression)
      : undefined;
  };

  const invocation = (handler: Handler): ts.CallExpression | undefined => {
    const call = handler.body && expression(handler.body);

    return call && ts.isCallExpression(call) ? call : undefined;
  };

  const effect = (input: ts.Expression): Effect | undefined => {
    if (!setters.size) { return; }

    const node = unwrap(input);

    if (!ts.isIdentifier(node)) { return; }

    const binding = symbol(node);

    if (!binding) { return; }

    const setter = setters.get(binding);

    if (setter) {
      if (writes.has(binding)) { fail(node, 'A client setter cannot be reassigned.'); }

      return { kind: 'setter', binding };
    }

    if (effects.has(binding)) { return effects.get(binding); }

    effects.set(binding, undefined);
    const declaration = binding.valueDeclaration?.resolve();
    let result: Effect | undefined;

    if (declaration && ts.isVariableDeclaration(declaration) && declaration.initializer && ts.isIdentifier(declaration.name)) {
      const value = unwrap(declaration.initializer);

      result = ts.isArrowFunction(value) || ts.isFunctionExpression(value) ? handlerEffect(value) : effect(value);

      if (result && !(declaration.parent.flags & ts.NodeFlags.Const)) { fail(declaration, 'Keep a client action in a const binding.'); }
    } else if (declaration && ts.isFunctionDeclaration(declaration)) {
      result = handlerEffect(declaration);
    }

    if (result && writes.has(binding)) { fail(node, 'A client action cannot be reassigned.'); }

    effects.set(binding, result);

    return result;
  };

  function handlerEffect(handler: Handler): Effect | undefined {
    const call = invocation(handler);

    return call && effect(call.expression) ? { kind: 'press' } : undefined;
  }

  const plain = (handler: Handler): boolean => !handler.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.AsyncKeyword)
    && (ts.isArrowFunction(handler) || !handler.asteriskToken)
    && !handler.parameters.some(p => p.initializer || p.dotDotDotToken || !ts.isIdentifier(p.name));

  const checkHandler = (handler: Handler): void => {
    if (!plain(handler)) {
      fail(handler, 'A client press requires a synchronous handler with plain parameters.');
    }
  };

  const fixed = (operand: ts.Expression): string => {
    const origins = read(operand);

    if (!origins.length || origins.some(origin => origin !== 'build')) {
      fail(operand, 'A client press requires a build-time value. Script state, event inputs and unresolved values cannot be baked into a press.');
    }

    return operand.getText(file);
  };

  const checkChoice = (node: ts.ConditionalExpression): void => {
    const action = (expr: ts.Expression): Effect | undefined => {
      const branch = unwrap(expr);

      return ts.isArrowFunction(branch) || ts.isFunctionExpression(branch) ? handlerEffect(branch) : effect(branch);
    };

    if (setters.size && (action(node.whenTrue) || action(node.whenFalse))) { fixed(node.condition); }
  };

  const forwards = (handler: Handler, call: ts.CallExpression): boolean => {
    const [argument] = call.arguments;
    const parameter = handler.parameters[0];

    return plain(handler) && (!argument || (call.arguments.length === 1 && !!parameter
      && ts.isIdentifier(unwrap(argument)) && symbol(unwrap(argument)) === symbol(parameter.name)));
  };

  // A component may receive either kind of callback at the same JSX site.
  // Inspect only immutable bindings. Reading properties here could invoke a getter.
  const delegate = (handler: Handler): string | undefined => {
    const parent = handler.parent;

    if (!ts.isJsxExpression(parent) || !ts.isJsxAttribute(parent.parent) || parent.parent.name.getText(file) !== 'onPress') { return; }

    const called = new Set<string>();

    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
        const binding = symbol(node.expression);
        let declaration: ts.Node | undefined = binding?.valueDeclaration?.resolve();

        if (binding && declaration && !writes.has(binding) && declaration.end < handler.getStart(file)) {
          if (ts.isBindingElement(declaration)) { declaration = declaration.parent.parent; }

          if (ts.isParameterDeclaration(declaration) || (ts.isVariableDeclaration(declaration) && declaration.initializer
            && (declaration.parent.flags & ts.NodeFlags.Const) && ts.isCallExpression(declaration.initializer)
            && coreName(declaration.initializer.expression) === 'useContext')) {
            called.add(node.expression.text);
          }
        }
      }

      node.forEachChild(visit);
    };

    if (handler.body) { visit(handler.body); }

    if (!called.size) { return; }

    const call = invocation(handler);
    const direct = call && ts.isIdentifier(call.expression) && called.has(call.expression.text) && forwards(handler, call);

    return String(!!direct) + ', ' + [...called].join(', ');
  };

  const lower = (handler: Handler, helper: string): PressAction | undefined => {
    const call = invocation(handler);
    const target = call && effect(call.expression);

    if (!call || !target) { return; }

    checkHandler(handler);

    if (target.kind === 'press') {
      if (!forwards(handler, call)) {
        fail(call, 'Forward a client press directly or pass through its event unchanged.');
      }

      return { expression: unwrap(call.expression).getText(file), forward: true };
    }

    let value: ts.Expression | undefined = call.arguments[0] && unwrap(call.arguments[0]);

    if (!value || call.arguments.length !== 1) { return fail(call, 'A client setter requires one value.'); }

    let previous: ts.Symbol | undefined;

    if (ts.isArrowFunction(value) || ts.isFunctionExpression(value)) {
      checkHandler(value);
      previous = value.parameters[0] && symbol(value.parameters[0].name);

      if (ts.isBlock(value.body) && (value.body.statements.length !== 1 || !ts.isReturnStatement(value.body.statements[0]))) {
        return fail(value, 'A client updater must return one expression.');
      }

      value = expression(value.body);

      if (!value) { return fail(call, 'A client updater must return one expression.'); }
    }

    const isPrevious = (n: ts.Expression): boolean => previous ? previous === symbol(unwrap(n)) : slots.get(symbol(unwrap(n))!) === target.binding;
    const press = helper + '.__clientPress(' + call.expression.getText(file);

    if (ts.isPrefixUnaryExpression(value) && value.operator === ts.SyntaxKind.ExclamationToken && isPrevious(value.operand)) {
      return { expression: press + ', \'toggle\')' };
    }

    if (ts.isBinaryExpression(value) && (isPrevious(value.left) || isPrevious(value.right))) {
      return fail(value, 'Client state arithmetic is unsupported. Assign a build-time value directly or toggle a boolean.');
    }

    return { expression: press + ', \'set\', ' + fixed(value) + ')' };
  };

  return { expression, effect, lower, delegate, checkChoice };
}
