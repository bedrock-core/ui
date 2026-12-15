import { Panel, Screen, Text } from '@bedrock-core/ui-runtime';
import { i18n } from './texts/index.ts';

export default function FieldMenu() {
  return (
    <Screen static>
      <Panel alignItems="flex-start">
        <Text>Journal</Text>
        <Text>{i18n.raw($ => $.menu.title)}</Text>
        <Text>{i18n.raw($ => $.menu.page, { number: 1 })}</Text>
      </Panel>
    </Screen>
  );
}
