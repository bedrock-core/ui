import { Panel, Screen, Text } from '@bedrock-core/ui-runtime';
import { i18n } from '../texts/index';

export default function Menu() {
  return (
    <Screen>
      <Panel>
        <Text>{i18n.raw($ => $.menu.title)}</Text>
      </Panel>
    </Screen>
  );
}
