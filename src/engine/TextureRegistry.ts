import * as THREE from 'three';

export const ATLAS_W = 2048;
export const ATLAS_H = 2048;
const FX_ORIGIN_Y = 1792;
const FX_TILE = 128;
const FX_COLS = 16;

export interface AtlasFrame {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  cupRatioW: number;
  cupRatioH: number;
  aspect: number;
}

interface AtlasJson {
  width: number;
  height: number;
  frames: Record<
    string,
    {
      x: number;
      y: number;
      w: number;
      h: number;
      cupRatioW: number;
      cupRatioH: number;
    }
  >;
}

export interface EnvironmentTextures {
  wallTex: THREE.Texture;
  teakTopTex: THREE.Texture;
  teakEdgeTex: THREE.Texture;
  pinkFrontTex: THREE.Texture;
  beltTex: THREE.CanvasTexture;
  glowSpriteTex: THREE.CanvasTexture;
  shadowSpriteTex: THREE.CanvasTexture;
}

const UI_ICON_KEYS = [
  'cup_clear',
  'cup_frosted',
  'ice',
  'base_lemonade',
  'base_milkshake',
  'base_coffee',
  'flavor_cherry',
  'flavor_strawberry',
  'flavor_strawberry_puree',
  'flavor_chocolate',
  'flavor_caramel',
  'garnish_lemon',
  'garnish_oreo',
  'garnish_speculoos',
  'garnish_shortcake',
  'straw',
  'drink_cloudy_lemonade',
  'drink_strawberry_lemonade',
  'drink_cherry_boba',
  'drink_strawberry_boba',
  'drink_iced_latte',
  'drink_mocha_latte',
  'drink_caramel_latte',
  'drink_chocolate_krunch',
  'drink_caramel_krunch',
  'drink_strawberry_shortcake'
] as const;

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  return [canvas, ctx];
}

function makeSmoothTexture(
  source: HTMLCanvasElement | HTMLImageElement,
  repeat = false,
  srgb = true
): THREE.Texture {
  const tex =
    source instanceof HTMLCanvasElement
      ? new THREE.CanvasTexture(source)
      : new THREE.Texture(source);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  } else {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

function cropBackdropBand(
  img: HTMLImageElement,
  sy: number,
  sh: number,
  mirroredTile: boolean
): THREE.Texture {
  const iw = img.naturalWidth || 1280;
  if (!mirroredTile) {
    const [canvas, ctx] = makeCanvas(iw, sh);
    ctx.drawImage(img, 0, sy, iw, sh, 0, 0, iw, sh);
    return makeSmoothTexture(canvas, false, true);
  }
  const [canvas, ctx] = makeCanvas(iw * 2, sh);
  ctx.drawImage(img, 0, sy, iw, sh, 0, 0, iw, sh);
  ctx.save();
  ctx.translate(iw * 2, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(img, 0, sy, iw, sh, 0, 0, iw, sh);
  ctx.restore();
  const tex = makeSmoothTexture(canvas, true, true);
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = url;
  });
}

export class TextureRegistry {
  public readonly atlasCanvas: HTMLCanvasElement;
  private readonly atlasCtx: CanvasRenderingContext2D;
  private readonly fxCanvas: HTMLCanvasElement;
  private readonly fxCtx: CanvasRenderingContext2D;

  public atlasTexture!: THREE.CanvasTexture;
  public readonly uvTable = new Float32Array(256 * 4);
  public readonly frames = new Map<string, AtlasFrame>();
  private readonly iconDataUrls = new Map<string, string>();
  private nextFrameId = 0;
  private nextFxSlot = 0;

  public env!: EnvironmentTextures;

  constructor() {
    [this.atlasCanvas, this.atlasCtx] = makeCanvas(ATLAS_W, ATLAS_H);
    [this.fxCanvas, this.fxCtx] = makeCanvas(FX_TILE, FX_TILE);
  }

  public getFrame(name: string): AtlasFrame {
    const frame = this.frames.get(name);
    if (!frame) {
      throw new Error(`Missing atlas frame: ${name}`);
    }
    return frame;
  }

  public getFrameId(name: string): number {
    return this.getFrame(name).id;
  }

  public getIconDataUrl(name: string): string | undefined {
    return this.iconDataUrls.get(name);
  }

  private registerFrameRect(
    name: string,
    x: number,
    y: number,
    w: number,
    h: number,
    cupRatioW: number,
    cupRatioH: number
  ): void {
    const id = this.nextFrameId++;
    if (id >= 256) {
      throw new Error('Exceeded 256 UV table slots');
    }
    this.frames.set(name, {
      id,
      x,
      y,
      w,
      h,
      cupRatioW,
      cupRatioH,
      aspect: w / Math.max(1, h)
    });

    const inset = 0.65;
    const u0 = (x + inset) / ATLAS_W;
    const v0 = 1 - (y + h - inset) / ATLAS_H;
    const uw = (w - inset * 2) / ATLAS_W;
    const vh = (h - inset * 2) / ATLAS_H;
    const dst = id * 4;
    this.uvTable[dst] = u0;
    this.uvTable[dst + 1] = v0;
    this.uvTable[dst + 2] = uw;
    this.uvTable[dst + 3] = vh;
  }

  private addFxTile(
    name: string,
    drawFn: (ctx: CanvasRenderingContext2D, size: number) => void
  ): void {
    const slot = this.nextFxSlot++;
    const col = slot % FX_COLS;
    const row = Math.floor(slot / FX_COLS);
    const x = col * FX_TILE;
    const y = FX_ORIGIN_Y + row * FX_TILE;

    this.fxCtx.clearRect(0, 0, FX_TILE, FX_TILE);
    drawFn(this.fxCtx, FX_TILE);
    this.atlasCtx.drawImage(this.fxCanvas, x, y);

    this.registerFrameRect(name, x, y, FX_TILE, FX_TILE, 1, 1);
  }

  public async init(): Promise<void> {
    this.atlasCtx.clearRect(0, 0, ATLAS_W, ATLAS_H);
    this.frames.clear();
    this.iconDataUrls.clear();
    this.nextFrameId = 0;
    this.nextFxSlot = 0;

    const [atlasImg, metaRes, backdropImg] = await Promise.all([
      loadImage('./assets/kwench_atlas.png'),
      fetch('./assets/kwench_atlas.json').then((r) => {
        if (!r.ok) throw new Error('Failed to load kwench_atlas.json');
        return r.json() as Promise<AtlasJson>;
      }),
      loadImage('./assets/cafe_backdrop.jpg')
    ]);

    this.atlasCtx.drawImage(atlasImg, 0, 0);

    for (const [name, f] of Object.entries(metaRes.frames)) {
      this.registerFrameRect(name, f.x, f.y, f.w, f.h, f.cupRatioW, f.cupRatioH);
    }

    // Slice crisp 96x96 transparent PNG data URLs directly from loaded atlas (zero HTTP icon fetches)
    const [iconCanvas, iconCtx] = makeCanvas(96, 96);
    const pad = 8;
    const targetSpan = 96 - pad * 2;
    for (const key of UI_ICON_KEYS) {
      const f = this.frames.get(key);
      if (!f) continue;
      iconCtx.clearRect(0, 0, 96, 96);
      const scale = Math.min(targetSpan / f.w, targetSpan / f.h);
      const dw = f.w * scale;
      const dh = f.h * scale;
      const dx = (96 - dw) * 0.5;
      const dy = (96 - dh) * 0.5;
      iconCtx.drawImage(this.atlasCanvas, f.x, f.y, f.w, f.h, dx, dy, dw, dh);
      this.iconDataUrls.set(key, iconCanvas.toDataURL('image/png'));
    }

    this.paintAllFxTiles();

    const atlasTex = new THREE.CanvasTexture(this.atlasCanvas);
    atlasTex.magFilter = THREE.LinearFilter;
    atlasTex.minFilter = THREE.LinearFilter;
    atlasTex.generateMipmaps = false;
    atlasTex.colorSpace = THREE.NoColorSpace;
    atlasTex.wrapS = THREE.ClampToEdgeWrapping;
    atlasTex.wrapT = THREE.ClampToEdgeWrapping;
    atlasTex.needsUpdate = true;
    this.atlasTexture = atlasTex;

    this.env = {
      wallTex: cropBackdropBand(backdropImg, 0, 520, false),
      teakTopTex: cropBackdropBand(backdropImg, 528, 40, true),
      teakEdgeTex: cropBackdropBand(backdropImg, 568, 26, true),
      pinkFrontTex: cropBackdropBand(backdropImg, 598, 120, true),
      beltTex: this.buildBeltTex(),
      glowSpriteTex: this.buildGlowSpriteTex(),
      shadowSpriteTex: this.buildShadowSpriteTex()
    };
  }

  private paintAllFxTiles(): void {
    const paintStream = (
      name: string,
      core: string,
      edge: string,
      highlight: string,
      speckles?: string
    ) => {
      this.addFxTile(name, (ctx, s) => {
        const g = ctx.createLinearGradient(s * 0.35, 0, s * 0.65, 0);
        g.addColorStop(0, edge);
        g.addColorStop(0.5, core);
        g.addColorStop(1, edge);
        ctx.fillStyle = g;
        ctx.fillRect(s * 0.34, 0, s * 0.32, s);
        ctx.fillStyle = highlight;
        ctx.fillRect(s * 0.42, 0, s * 0.07, s);
        if (speckles) {
          ctx.fillStyle = speckles;
          for (let y = 12; y < s; y += 22) {
            ctx.beginPath();
            ctx.arc(s * 0.5 + Math.sin(y) * 9, y, 6.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      });
    };

    paintStream('stream_lemonade', '#FFE966', '#E5B212', 'rgba(255,255,235,0.65)');
    paintStream('stream_milkshake', '#FFFDF8', '#F7DCE7', 'rgba(255,255,255,0.85)');
    paintStream('stream_coffee', '#9B5B34', '#5A2D14', 'rgba(235,190,148,0.55)');
    paintStream('stream_chocolate', '#572812', '#2E1105', 'rgba(182,115,74,0.45)');
    paintStream('stream_caramel', '#F59E0B', '#B45309', 'rgba(254,240,138,0.65)');
    paintStream('stream_cherry', '#FFE169', '#EAB308', 'rgba(255,255,240,0.7)', '#BE123C');
    paintStream('stream_strawberry', '#FFADC8', '#F43F5E', 'rgba(255,255,255,0.7)', '#FF2E7E');
    paintStream('stream_strawberry_puree', '#D61F45', '#960F2D', 'rgba(255,212,224,0.7)', '#FFE4EB');

    this.addFxTile('fx_fizz', (ctx) => {
      const spots = [
        [36, 44, 6],
        [72, 32, 8],
        [52, 74, 7],
        [82, 68, 5],
        [44, 96, 6],
        [74, 98, 5]
      ];
      for (const [cx, cy, r] of spots) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 250, 210, 0.9)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    });

    this.addFxTile('fx_vortex', (ctx, s) => {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.58)';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.ellipse(s * 0.5, s * (0.36 + i * 0.16), s * 0.28, s * 0.075, 0.08, 0, Math.PI * 1.45);
        ctx.stroke();
      }
    });

    const paintDot = (name: string, fill: string, rim: string, spec = '#FFFFFF') => {
      this.addFxTile(name, (ctx, s) => {
        ctx.fillStyle = fill;
        ctx.strokeStyle = rim;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(s * 0.5, s * 0.5, s * 0.31, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = spec;
        ctx.beginPath();
        ctx.arc(s * 0.39, s * 0.38, s * 0.09, 0, Math.PI * 2);
        ctx.fill();
      });
    };

    this.addFxTile('pt_ice', (ctx, s) => {
      ctx.save();
      ctx.translate(s * 0.5, s * 0.5);
      ctx.rotate(0.24);
      ctx.fillStyle = '#C7F6FF';
      ctx.strokeStyle = '#4BB1CF';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.roundRect(-28, -28, 56, 56, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.fillRect(-16, -16, 20, 10);
      ctx.restore();
    });

    paintDot('pt_boba_cherry', '#D91642', '#7F0A25');
    paintDot('pt_boba_strawberry', '#FF6852', '#C23828');
    paintDot('pt_syrup_choco', '#572812', '#260E04', '#B36F48');
    paintDot('pt_syrup_caramel', '#F59E0B', '#92400E', '#FEF08A');
    paintDot('pt_fizz', '#E4FCFF', '#7CDCF5', '#FFFFFF');
    paintDot('pt_cream', '#FFFFFF', '#E6ACC5', '#FFFFFF');
    paintDot('pt_oreo', '#3B2014', '#1A0B05', '#7D5848');
    paintDot('pt_speculoos', '#E07B1E', '#8A4206', '#FDE68A');
    paintDot('pt_shortcake', '#FDE07A', '#C98A1A', '#FFFBE0');

    const paintStar = (name: string, fill: string, rim: string) => {
      this.addFxTile(name, (ctx, s) => {
        ctx.save();
        ctx.translate(s * 0.5, s * 0.5);
        ctx.fillStyle = fill;
        ctx.strokeStyle = rim;
        ctx.lineWidth = 4;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const r = i % 2 === 0 ? s * 0.36 : s * 0.14;
          const a = (i * Math.PI) / 4;
          if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      });
    };
    paintStar('pt_star_gold', '#FFE047', '#D97706');
    paintStar('pt_star_pink', '#FF6CB5', '#BE185D');

    this.addFxTile('pt_sweat', (ctx, s) => {
      ctx.fillStyle = '#9FEFFF';
      ctx.strokeStyle = '#2587AA';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(s * 0.5, s * 0.14);
      ctx.quadraticCurveTo(s * 0.8, s * 0.55, s * 0.72, s * 0.74);
      ctx.arc(s * 0.5, s * 0.72, s * 0.22, 0, Math.PI);
      ctx.quadraticCurveTo(s * 0.2, s * 0.55, s * 0.5, s * 0.14);
      ctx.fill();
      ctx.stroke();
    });
  }

  private buildBeltTex(): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(256, 128);
    const beltGrad = ctx.createLinearGradient(0, 0, 0, 128);
    beltGrad.addColorStop(0, '#5A3F4D');
    beltGrad.addColorStop(0.5, '#47303C');
    beltGrad.addColorStop(1, '#3A2530');
    ctx.fillStyle = beltGrad;
    ctx.fillRect(0, 0, 256, 128);

    ctx.fillStyle = '#E0A4BA';
    ctx.fillRect(0, 0, 256, 12);
    ctx.fillRect(0, 116, 256, 12);
    ctx.fillStyle = '#FFF3F8';
    ctx.fillRect(0, 12, 256, 5);
    ctx.fillRect(0, 111, 256, 5);

    for (let x = 0; x < 256; x += 64) {
      ctx.fillStyle = '#2F1C26';
      ctx.fillRect(x, 17, 5, 94);
      ctx.fillStyle = '#6E5060';
      ctx.fillRect(x + 5, 17, 3, 94);

      ctx.strokeStyle = '#664858';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x + 24, 34);
      ctx.lineTo(x + 42, 64);
      ctx.lineTo(x + 24, 94);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(9, 1);
    tex.needsUpdate = true;
    return tex;
  }

  private buildGlowSpriteTex(): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(128, 128);
    const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.28, 'rgba(255, 255, 255, 0.55)');
    grad.addColorStop(0.62, 'rgba(255, 255, 255, 0.16)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);

    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  private buildShadowSpriteTex(): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(64, 64);
    const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    grad.addColorStop(0, 'rgba(42, 16, 28, 0.55)');
    grad.addColorStop(0.55, 'rgba(42, 16, 28, 0.24)');
    grad.addColorStop(1, 'rgba(42, 16, 28, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);

    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }
}
