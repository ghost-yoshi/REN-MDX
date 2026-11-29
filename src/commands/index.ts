import type { CommandRegistry } from '../core/CommandRegistry.ts';
import { AiCommand } from './general/AiCommand.ts';
import { GetppCommand } from './general/GetppCommand.ts';
import { IdCommand } from './general/IdCommand.ts';
import { MenuCommand } from './general/MenuCommand.ts';
import { PingCommand } from './general/PingCommand.ts';
import { SswebCommand } from './general/SswebCommand.ts';
import { StickerCommand } from './general/StickerCommand.ts';
import { TextmakerCommand } from './general/TextmakerCommand.ts';
import { TiktokCommand } from './general/TiktokCommand.ts';
import { TourlCommand } from './general/TourlCommand.ts';
import { ViewOnceCommand } from './general/ViewOnceCommand.ts';
import { AddCommand } from './group/AddCommand.ts';
import { AntilinkCommand } from './group/AntilinkCommand.ts';
import { AutoReactCommand } from './group/AutoReactCommand.ts';
import { BadwordFilterCommand, SetBadwordCommand } from './group/BadwordCommand.ts';
import { BroadcastCommand } from './group/BroadcastCommand.ts';
import { createAutomodCommands } from './group/AutomodCommand.ts';
import { DemoteCommand } from './group/DemoteCommand.ts';
import { ExportMembersCommand } from './group/ExportMembersCommand.ts';
import { GroupInfoCommand } from './group/GroupInfoCommand.ts';
import {
  GroupDescCommand,
  GroupLinkCommand,
  GroupNameCommand,
  GroupRevokeCommand,
} from './group/GroupProfileCommands.ts';
import { GroupSettingsCommand } from './group/GroupSettingsCommand.ts';
import { InactiveCommand } from './group/InactiveCommand.ts';
import { KickCommand } from './group/KickCommand.ts';
import { PromoteCommand } from './group/PromoteCommand.ts';
import { HidetagCommand, TagAllCommand } from './group/TagAllCommand.ts';
import { UnwarnCommand } from './group/UnwarnCommand.ts';
import { WarnCommand } from './group/WarnCommand.ts';
import { WarnsCommand } from './group/WarnsCommand.ts';
import { WelcomeCommand } from './group/WelcomeCommand.ts';
import { ToggleAutomationCommand, AutoStatusReactCommand } from './owner/AutomationCommand.ts';
import { ModeCommand } from './owner/ModeCommand.ts';
import { PrefixCommand } from './owner/PrefixCommand.ts';
import { SetnameCommand } from './owner/SetnameCommand.ts';
import { DelSudoCommand, ListSudoCommand, SetSudoCommand } from './owner/SudoCommand.ts';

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
