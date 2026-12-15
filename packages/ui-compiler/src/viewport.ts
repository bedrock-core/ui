import { SCROLL_RESERVE } from '@bedrock-core/ui-runtime/compile';
import { CANONICAL_SCREEN, type FlexStyle } from '@bedrock-core/flexbox';
import type { Anchor, Measure } from './jsonui';
import type { IrNode, PanelNode } from './ir';
import { childrenOf } from './nodes';
import { nativeLimits, percent, relativeMeasure } from './nativeLayout';

type Axis = 'width' | 'height';
const axes = ['width', 'height'] as const;
const fraction = (size: unknown): number => percent(size) ? Number.parseFloat(size) / 100 : 0;
const rounded = (n: number): number => Number(n.toFixed(5));

/** Express a solved coordinate relative to the parent while retaining fixed gaps and padding. */
function measure(rate: number, solved: number, parent: number): Measure {
  return relativeMeasure(rate, solved - rate * parent);
}

function alignment(value: string | undefined, index: number, count: number): number {
  switch (value) {
    case 'center': return 0.5;
    case 'flex-end': return 1;
    case 'space-between': return count > 1 ? index / (count - 1) : 0;
    case 'space-around': return (index + 0.5) / count;
    case 'space-evenly': return (index + 1) / (count + 1);
    default: return 0;
  }
}

/** Lower screen geometry after the canonical flex solve, including wrapping. */
export function applyViewportLayout(root: PanelNode, styles: ReadonlyMap<string, FlexStyle>, screen: string): void {
  const styleOf = (node: IrNode): FlexStyle => styles.get(node.name) ?? {};
  const rootStyle = styleOf(root);
  const rootSize: [Measure, Measure] = [rootStyle.width ?? '100%', rootStyle.height ?? '100%'];
  const fluid = rootSize.map(percent);

  if (fluid.some(Boolean)) { root.native = { size: rootSize, ...nativeLimits(rootStyle) }; }

  function visit(parent: IrNode, x: number, y: number, scrolling: boolean, adaptive: boolean[], path: string, shown: boolean, rightEdge: number): void {
    const { width, height } = parent.rect;
    const visible = shown && (parent.visible !== false || parent.carriedVisible !== undefined);
    const style = styleOf(parent);
    const horizontal = Math.max(-x, x + width - rightEdge);
    const vertical = scrolling ? 0 : Math.max(-y, y + height - CANONICAL_SCREEN.height);
    const overflow = Math.max(horizontal, vertical);

    if (visible && width > 0 && height > 0 && overflow > 0.01) {
      throw new Error(`${screen}: ${parent.id ?? parent.name} at (${x}, ${y}), size ${width} × ${height}, exceeds the ${CANONICAL_SCREEN.width} × ${CANONICAL_SCREEN.height} canonical viewport by ${rounded(overflow)} UI units after layout in ${path}.`);
    }

    const children = childrenOf(parent);
    const row = style.flexDirection?.startsWith('row') === true;
    const main: Axis = row ? 'width' : 'height';
    const items = children.filter(child => styleOf(child).position !== 'absolute' && styleOf(child).display !== 'none');

    const grow = (child: IrNode): number => {
      const item = styleOf(child);
      const automatic = child.kind === 'scroll' && item.width === undefined && item.height === undefined
        && item.flexBasis === undefined && item.flexShrink === undefined
        ? 1
        : 0;

      return Math.max(0, item.flexGrow ?? item.flex ?? automatic);
    };

    const growth = items.reduce((sum, child) => sum + grow(child), 0);

    const basisRate = (child: IrNode): number => {
      const item = styleOf(child);

      if (item.flexBasis === 'auto' || (item.flexBasis === undefined && grow(child) === 0)) { return fraction(item[main]); }

      return fraction(item.flexBasis);
    };

    const gap = fraction(row ? style.rowGap ?? style.gap : style.columnGap ?? style.gap);
    const free = 1 - gap * Math.max(0, items.length - 1) - items.reduce((sum, child) => sum + basisRate(child), 0);
    const shrinkWeight = (child: IrNode): number => basisRate(child) * Math.max(0, styleOf(child).flexShrink ?? 1);
    const totalShrink = free < 0 ? items.reduce((sum, child) => sum + shrinkWeight(child), 0) : 0;
    const wrap = style.wrap !== undefined && style.wrap !== 'nowrap';
    let before = 0;
    let index = 0;

    const composedWidths = parent.kind === 'panel' ? parent.transWidths?.flatMap(group => Array<number>(group.count).fill(group.width)) : undefined;

    for (const [childIndex, child] of children.entries()) {
      const box = child.rect;
      const s = styleOf(child);
      const absolute = s.position === 'absolute';
      const next = [false, false];
      const size: [Measure, Measure] = [box.width, box.height];
      const offset: [Measure, Measure] = [box.x, box.y];

      for (const [i, axis] of axes.entries()) {
        if (!adaptive[i] || ((parent.kind === 'scroll' || parent.kind === 'list') && axis === 'height')) { continue; }

        const span = parent.kind === 'scroll' && !parent.overlayScrollbar
          && (parent.extent > height || (child.kind === 'list' && child.factory)) && child !== parent.wide?.list
          ? Math.max(0, width - SCROLL_RESERVE)
          : parent.rect[axis];
        const isMain = main === axis;
        const first = i === 0 ? s.left : s.top;
        const last = i === 0 ? s.right : s.bottom;
        const align = s.alignSelf === undefined || s.alignSelf === 'auto' ? style.alignItems ?? 'stretch' : s.alignSelf;
        let rate = fraction(s[axis]);
        let position = 0;

        if (absolute) {
          if (s[axis] === undefined && first !== undefined && last !== undefined) { rate = 1; }

          if (first === undefined && last !== undefined) { position = 1 - rate; }
        } else if (isMain && !wrap) {
          rate = basisRate(child);

          if (free > 0 && growth > 0) { rate += free * grow(child) / growth; }

          if (totalShrink > 0) { rate = Math.max(0, rate + free * shrinkWeight(child) / totalShrink); }

          position = before + (growth > 0 || totalShrink > 0 ? 0 : free * alignment(style.justifyContent, index, items.length));

          if (style.flexDirection?.endsWith('-reverse')) { position = 1 - position - rate; }

          if (s.display !== 'none') { before += rate + gap; }
        } else if (!isMain && !wrap) {
          if (s[axis] === undefined && align === 'stretch' && child.kind !== 'text' && child.kind !== 'grid' && child.kind !== 'slot' && s.aspectRatio === undefined
            && (child.kind !== 'image' || box[axis] === parent.rect[axis])) { rate = 1; }

          position = (1 - rate) * alignment(align, 0, 1);
        }

        size[i] = measure(rate, box[axis], span);
        offset[i] = measure(position, i === 0 ? box.x : box.y, span);
        next[i] = rate !== 0;
      }

      if (next.some(Boolean) || offset.some(value => typeof value === 'string') || (absolute && adaptive.some(Boolean))) {
        const right = absolute && s.left === undefined && s.right !== undefined;
        const bottom = absolute && s.top === undefined && s.bottom !== undefined;

        if (right) { offset[0] = box.x + box.width - width; }

        if (bottom) { offset[1] = box.y + box.height - height; }

        const anchor: Anchor = `${bottom ? 'bottom' : 'top'}_${right ? 'right' : 'left'}`;

        child.native = { size, offset, anchor, ...nativeLimits(s) };
      }

      if (!absolute && s.display !== 'none') { index++; }

      // Wider translated lines are clipped until the actual column fits them.
      const composedWidth = composedWidths?.[childIndex];
      const availableRight = composedWidth === undefined ? rightEdge : Math.max(rightEdge, x + composedWidth);

      if (child.clientLayout?.width) { next[0] = true; }

      if (child.clientLayout?.height) { next[1] = true; }

      visit(child, x + box.x, y + box.y, scrolling || parent.kind === 'scroll', next, `${path}/${parent.id ?? parent.name}`, visible, availableRight);
    }
  }

  visit(root, (CANONICAL_SCREEN.width - root.rect.width) / 2, (CANONICAL_SCREEN.height - root.rect.height) / 2, false, fluid, screen, true, CANONICAL_SCREEN.width);
}
