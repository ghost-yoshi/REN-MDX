import type { CommandRegistry } from '../core/CommandRegistry';
import { AiCommand } from './general/AiCommand';
import { GetppCommand } from './general/GetppCommand';
import { IdCommand } from './general/IdCommand';
import { MenuCommand } from './general/MenuCommand';
import { PingCommand } from './general/PingCommand';
import { SswebCommand } from './general/SswebCommand';
import { StickerCommand } from './general/StickerCommand';
import { TextmakerCommand } from './general/TextmakerCommand';
import { TiktokCommand } from './general/TiktokCommand';
import { TourlCommand } from './general/TourlCommand';
import { ViewOnceCommand } from './general/ViewOnceCommand';
import { AddCommand } from './group/AddCommand';
import { AntilinkCommand } from './group/AntilinkCommand';
import { AutoReactCommand } from './group/AutoReactCommand';
import { BadwordFilterCommand, SetBadwordCommand } from './group/BadwordCommand';
import { BroadcastCommand } from './group/BroadcastCommand';
import { createAutomodCommands } from './group/AutomodCommand';
import { DemoteCommand } from './group/DemoteCommand';
import { ExportMembersCommand } from './group/ExportMembersCommand';
import { GroupInfoCommand } from './group/GroupInfoCommand';
import {
  GroupDescCommand,
  GroupLinkCommand,
  GroupNameCommand,
  GroupRevokeCommand,
} from './group/GroupProfileCommands';
import { GroupSettingsCommand } from './group/GroupSettingsCommand';
import { InactiveCommand } from './group/InactiveCommand';
import { KickCommand } from './group/KickCommand';
import { PromoteCommand } from './group/PromoteCommand';
import { HidetagCommand, TagAllCommand } from './group/TagAllCommand';
import { UnwarnCommand } from './group/UnwarnCommand';
import { WarnCommand } from './group/WarnCommand';
import { WarnsCommand } from './group/WarnsCommand';
import { WelcomeCommand } from './group/WelcomeCommand';
import { ToggleAutomationCommand, AutoStatusReactCommand } from './owner/AutomationCommand';
import { ModeCommand } from './owner/ModeCommand';
import { PrefixCommand } from './owner/PrefixCommand';
import { SetnameCommand } from './owner/SetnameCommand';
import { DelSudoCommand, ListSudoCommand, SetSudoCommand } from './owner/SudoCommand';

/** Point d'enregistrement unique des commandes. */
export function registerCommands(registry: CommandRegistry): void {
  const commands = [
    // General
    new MenuCommand(),
    new IdCommand(),
    new PingCommand(),
    new GetppCommand(),
    new StickerCommand(),
    new ViewOnceCommand(),
    new AiCommand(),

    // Tools
    new TextmakerCommand(),
    new TiktokCommand(),
    new SswebCommand(),
    new TourlCommand(),

    // Group management
    new GroupInfoCommand(),
    new GroupSettingsCommand(),
    new GroupNameCommand(),
    new GroupDescCommand(),
    new GroupLinkCommand(),
    new GroupRevokeCommand(),
    new KickCommand(),
    new PromoteCommand(),
    new DemoteCommand(),
    new AddCommand(),
    new TagAllCommand(),
    new HidetagCommand(),
    new WelcomeCommand(),
    new AntilinkCommand(),
    new AutoReactCommand(),
    new BadwordFilterCommand(),
    new SetBadwordCommand(),
    new WarnCommand(),
    new WarnsCommand(),
    new UnwarnCommand(),
    new InactiveCommand(),
    new ExportMembersCommand(),
    new BroadcastCommand(),
    ...createAutomodCommands(),

    // Owner
    new ModeCommand(),
    new PrefixCommand(),
    new SetnameCommand(),
    new SetSudoCommand(),
    new DelSudoCommand(),
    new ListSudoCommand(),
    new ToggleAutomationCommand('autotyping', ['typing'], 'autotyping', 'autotyping'),
    new ToggleAutomationCommand('autorecord', ['recording'], 'autorecord', 'autorecord'),
    new ToggleAutomationCommand('autostatusview', ['autoview'], 'autostatusview', 'status viewing'),
    new AutoStatusReactCommand(),
  ];

  for (const command of commands) registry.register(command);
}
