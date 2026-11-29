import { userNumber } from './jid.ts';

export interface PresenceVariables {
  userJid: string;
  userName: string;
  groupName: string;
  memberCount: number;
}

export interface RenderedPresence {
  text: string;
  mentions: string[];
}

/** Rend un modèle de bienvenue/adieu avec les variables {utilisateur}, {nom}, {groupe}, {membres}. */
export function renderPresence(template: string, variables: PresenceVariables): RenderedPresence {
  const text = template
    .replace(/\{utilisateur\}/gi, `@${userNumber(variables.userJid)}`)
    .replace(/\{nom\}/gi, variables.userName)
    .replace(/\{groupe\}/gi, variables.groupName)
    .replace(/\{membres\}/gi, String(variables.memberCount));
  return { text, mentions: [variables.userJid] };
}
