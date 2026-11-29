import type { GroupParticipant, ParticipantAction, WASocket } from '@whiskeysockets/baileys';
import type { GroupRepository } from '../database/GroupRepository.ts';
import type { GroupService } from '../services/GroupService.ts';
import type { PermissionService } from '../services/PermissionService.ts';
import {
  displayJid,
  isSameUser,
  normalizeJid,
  participantName,
  participantPhoneJid,
} from '../utils/jid.ts';
import type { Logger } from '../utils/logger.ts';
import { renderPresence } from '../utils/presence.ts';

interface GroupParticipantUpdate {
  id: string;
  participants: GroupParticipant[];
  action: ParticipantAction;
  author?: string;
}

interface GroupListenerDependencies {
  groups: GroupService;
  groupRepo: GroupRepository;
  permissions: PermissionService;
  logger: Logger;
  getSocket: () => WASocket;
}

/** Bienvenue/départ, et neutralisation des promotions non autorisées. */
export class GroupListener {
  constructor(private readonly dependencies: GroupListenerDependencies) {}

  register(socket: WASocket): void {
    socket.ev.on('group-participants.update', (event) => {
      void this.handleUpdate(event as GroupParticipantUpdate);
    });
  }

  private async handleUpdate(event: GroupParticipantUpdate): Promise<void> {
    this.dependencies.groups.invalidate(event.id);
    if (event.action === 'add' || event.action === 'remove') {
      await this.handlePresence(event);
      return;
    }
    if (event.action === 'promote' || event.action === 'demote') {
      await this.handleRoleChange(event);
    }
  }

  private async handlePresence(event: GroupParticipantUpdate): Promise<void> {
    try {
      const settings = await this.dependencies.groupRepo.settings(event.id);
      const enabled = event.action === 'add' ? settings.welcome.enabled : settings.goodbye.enabled;
      if (!enabled) return;

      const metadata = await this.dependencies.groups.metadata(event.id, true);
      const template =
        event.action === 'add' ? settings.welcome.message : settings.goodbye.message;
      const socket = this.dependencies.getSocket();

      for (const participant of event.participants) {
        const member = metadata.participants.find(
          (candidate) => normalizeJid(candidate.id) === normalizeJid(participant.id),
        );
        const mentionJid = participantPhoneJid(member ?? participant) ?? participant.id;
        const rendered = renderPresence(template, {
          userJid: mentionJid,
          userName: member ? participantName(member) : displayJid(participant.id),
          groupName: metadata.subject || 'the group',
          memberCount: metadata.participants.length,
        });

        await socket.sendMessage(event.id, {
          text: rendered.text,
          mentions: rendered.mentions,
        });
      }
    } catch (error) {
      this.dependencies.logger.error(
        { error, groupJid: event.id, action: event.action },
        'Presence message not sent',
      );
    }
  }

  /** Annule les promotions/démotions faites sans passer par le bot. */
  private async handleRoleChange(event: GroupParticipantUpdate): Promise<void> {
    const settings = await this.dependencies.groupRepo.settings(event.id);
    const shouldRevert =
      event.action === 'promote' ? settings.antipromote : settings.antidemote;
    if (!shouldRevert) return;

    const socket = this.dependencies.getSocket();
    const botJid = socket.user?.id ?? '';
    const botLid = (socket.user as { lid?: string } | undefined)?.lid ?? '';
    if (event.author && (isSameUser(event.author, botJid) || isSameUser(event.author, botLid))) {
      return;
    }
    if (!(await this.dependencies.groups.isBotAdmin(event.id))) return;

    const targets = event.participants
      .filter((participant) => !isSameUser(participant.id, botJid))
      .filter((participant) => !this.dependencies.permissions.isOwner(participant.id));
    if (targets.length === 0) return;

    try {
      await socket.groupParticipantsUpdate(
        event.id,
        targets.map((participant) => participant.id),
        event.action === 'promote' ? 'demote' : 'promote',
      );
      this.dependencies.groups.invalidate(event.id);
      await socket.sendMessage(event.id, {
        text:
          event.action === 'promote'
            ? '🛡️ Antipromote: admin rights were reverted.'
            : '🛡️ Antidemote: admin rights were restored.',
      });
    } catch (error) {
      this.dependencies.logger.warn(
        { error, groupJid: event.id },
        'Role change could not be reverted',
      );
    }
  }
}
