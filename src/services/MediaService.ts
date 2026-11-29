import { createRequire } from 'node:module';

const nodeRequire = createRequire(__filename);

interface SharpPipeline {
  resize(options: Record<string, unknown>): SharpPipeline;
  webp(options?: Record<string, unknown>): SharpPipeline;
  png(options?: Record<string, unknown>): SharpPipeline;
  jpeg(options?: Record<string, unknown>): SharpPipeline;
  gif(): SharpPipeline;
  toBuffer(): Promise<Buffer>;
  metadata(): Promise<{ width?: number; height?: number; format?: string; pages?: number }>;
}

type SharpFactory = (input: Buffer | string, options?: Record<string, unknown>) => SharpPipeline;

export type MediaKind = 'image' | 'video' | 'audio' | 'document' | 'sticker' | 'unknown';

/**
 * Conversions d'images (stickers, effets de texte).
 * `sharp` est une dépendance optionnelle : si elle n'est pas installée, les
 * commandes concernées répondent par un message explicite au lieu de planter.
 */
export class MediaService {
  private factory: SharpFactory | null | undefined;

  private load(): SharpFactory | null {
    if (this.factory !== undefined) return this.factory;
    try {
      const loaded = nodeRequire('sharp') as SharpFactory | { default: SharpFactory };
      this.factory = typeof loaded === 'function' ? loaded : (loaded.default ?? null);
    } catch {
      this.factory = null;
    }
    return this.factory;
  }

  get available(): boolean {
    return this.load() !== null;
  }

  /** Convertit une image (ou un GIF/WebP animé) en sticker 512×512. */
  async toSticker(input: Buffer): Promise<Buffer> {
    const sharp = this.require();
    return sharp(input, { animated: true })
      .resize({
        width: 512,
        height: 512,
        fit: 'contain',
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      .webp({ quality: 80, effort: 4, loop: 0 })
      .toBuffer();
  }

  /** Rend un SVG (effets de texte) en PNG. */
  async renderSvg(svg: string, width = 1_024, height = 512): Promise<Buffer> {
    const sharp = this.require();
    return sharp(Buffer.from(svg), { density: 150 })
      .resize({ width, height, fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer();
  }

  /** Convertit une image au format JPEG (repli pour les envois simples). */
  async toJpeg(input: Buffer): Promise<Buffer> {
    const sharp = this.require();
    return sharp(input).jpeg({ quality: 82 }).toBuffer();
  }

  async dimensions(input: Buffer): Promise<{ width: number; height: number }> {
    const sharp = this.require();
    const metadata = await sharp(input).metadata();
    return { width: metadata.width ?? 0, height: metadata.height ?? 0 };
  }

  private require(): SharpFactory {
    const factory = this.load();
    if (!factory) {
      throw new Error(
        'Image conversion unavailable: install the optional "sharp" package (npm install sharp).',
      );
    }
    return factory;
  }
}
