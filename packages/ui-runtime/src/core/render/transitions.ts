import { system, type Player } from '@minecraft/server';
import { transitionTitle, type TransitionSelection } from '../../components/transition';
import type { FunctionComponent } from '../../jsx';
import { compiledRecordOf, presentationOf, presentationSource, type StaticScreenRecord } from './screens';

export function staticPresentationTitle(screen: Pick<StaticScreenRecord, 'title' | 'transitions'>, selection?: TransitionSelection): string {
  return selection && screen.transitions ? transitionTitle(screen.title, selection, screen.transitions) : screen.title;
}

export function transitionScreen(component: FunctionComponent, selection: TransitionSelection): FunctionComponent {
  const screen = presentationSource(component);
  const record = compiledRecordOf(screen);

  if (!record) { throw new Error('A transition needs a registered screen.'); }

  const routes = record.snapshot?.transitions;

  if (record.snapshot && !routes) { throw new Error('The screen has no compiled transitions.'); }

  const title = transitionTitle(record.title, selection, routes);

  return title === record.title ? screen : presentationOf(screen, title, selection.size ?? routes?.initial ?? 'full');
}

/** Leave the native pop time to finish before asking Bedrock to show the next form. */
export async function waitForTransition(player: Player, ticks = 8): Promise<boolean> {
  await system.waitTicks(ticks);

  return player.isValid;
}
