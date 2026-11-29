/** Tronque un texte proprement. */
export const truncate = (value: string, max: number): string =>
  value.length <= max ? value : `${value.slice(0, Math.max(0, max - 1)).trimEnd()}…`;

/** Formate une durée en millisecondes vers un libellé court. */
export const formatDuration = (ms: number): string => {
  const seconds = Math.floor(Math.max(0, ms) / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  if (days > 0) return `${days} j ${hours % 24} h`;
  if (hours > 0) return `${hours} h ${minutes % 60} min`;
  if (minutes > 0) return `${minutes} min ${seconds % 60} s`;
  return `${seconds} s`;
};

/** Formate un horodatage Unix (secondes ou millisecondes) en date lisible. */
export const formatDate = (timestamp?: number | null): string => {
  if (!timestamp) return 'inconnue';
  const ms = timestamp > 10_000_000_000 ? timestamp : timestamp * 1000;
  return new Date(ms).toLocaleString('fr-FR', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
};

/** Remplace les variables {nom} d'un modèle de texte. */
export const renderTemplate = (template: string, variables: Record<string, string>): string =>
  template.replace(/\{(\w+)\}/g, (match, key: string) => variables[key] ?? match);

/** Découpe une saisie en arguments en respectant les guillemets simples/doubles. */
export const splitArguments = (input: string): string[] => {
  const args: string[] = [];
  const pattern = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(input)) !== null) {
    args.push(match[1] ?? match[2] ?? match[3] ?? '');
  }
  return args;
};

/** Neutralise les caractères qui casseraient une cellule CSV. */
export const csvCell = (value: string | number | undefined | null): string => {
  const text = String(value ?? '').replace(/"/g, '""');
  return `"${text}"`;
};

/** Transforme un texte en identifiant de fichier simple. */
export const slugify = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'groupe';
