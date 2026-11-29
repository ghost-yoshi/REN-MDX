import { Command } from '../../core/Command.ts';
import type { CommandContext } from '../../core/types.ts';
import { UserError } from '../../core/UserError.ts';
import { truncate } from '../../utils/text.ts';

const WIDTH = 1_024;
const HEIGHT = 512;
const MAX_TEXT = 80;

const escapeXml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

interface EffectStyle {
  /** Dégradé de remplissage, du haut vers le bas. */
  colors: string[];
  stroke?: { color: string; width: number };
  glow?: { color: string; blur: number };
  shadow?: { color: string; dx: number; dy: number; blur: number };
  font?: string;
  weight?: number;
  letterSpacing?: number;
  background?: string;
  /** Copies décalées derrière le texte (effet 3D / glitch). */
  layers?: Array<{ color: string; dx: number; dy: number }>;
}

const EFFECTS: Record<string, EffectStyle> = {
  neon: {
    colors: ['#7df9ff', '#2b5cff'],
    glow: { color: '#00e5ff', blur: 18 },
    background: '#050a18',
    weight: 700,
  },
  fire: {
    colors: ['#ffe259', '#ff8a00', '#c1121f'],
    glow: { color: '#ff6a00', blur: 16 },
    background: '#140600',
    weight: 800,
  },
  ice: {
    colors: ['#e8fbff', '#7ec8ff', '#1f5fbf'],
    glow: { color: '#9ad8ff', blur: 14 },
    background: '#02121f',
    weight: 700,
  },
  gold: {
    colors: ['#fff3b0', '#f5c542', '#8c5a00'],
    stroke: { color: '#fff8dc', width: 2 },
    shadow: { color: '#00000088', dx: 4, dy: 6, blur: 8 },
    background: '#14100a',
    weight: 800,
  },
  silver: {
    colors: ['#ffffff', '#cfd8dc', '#6b7a86'],
    shadow: { color: '#000000aa', dx: 3, dy: 5, blur: 6 },
    background: '#0c0f12',
    weight: 700,
  },
  rainbow: {
    colors: ['#ff3b3b', '#ffb400', '#3ddc84', '#2f8bff', '#b44bff'],
    stroke: { color: '#ffffff', width: 1 },
    background: '#07070c',
    weight: 800,
  },
  glitch: {
    colors: ['#ffffff', '#dfe9ff'],
    layers: [
      { color: '#ff004c', dx: -6, dy: -3 },
      { color: '#00fff0', dx: 6, dy: 3 },
    ],
    background: '#05040a',
    weight: 800,
  },
  threeD: {
    colors: ['#ffd166', '#ef476f'],
    layers: [
      { color: '#3a0ca3', dx: 10, dy: 10 },
      { color: '#240046', dx: 5, dy: 5 },
    ],
    background: '#0b0320',
    weight: 800,
  },
  comic: {
    colors: ['#ffe066', '#ff9f1c'],
    stroke: { color: '#111111', width: 6 },
    shadow: { color: '#00000099', dx: 6, dy: 6, blur: 0 },
    background: '#fff4e6',
    font: 'Impact, "DejaVu Sans", sans-serif',
    weight: 800,
  },
  matrix: {
    colors: ['#c8ffd4', '#00ff6a', '#0b7a35'],
    glow: { color: '#00ff6a', blur: 12 },
    background: '#000000',
    font: 'monospace',
    letterSpacing: 2,
  },
  shadow: {
    colors: ['#ffffff', '#c9d4e5'],
    shadow: { color: '#000000cc', dx: 8, dy: 10, blur: 18 },
    background: '#0a0f1a',
    weight: 700,
  },
  outline: {
    colors: ['#0b0b0b', '#0b0b0b'],
    stroke: { color: '#fcfcfc', width: 4 },
    background: '#101010',
    weight: 700,
  },
  glass: {
    colors: ['#ffffffcc', '#a9c4ff99'],
    stroke: { color: '#ffffff', width: 2 },
    glow: { color: '#ffffff', blur: 20 },
    background: '#0b1226',
    weight: 600,
  },
  blood: {
    colors: ['#ff5c5c', '#8b0000', '#3a0000'],
    glow: { color: '#ff0000', blur: 14 },
    background: '#080000',
    weight: 800,
  },
  snow: {
    colors: ['#ffffff', '#d6ecff', '#8fb8de'],
    glow: { color: '#bfe6ff', blur: 16 },
    background: '#04121f',
    weight: 600,
  },
  retro: {
    colors: ['#ff2e88', '#ffd23f'],
    layers: [
      { color: '#00e5ff', dx: 5, dy: -5 },
      { color: '#8a00ff', dx: -5, dy: 5 },
    ],
    background: '#0d0221',
    weight: 800,
  },
};

export class TextmakerCommand extends Command {
  readonly name = 'textmaker';
  readonly aliases = ['effect', 'text', 'ephoto'];
  readonly category = 'tools';
  readonly description = 'Render a styled text image (no external API)';
  readonly usage = `.textmaker <effect> <text>`;
  readonly examples = [
    '.textmaker neon Hello world',
    '.textmaker gold Sentinelle',
    '.textmaker list',
  ];
  override readonly cooldownMs = 6_000;

  async execute(context: CommandContext): Promise<void> {
    const effect = context.args[0]?.toLowerCase();

    if (!effect || effect === 'list' || effect === 'help') {
      await context.reply(
        `🎨 *Text effects*\n\n${Object.keys(EFFECTS)
          .map((name) => `▸ ${name}`)
          .join('\n')}\n\nUsage : *${context.prefix}textmaker neon Hello*`,
      );
      return;
    }

    const style = EFFECTS[effect];
    if (!style) {
      throw new UserError(
        `Unknown effect *${effect}*. Available : ${Object.keys(EFFECTS).join(', ')}.`,
      );
    }

    const text = context.args.slice(1).join(' ').trim();
    if (!text) {
      throw new UserError(`Add the text to render : *${context.prefix}textmaker ${effect} Hello*.`);
    }
    if (text.length > MAX_TEXT) {
      throw new UserError(`Text too long (${MAX_TEXT} characters max).`);
    }
    if (!context.media.available) {
      throw new UserError(
        'Image rendering is unavailable: install the optional *sharp* package (npm install sharp).',
      );
    }

    const svg = this.buildSvg(style, text);
    const image = await context.media.renderSvg(svg, WIDTH, HEIGHT);
    await context.replyImage(image, `🎨 *${effect}* — ${truncate(text, 60)}`);
  }

  private buildSvg(style: EffectStyle, text: string): string {
    const fontSize = Math.min(150, Math.max(42, Math.floor(900 / Math.max(4, text.length / 1.4))));
    const font = style.font ?? '"DejaVu Sans", Arial, Helvetica, sans-serif';
    const weight = style.weight ?? 700;
    const spacing = style.letterSpacing ?? 0;
    const stops = style.colors
      .map(
        (color, index) =>
          `<stop offset="${Math.round((index / Math.max(1, style.colors.length - 1)) * 100)}%" stop-color="${color}"/>`,
      )
      .join('');

    const filters: string[] = [];
    if (style.glow) {
      filters.push(
        `<filter id="glow" x="-40%" y="-40%" width="180%" height="180%">` +
          `<feGaussianBlur stdDeviation="${style.glow.blur}" result="b"/>` +
          `<feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`,
      );
    }
    if (style.shadow) {
      filters.push(
        `<filter id="shadow" x="-40%" y="-40%" width="180%" height="180%">` +
          `<feDropShadow dx="${style.shadow.dx}" dy="${style.shadow.dy}" stdDeviation="${style.shadow.blur}" flood-color="${style.shadow.color}"/></filter>`,
      );
    }

    const layers = (style.layers ?? [])
      .map(
        (layer) =>
          `<text x="${WIDTH / 2 + layer.dx}" y="${HEIGHT / 2 + layer.dy}" text-anchor="middle" ` +
          `dominant-baseline="middle" font-family="${font}" font-size="${fontSize}" font-weight="${weight}" ` +
          `letter-spacing="${spacing}" fill="${layer.color}">${escapeXml(text)}</text>`,
      )
      .join('');

    const paint = style.stroke
      ? `stroke="${style.stroke.color}" stroke-width="${style.stroke.width}" paint-order="stroke"`
      : '';

    return (
      `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">` +
      `<defs><linearGradient id="fill" x1="0" y1="0" x2="0" y2="1">${stops}</linearGradient>${filters.join('')}</defs>` +
      (style.background
        ? `<rect width="${WIDTH}" height="${HEIGHT}" fill="${style.background}"/>`
        : '') +
      layers +
      `<text x="${WIDTH / 2}" y="${HEIGHT / 2}" text-anchor="middle" dominant-baseline="middle" ` +
      `font-family="${font}" font-size="${fontSize}" font-weight="${weight}" letter-spacing="${spacing}" ` +
      `fill="url(#fill)" ${paint} ${style.glow ? 'filter="url(#glow)"' : style.shadow ? 'filter="url(#shadow)"' : ''}>` +
      `${escapeXml(text)}</text></svg>`
    );
  }
}
