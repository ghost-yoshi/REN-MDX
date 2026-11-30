# Sentinelle — bot WhatsApp (Baileys / TypeScript)

Bot WhatsApp modulaire en TypeScript (POO), construit sur
[`@whiskeysockets/baileys`](https://github.com/WhiskeySockets/Baileys).
Commandes à préfixe, administration de groupe, modération automatique,
diffusion ciblée aux membres d'un groupe, outils média et assistant IA.

Les commandes portent des noms **anglais** (parité avec REN-MDX) et conservent
des alias français pour ne rien casser.

---

## 1. Démarrage rapide

```bash
npm install          # dépendances (+ sharp optionnel pour stickers/effets)
cp .env.example .env # puis renseigner OWNERS
npm run build
npm start            # code d'appairage (PAIRING_NUMBER / OWNERS) ou QR code
```

- Node **20+** (testé sur Node 22/24).
- `sharp` est **optionnel** : sans lui, `.sticker` et `.textmaker` répondent par
  un message explicite ; le reste fonctionne normalement.
- `ffmpeg` n'est **pas** requis : aucun appel binaire externe.
- Le dossier `sessions/` contient la session WhatsApp, `data/` les réglages.
  Sauvegardez `sessions/` : le perdre impose un nouveau scan du QR.

Commandes utiles : `npm run dev` (tsx watch), `npm run typecheck`,
`npm run build`, `npm start`.

---

## 2. Configuration (`.env`)

| Variable | Défaut | Rôle |
| --- | --- | --- |
| `BOT_NAME` | `Sentinelle` | Nom affiché dans le menu |
| `PREFIX` | `.` | Préfixe initial (modifiable à chaud) |
| `OWNERS` | — | Numéros propriétaires, séparés par des virgules |
| `PAIRING_MODE` | `auto` | `auto` = code si un numéro est connu, sinon QR ; `code` ; `qr` |
| `PAIRING_NUMBER` | premier `OWNERS` | Numéro qui reçoit le code (`OWNER_NUMBER` accepté aussi) |
| `SESSION_DIR` / `DATA_DIR` | `sessions` / `data` | Persistance locale |
| `LOG_LEVEL` | `info` | Verbosité pino |
| `PORT` | — | Active le serveur HTTP de santé (`/health`) |
| `COMMAND_COOLDOWN_MS` | `2500` | Anti-spam par commande |
| `WARN_LIMIT` / `WARN_AUTO_KICK` | `3` / `true` | Seuil d'avertissements |
| `ANTILINK_DEFAULT` | `false` | Antilink actif par défaut |
| `ANTISPAM_WINDOW_MS` / `ANTISPAM_MAX_MESSAGES` | `10000` / `8` | Seuil antispam |
| `LLM_BASE_URL` / `LLM_MODEL` | Z.ai + `glm-4-flash` | API compatible OpenAI |
| `LLM_API_KEY` | — | Sans clé, `.ai` reste désactivé |
| `LLM_MAX_TOKENS` / `LLM_DAILY_TOKEN_BUDGET` | `300` / `60000` | Coût maximum |
| `EXTERNAL_APIS_ENABLED` | `true` | Coupe `.tiktok`, `.ssweb`, `.tourl` |
| `TIKTOK_API_URL` / `SSWEB_API_URL` / `UPLOAD_API_URL` | tikwm / thum.io / catbox | Services externes remplaçables |

La diffusion dispose de son propre bloc `BROADCAST_*` (délais, plafond, mode
test). Voir `.env.example` pour la liste complète.

### Connexion WhatsApp : QR ou code d'appairage

Même enchaînement que REN-MDX :

1. `useMultiFileAuthState` lit `SESSION_DIR`. Si `creds.registered` est déjà
   vrai, la session est réutilisée et rien d'autre n'est demandé.
2. En mode `code`, une **seule** demande part 4 s après la création du socket
   (`setTimeout`, comme `nexus/client.js` de REN). Baileys renseigne alors
   `creds.me` : redemander un code sur le même socket invaliderait le premier.
3. WhatsApp envoie une **notification** sur ce numéro. Le code à 8 caractères
   s'affiche dans les logs, brut et groupé (`XXXX-XXXX`).
4. Sur le téléphone : WhatsApp > Appareils connectés > Lier un appareil >
   **Lier avec un numéro de téléphone**, puis saisir le code.
5. `connection: open` enregistre `creds` : plus besoin de code au redémarrage.

Si aucune notification n'arrive : vérifiez `PAIRING_NUMBER` (indicatif pays,
sans `+` ni espaces), la connexion Internet du téléphone, puis ouvrez
« Appareils connectés » manuellement. Si la connexion est coupée avant la
saisie (`401` / `428`), la session ne contient qu'un demi-appairage que
WhatsApp refuse : elle est supprimée et un code neuf est demandé (deux fois au
maximum), puis le QR prend le relais ; `PAIRING_MODE=qr` force le QR dès le
départ.

---

## 3. Commandes

### Général
| Commande | Alias | Rôle |
| --- | --- | --- |
| `menu` | `help`, `list` | Liste les commandes, ou le détail d'une commande |
| `id` | `whoami` | Identifiants utilisateur / discussion |
| `ping` | `speed` | Latence, uptime, mémoire |
| `getpp` | `pp`, `avatar` | Photo de profil d'un membre |
| `sticker` | `s`, `stick` | Transforme une image en sticker 512×512 |
| `viewonce` | `vv`, `reveal` | Ouvre une vue unique en message privé |
| `ai` | `gpt`, `bot`, `ask` | Assistant IA (mémoire courte par discussion) |

### Outils
| Commande | Alias | Rôle |
| --- | --- | --- |
| `textmaker` | `effect`, `text` | Effets de texte rendus en local (16 styles) |
| `tiktok` | `tt` | Vidéo TikTok sans filigrane |
| `ssweb` | `screenshot`, `screen` | Capture d'écran d'un site |
| `tourl` | `upload` | Héberge un média et renvoie un lien |

### Groupe
| Commande | Alias | Rôle |
| --- | --- | --- |
| `groupinfo` | `infos`, `ginfo` | Informations et réglages du groupe |
| `group` | `groupe` | `open` / `close` / `lock` / `unlock` |
| `gname` | `setgname` | Renomme le groupe |
| `gdesc` | `setdesc` | Change la description |
| `glink` | `invitelink` | Lien d'invitation |
| `revoke` | `resetlink` | Réinitialise le lien d'invitation |
| `kick` | `remove`, `ban` | Retire un membre |
| `promote` | `admin` | Nomme administrateur |
| `demote` | `unadmin` | Retire les droits admin |
| `add` | `invite` | Ajoute des numéros (5 max) |
| `tagall` | `everyone` | Mentionne tous les membres |
| `hidetag` | `ht` | Mentionne tous les membres sans les afficher |
| `welcome` | `bienvenue` | Messages de bienvenue / départ |
| `antilink` | — | Supprime les liens des non-admins |
| `antispam` | `antiflood` | Supprime les rafales de messages |
| `antimedia` | — | Supprime images/vidéos/audio/documents |
| `antitag` | `antimention` | Supprime les mentions massives |
| `antipromote` / `antidemote` | — | Annule les changements de rôle non autorisés |
| `autoreact` | — | Réaction automatique sur chaque message |
| `antibadword` | `badwordfilter` | Filtre de mots interdits |
| `setbadword` | `badword` | `add` / `del` / `list` |
| `warn` | `avertir` | Avertit un membre |
| `warns` | `avertissements` | Liste ses avertissements |
| `unwarn` | `pardonne` | Efface les avertissements |
| `inactive` | `inactifs` | Membres sans message depuis N jours |
| `export` | `members` | Liste des membres en CSV |
| `broadcast` | `diffusion`, `bcast` | Diffusion en privé aux membres d'un groupe |

### Propriétaire
| Commande | Rôle |
| --- | --- |
| `mode public\|private` | En privé, seuls owner/sudos déclenchent des commandes |
| `setprefix <symbole>` | Change le préfixe à chaud |
| `setname <nom>` | Nom du bot (+ profil WhatsApp) |
| `setsudo` / `delsudo` / `listsudo` | Délègue les commandes propriétaire |
| `autotyping` / `autorecord` | Présence « en train d'écrire » / « enregistre » |
| `autostatusview` / `autostatusreact <emoji>` | Statuts : lecture et réaction |

**Non repris de REN-MDX** : `xvideo`/NSFW (contenu et API inadaptés à un bot
WhatsApp), `play` (YouTube bloque les téléchargements non authentifiés),
`antitransfert` (aucun événement Baileys distinct : couvert par
`antipromote`/`antidemote`), `setmenu`/`setlang`/`setnewsletter` (inutiles ici).

---

## 4. Diffusion (`broadcast`)

Envoie un message privé à chaque membre d'un groupe ciblé, sans être admin :

```
.broadcast Bonjour, je vous contacte au sujet du groupe…
.broadcast https://chat.whatsapp.com/XXXX --with-admins Bonjour à tous
.broadcast --test Message de test
.broadcast confirm A1B2C3     # 6 caractères, valable 10 minutes
.broadcast cancel A1B2C3
.broadcast stop
.broadcast status
```

Garde-fous : code de confirmation, expiration, anti-doublon, délais aléatoires
(4–9 s), pauses longues, plafond de destinataires, personnalisation `{nom}`,
rapports en privé, reprise. Les administrateurs et vous-même êtes exclus par
défaut. Un message identique à des centaines de personnes reste le meilleur
moyen de faire limiter un compte : personnalisez et restez sobre.

---

## 5. Hébergement

### Panneau Node (Katabump, Bot-Hosting, Pterodactyl…)
1. Node 20+ (ou image `node:22`), puis `npm install && npm run build`.
2. Commande de démarrage : `npm start` (ou `node dist/index.js`).
3. Variables d'environnement : au minimum `OWNERS`, `PREFIX`, `DATA_DIR`,
   `SESSION_DIR` pointant vers un dossier **persistant** du panneau.
4. `PORT` est facultatif : le serveur de santé répond `200` une fois WhatsApp
   connecté, `503` avant. Pratique pour une sonde de disponibilité.
5. `sharp` s'installe normalement (binaire précompilé linux-x64).

### Docker
```bash
docker build -t sentinelle-wa-bot .
docker run -d --name wa-bot -p 3000:3000 \
  -v wa-bot-data:/data -e OWNERS=22600000000 sentinelle-wa-bot
```
L'image installe `fontconfig` + `fonts-dejavu-core` (nécessaires aux effets de
texte) et écrit session/données dans le volume `/data`.

### Cloudflare
**Un Worker seul ne peut pas exécuter Baileys** (connexion TCP longue,
système de fichiers, processus permanent). La configuration fournie utilise
donc **Cloudflare Containers** : le Worker `cloudflare/worker.ts` démarre
l'image Docker du bot et relaie `/health`.

```bash
npx wrangler login                                  # une fois, sur votre poste
# secrets : LLM_API_KEY, et les variables du bot dans cloudflare/wrangler.jsonc
npx wrangler secret put LLM_API_KEY --config cloudflare/wrangler.jsonc
npm run cf:deploy                                   # nécessite Docker en local
```

Points à connaître avant de choisir cette option :
- les Containers sont facturés et **le disque n'est pas persistant** : un arrêt
  du conteneur (veille `sleepAfter`) perd `sessions/` et `data/`, donc il faut
  rescanner le QR. Pour un bot 24/7, un petit VPS/panneau Node reste plus sûr ;
- la première connexion exige de lire le QR (ou le code d'appairage) dans les
  logs : `wrangler tail`. Renseignez `PAIRING_NUMBER` dans les variables du
  Worker pour recevoir un code au lieu du QR ;
- le Worker ne peut pas construire l'image sans Docker sur la machine qui
  déploie.

Le Worker et sa configuration sont vérifiés par `tsc` et bundlés par Wrangler ;
l'image n'a pas été construite dans cet environnement (pas de démon Docker).

---

## 6. Architecture

```
src/
  core/        Bot (connexion, reconnexion, QR), Command, CommandRegistry, types
  commands/    general/ group/ owner/ shared/ + index.ts (enregistrement unique)
  listeners/   MessageListener (modération + routage), GroupListener (rôles)
  services/    Broadcast, Group, Permission, Warning, Message, Media, AI,
               Cooldown, SpamGuard, HealthServer
  database/    JsonStore atomique + repositories (groupes, bot, activité, diffusions)
  utils/       jid, text, logger, presence, delay
```

- `Command` : nom, alias, catégorie, portée (`any`/`group`/`private`), flags
  (`ownerOnly`, `groupAdminOnly`, `botAdminRequired`), cooldown, `execute`.
- `CommandRegistry` : résolution du préfixe courant, permissions, cooldown,
  construction du `CommandContext`.
- Un seul point d'enregistrement : `src/commands/index.ts`.

---

## 7. Limites connues

- Le carnet de contacts du téléphone n'est pas exposé par Baileys : les
  « contacts connus » se limitent à `OWNERS`, aux sudos et aux membres de groupes.
- Les identifiants LID sans numéro de téléphone ne sont pas joignables en privé
  (ils sont ignorés par la diffusion).
- `antipromote`/`antidemote` nécessitent que le bot soit administrateur.
- `.tiktok`, `.ssweb`, `.tourl` dépendent de services publics : ils peuvent
  tomber ou être bloqués selon l'hébergeur. Chaque URL est remplaçable par env.
- Aucun test réel WhatsApp n'a été effectué dans cet environnement : envois,
  événements de groupe et administration restent à valider sur un compte.
