import { world } from '@minecraft/server';
import { render } from '@bedrock-core/ui-runtime';
import { i18n } from '../../resources/texts/index.ts';
import Menu from '../../resources/ui/menu.screen.tsx';

world.afterEvents.playerInteractWithEntity.subscribe(({ player, target }) => {
  if (target.hasTag('ui_fixture_menu')) {
    player.sendMessage(i18n.forPlayer(player).t($ => $.menu.greeting, { name: player.name }));
    void render(Menu, player);
  }
});
