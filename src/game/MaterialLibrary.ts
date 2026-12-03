import * as THREE from 'three';
import type { SuitFinishId } from './types';

export interface SuitPalette {
  armor: number;
  undersuit: number;
  cape: number;
  energy: number;
  emissive: number;
  label: string;
}

export const SUIT_PALETTES: Record<SuitFinishId, SuitPalette> = {
  obsidian_violet: {
    armor: 0x3b4454,
    undersuit: 0x11151f,
    cape: 0x050508,
    energy: 0x9b30ff,
    emissive: 0x8b24ff,
    label: 'Pride Obsidian',
  },
  crimson_vanguard: {
    armor: 0x991b1b,
    undersuit: 0x171923,
    cape: 0x050508,
    energy: 0xf59e0b,
    emissive: 0xf59e0b,
    label: 'Crimson Pride',
  },
  arctic_titanium: {
    armor: 0xdbe4ee,
    undersuit: 0x1e293b,
    cape: 0x050508,
    energy: 0x06b6d4,
    emissive: 0x22d3ee,
    label: 'Arctic Titanium',
  },
  emerald_quantum: {
    armor: 0x065f46,
    undersuit: 0x090d16,
    cape: 0x050508,
    energy: 0x34d399,
    emissive: 0x10b981,
    label: 'Emerald Quantum',
  },
};

export class MaterialLibrary {
  private textures: THREE.Texture[] = [];
  private materials: THREE.Material[] = [];
  private anisotropy = 4;

  // Shared hero materials
  public heroArmorMat!: THREE.MeshPhysicalMaterial;
  public heroSuitMat!: THREE.MeshStandardMaterial;
  public heroCapeMat!: THREE.MeshPhysicalMaterial;
  public heroEnergyMat!: THREE.MeshStandardMaterial;
  public heroSkinMat!: THREE.MeshPhysicalMaterial;

  // World PBR materials
  public asphaltMat!: THREE.MeshStandardMaterial;
  public asphaltEWMat!: THREE.MeshStandardMaterial;
  public sidewalkMat!: THREE.MeshStandardMaterial;
  public plazaTileMat!: THREE.MeshStandardMaterial;
  public grassMat!: THREE.MeshStandardMaterial;
  public sandMat!: THREE.MeshStandardMaterial;
  public boardwalkMat!: THREE.MeshStandardMaterial;
  public parkPathMat!: THREE.MeshStandardMaterial;
  public treeBarkMat!: THREE.MeshStandardMaterial;
  public foliageMat!: THREE.MeshStandardMaterial;
  public palmFoliageMat!: THREE.MeshStandardMaterial;
  public skyscraperGlassMats: THREE.MeshPhysicalMaterial[] = [];
  public nycBrickMat!: THREE.MeshStandardMaterial;
  public concreteWallMat!: THREE.MeshStandardMaterial;
  public containerMats: THREE.MeshStandardMaterial[] = [];
  public waterMat!: THREE.MeshPhysicalMaterial;
  public coinMat!: THREE.MeshStandardMaterial;
  public iceMat!: THREE.MeshPhysicalMaterial;
  private waterNormTex: THREE.Texture | null = null;
  private disposed = false;

  constructor(maxAnisotropy: number, isSoftwareGl: boolean) {
    this.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
    this.buildHeroMaterials('obsidian_violet', isSoftwareGl);
    this.buildWorldMaterials(isSoftwareGl);
    if (!isSoftwareGl) {
      this.streamHighDefPbrTextures();
    }
  }

  private registerTex(tex: THREE.Texture, isColor: boolean, repeatX = 1, repeatY = 1): THREE.Texture {
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = this.anisotropy;
    tex.needsUpdate = true;
    this.textures.push(tex);
    return tex;
  }

  private registerMat<T extends THREE.Material>(mat: T): T {
    this.materials.push(mat);
    return mat;
  }

  private createCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    return [canvas, ctx];
  }

  private buildBrushedMetalNormal(size = 256): THREE.CanvasTexture {
    const [canvas, ctx] = this.createCanvas(size, size);
    ctx.fillStyle = 'rgb(128,128,255)';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 2) {
      const v = 118 + Math.floor(Math.random() * 20);
      ctx.fillStyle = `rgb(${v}, 128, 255)`;
      ctx.fillRect(0, y, size, 1);
    }
    return this.registerTex(new THREE.CanvasTexture(canvas), false, 2, 2) as THREE.CanvasTexture;
  }

  private buildCarbonWeaveTextures(size = 128): { map: THREE.CanvasTexture; rough: THREE.CanvasTexture } {
    const [cMap, ctxMap] = this.createCanvas(size, size);
    const [cRough, ctxRough] = this.createCanvas(size, size);
    ctxMap.fillStyle = '#111622';
    ctxMap.fillRect(0, 0, size, size);
    ctxRough.fillStyle = '#666666';
    ctxRough.fillRect(0, 0, size, size);

    const step = 16;
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        const alt = ((x / step) + (y / step)) % 2 === 0;
        ctxMap.fillStyle = alt ? '#1a2030' : '#0d111a';
        ctxMap.fillRect(x + 1, y + 1, step - 2, step - 2);
        ctxRough.fillStyle = alt ? '#484848' : '#787878';
        ctxRough.fillRect(x + 1, y + 1, step - 2, step - 2);
      }
    }
    return {
      map: this.registerTex(new THREE.CanvasTexture(cMap), true, 6, 6) as THREE.CanvasTexture,
      rough: this.registerTex(new THREE.CanvasTexture(cRough), false, 6, 6) as THREE.CanvasTexture,
    };
  }

  private buildHeroMaterials(finish: SuitFinishId, isSoftwareGl: boolean): void {
    const pal = SUIT_PALETTES[finish];
    const armorNormal = this.buildBrushedMetalNormal(256);
    const carbon = this.buildCarbonWeaveTextures(128);

    this.heroArmorMat = this.registerMat(
      new THREE.MeshPhysicalMaterial({
        color: pal.armor,
        metalness: 0.84,
        roughness: 0.24,
        clearcoat: isSoftwareGl ? 0 : 0.42,
        clearcoatRoughness: 0.16,
        anisotropy: 0.5,
        normalMap: armorNormal,
        normalScale: new THREE.Vector2(0.22, 0.22),
        envMapIntensity: 0.72,
      }),
    );

    this.heroSuitMat = this.registerMat(
      new THREE.MeshStandardMaterial({
        color: pal.undersuit,
        map: carbon.map,
        roughnessMap: carbon.rough,
        metalness: 0.42,
        roughness: 0.48,
        envMapIntensity: 0.58,
      }),
    );

    this.heroCapeMat = this.registerMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x050508,
        roughness: 0.76,
        metalness: 0.06,
        sheen: isSoftwareGl ? 0 : 0.65,
        sheenRoughness: 0.48,
        sheenColor: new THREE.Color(0x222938),
        side: THREE.DoubleSide,
        envMapIntensity: 0.48,
      }),
    );

    this.heroEnergyMat = this.registerMat(
      new THREE.MeshStandardMaterial({
        color: pal.energy,
        emissive: pal.emissive,
        emissiveIntensity: 1.4,
        roughness: 0.22,
        metalness: 0.25,
      }),
    );

    this.heroSkinMat = this.registerMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xb7846c,
        roughness: 0.56,
        metalness: 0.02,
        sheen: isSoftwareGl ? 0 : 0.35,
        sheenColor: new THREE.Color(0xfca5a5),
      }),
    );
  }

  public applySuitFinish(finish: SuitFinishId): void {
    const pal = SUIT_PALETTES[finish];
    this.heroArmorMat.color.setHex(pal.armor);
    this.heroSuitMat.color.setHex(pal.undersuit);
    this.heroCapeMat.color.setHex(0x050508);
    this.heroEnergyMat.color.setHex(pal.energy);
    this.heroEnergyMat.emissive.setHex(pal.emissive);
  }

  private buildWorldMaterials(isSoftwareGl: boolean): void {
    // 1. NYC Asphalt Road Texture (double yellow center line + dashed lane dividers + crosswalk edges)
    const [asphC, asphCtx] = this.createCanvas(512, 512);
    asphCtx.fillStyle = '#1b1f27';
    asphCtx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 6500; i++) {
      const shade = 22 + Math.floor(Math.random() * 24);
      asphCtx.fillStyle = `rgb(${shade},${shade + 2},${shade + 5})`;
      asphCtx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
    }
    // NYC Double Yellow Center Lines
    asphCtx.fillStyle = '#eab308';
    asphCtx.fillRect(244, 0, 8, 512);
    asphCtx.fillRect(260, 0, 8, 512);
    // Dashed White Lane Dividers
    asphCtx.fillStyle = '#e2e8f0';
    for (let y = 0; y < 512; y += 64) {
      asphCtx.fillRect(130, y, 6, 36);
      asphCtx.fillRect(376, y, 6, 36);
    }
    // Curb Lines
    asphCtx.fillStyle = '#cbd5e1';
    asphCtx.fillRect(18, 0, 8, 512);
    asphCtx.fillRect(486, 0, 8, 512);

    const [asphN, asphNCtx] = this.createCanvas(256, 256);
    asphNCtx.fillStyle = 'rgb(128,128,255)';
    asphNCtx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 3000; i++) {
      const rx = 112 + Math.floor(Math.random() * 32);
      const ry = 112 + Math.floor(Math.random() * 32);
      asphNCtx.fillStyle = `rgb(${rx},${ry},255)`;
      asphNCtx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
    }

    const asphColorTex = this.registerTex(new THREE.CanvasTexture(asphC), true, 1, 24);
    const asphNormTex = this.registerTex(new THREE.CanvasTexture(asphN), false, 8, 96);

    this.asphaltMat = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: asphColorTex,
        normalMap: asphNormTex,
        normalScale: new THREE.Vector2(0.4, 0.4),
        roughness: 0.78,
        metalness: 0.08,
      }),
    );

    const asphEWColorTex = this.registerTex(new THREE.CanvasTexture(asphC), true, 1, 28);
    asphEWColorTex.center.set(0.5, 0.5);
    asphEWColorTex.rotation = Math.PI / 2;
    this.asphaltEWMat = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: asphEWColorTex,
        normalMap: asphNormTex,
        normalScale: new THREE.Vector2(0.4, 0.4),
        roughness: 0.78,
        metalness: 0.08,
      }),
    );

    // 2. NYC Concrete Sidewalk Texture
    const [sideC, sideCtx] = this.createCanvas(256, 256);
    sideCtx.fillStyle = '#606875';
    sideCtx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1800; i++) {
      const v = 86 + Math.floor(Math.random() * 26);
      sideCtx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
      sideCtx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
    }
    sideCtx.strokeStyle = '#474f5c';
    sideCtx.lineWidth = 3;
    for (let g = 0; g <= 256; g += 64) {
      sideCtx.beginPath();
      sideCtx.moveTo(g, 0);
      sideCtx.lineTo(g, 256);
      sideCtx.stroke();
      sideCtx.beginPath();
      sideCtx.moveTo(0, g);
      sideCtx.lineTo(256, g);
      sideCtx.stroke();
    }
    this.sidewalkMat = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: this.registerTex(new THREE.CanvasTexture(sideC), true, 24, 24),
        roughness: 0.86,
        metalness: 0.04,
      }),
    );

    // 3. Central Park Lush Grass Lawn
    const [grassC, grassCtx] = this.createCanvas(256, 256);
    grassCtx.fillStyle = '#2d6a32';
    grassCtx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 5500; i++) {
      const g = 88 + Math.floor(Math.random() * 68);
      const r = 30 + Math.floor(Math.random() * 34);
      const b = 32 + Math.floor(Math.random() * 26);
      grassCtx.fillStyle = `rgb(${r},${g},${b})`;
      grassCtx.fillRect(Math.random() * 256, Math.random() * 256, 2, 3);
    }
    this.grassMat = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: this.registerTex(new THREE.CanvasTexture(grassC), true, 14, 14),
        roughness: 0.92,
        metalness: 0.02,
      }),
    );

    // 4. Coastal Golden Beach Sand
    const [sandC, sandCtx] = this.createCanvas(256, 256);
    sandCtx.fillStyle = '#dec48c';
    sandCtx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 4200; i++) {
      const d = Math.floor(Math.random() * 26) - 13;
      sandCtx.fillStyle = `rgb(${222 + d},${196 + d},${140 + d})`;
      sandCtx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
    }
    this.sandMat = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: this.registerTex(new THREE.CanvasTexture(sandC), true, 16, 8),
        roughness: 0.95,
        metalness: 0.01,
      }),
    );

    // 5. Beach Boardwalk Wood Planks
    const [bwC, bwCtx] = this.createCanvas(256, 256);
    bwCtx.fillStyle = '#7c583b';
    bwCtx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 16) {
      bwCtx.fillStyle = y % 32 === 0 ? '#8a6343' : '#714f33';
      bwCtx.fillRect(0, y, 256, 14);
      bwCtx.fillStyle = '#3f2918';
      bwCtx.fillRect(0, y + 14, 256, 2);
    }
    this.boardwalkMat = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: this.registerTex(new THREE.CanvasTexture(bwC), true, 24, 2),
        roughness: 0.85,
        metalness: 0.04,
      }),
    );

    this.parkPathMat = this.registerMat(
      new THREE.MeshStandardMaterial({
        color: 0x8b8680,
        roughness: 0.9,
        metalness: 0.04,
      }),
    );

    this.treeBarkMat = this.registerMat(
      new THREE.MeshStandardMaterial({
        color: 0x4b3621,
        roughness: 0.92,
        metalness: 0.02,
      }),
    );

    this.foliageMat = this.registerMat(
      new THREE.MeshStandardMaterial({
        color: 0x2e7d32,
        roughness: 0.84,
        metalness: 0.02,
      }),
    );

    this.palmFoliageMat = this.registerMat(
      new THREE.MeshStandardMaterial({
        color: 0x3b8c3e,
        roughness: 0.78,
        metalness: 0.04,
      }),
    );

    // 6. Central Plaza Stone
    const [plazaC, plazaCtx] = this.createCanvas(512, 512);
    plazaCtx.fillStyle = '#273040';
    plazaCtx.fillRect(0, 0, 512, 512);
    plazaCtx.strokeStyle = '#38bdf8';
    plazaCtx.globalAlpha = 0.2;
    plazaCtx.lineWidth = 2;
    for (let g = 0; g <= 512; g += 64) {
      plazaCtx.strokeRect(g, 0, 64, 512);
      plazaCtx.strokeRect(0, g, 512, 64);
    }
    plazaCtx.globalAlpha = 1;
    this.plazaTileMat = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: this.registerTex(new THREE.CanvasTexture(plazaC), true, 6, 6),
        roughness: 0.48,
        metalness: 0.28,
        envMapIntensity: 0.65,
      }),
    );

    // 7. NYC Skyscraper Glass & Art-Deco Brick Facades
    const windowThemes = [
      { frame: '#1a2436', lit: '#bae6fd', warm: '#fde68a' },
      { frame: '#23283b', lit: '#ddd6fe', warm: '#fed7aa' },
      { frame: '#1b2631', lit: '#a5f3fc', warm: '#fef08a' },
    ];
    for (const theme of windowThemes) {
      const [winA, winACtx] = this.createCanvas(512, 512);
      const [winE, winECtx] = this.createCanvas(512, 512);
      const [winR, winRCtx] = this.createCanvas(512, 512);

      winACtx.fillStyle = theme.frame;
      winACtx.fillRect(0, 0, 512, 512);
      winECtx.fillStyle = '#000000';
      winECtx.fillRect(0, 0, 512, 512);
      winRCtx.fillStyle = '#888888';
      winRCtx.fillRect(0, 0, 512, 512);

      const cols = 8;
      const rows = 16;
      const cw = 512 / cols;
      const rh = 512 / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = c * cw + 6;
          const y = r * rh + 4;
          const w = cw - 12;
          const h = rh - 8;
          const isLit = Math.random() > 0.42;
          winACtx.fillStyle = isLit ? '#406086' : '#131d2e';
          winACtx.fillRect(x, y, w, h);
          winRCtx.fillStyle = '#1f1f1f';
          winRCtx.fillRect(x, y, w, h);
          if (isLit) {
            winECtx.fillStyle = Math.random() > 0.35 ? theme.lit : theme.warm;
            winECtx.globalAlpha = 0.4 + Math.random() * 0.5;
            winECtx.fillRect(x, y, w, h);
            winECtx.globalAlpha = 1;
          }
        }
      }

      const mat = this.registerMat(
        new THREE.MeshPhysicalMaterial({
          map: this.registerTex(new THREE.CanvasTexture(winA), true, 2, 4),
          emissive: new THREE.Color(0xffffff),
          emissiveMap: this.registerTex(new THREE.CanvasTexture(winE), true, 2, 4),
          emissiveIntensity: 0.22,
          roughnessMap: this.registerTex(new THREE.CanvasTexture(winR), false, 2, 4),
          roughness: 0.3,
          metalness: 0.68,
          clearcoat: isSoftwareGl ? 0 : 0.28,
          envMapIntensity: 0.65,
        }),
      );
      this.skyscraperGlassMats.push(mat);
    }

    // Classic Manhattan Brick Apartment / Tower Facade
    const [brA, brACtx] = this.createCanvas(512, 512);
    const [brE, brECtx] = this.createCanvas(512, 512);
    brACtx.fillStyle = '#5c3a32';
    brACtx.fillRect(0, 0, 512, 512);
    brECtx.fillStyle = '#000000';
    brECtx.fillRect(0, 0, 512, 512);
    for (let r = 0; r < 12; r++) {
      for (let c = 0; c < 8; c++) {
        const x = c * 64 + 10;
        const y = r * 42 + 7;
        const lit = Math.random() > 0.48;
        brACtx.fillStyle = lit ? '#7c6f5b' : '#1b1d24';
        brACtx.fillRect(x, y, 42, 28);
        if (lit) {
          brECtx.fillStyle = '#fde68a';
          brECtx.globalAlpha = 0.65;
          brECtx.fillRect(x, y, 42, 28);
          brECtx.globalAlpha = 1;
        }
      }
    }
    this.nycBrickMat = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: this.registerTex(new THREE.CanvasTexture(brA), true, 2, 3),
        emissive: new THREE.Color(0xffffff),
        emissiveMap: this.registerTex(new THREE.CanvasTexture(brE), true, 2, 3),
        emissiveIntensity: 0.55,
        roughness: 0.78,
        metalness: 0.12,
      }),
    );

    this.concreteWallMat = this.registerMat(
      new THREE.MeshStandardMaterial({
        color: 0x4b5563,
        roughness: 0.86,
        metalness: 0.12,
      }),
    );

    const containerColors = [0xb91c1c, 0x1d4ed8, 0x047857, 0xd97706];
    const [corrC, corrCtx] = this.createCanvas(256, 256);
    corrCtx.fillStyle = 'rgb(128,128,255)';
    corrCtx.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 16) {
      corrCtx.fillStyle = 'rgb(180,128,255)';
      corrCtx.fillRect(x, 0, 8, 256);
      corrCtx.fillStyle = 'rgb(76,128,255)';
      corrCtx.fillRect(x + 8, 0, 8, 256);
    }
    const corrNormal = this.registerTex(new THREE.CanvasTexture(corrC), false, 4, 2);
    for (const col of containerColors) {
      this.containerMats.push(
        this.registerMat(
          new THREE.MeshStandardMaterial({
            color: col,
            normalMap: corrNormal,
            normalScale: new THREE.Vector2(0.8, 0.8),
            roughness: 0.52,
            metalness: 0.58,
          }),
        ),
      );
    }

    // Coastal Ocean Water with procedural wave normal map
    const [wC, wCtx] = this.createCanvas(256, 256);
    const wImg = wCtx.createImageData(256, 256);
    for (let y = 0; y < 256; y++) {
      for (let x = 0; x < 256; x++) {
        const u = (x / 256) * Math.PI * 2;
        const v = (y / 256) * Math.PI * 2;
        const nx = Math.sin(u * 4 + Math.cos(v * 3)) * 0.25 + Math.cos(u * 9 - v * 5) * 0.15;
        const ny = Math.cos(v * 4 + Math.sin(u * 3)) * 0.25 + Math.sin(v * 8 + u * 4) * 0.15;
        const idx = (y * 256 + x) * 4;
        wImg.data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
        wImg.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
        wImg.data[idx + 2] = 248;
        wImg.data[idx + 3] = 255;
      }
    }
    wCtx.putImageData(wImg, 0, 0);
    this.waterNormTex = this.registerTex(new THREE.CanvasTexture(wC), false, 36, 36) as THREE.CanvasTexture;

    this.waterMat = this.registerMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x0e4d7a,
        normalMap: this.waterNormTex,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughness: 0.16,
        metalness: 0.22,
        clearcoat: isSoftwareGl ? 0 : 0.45,
        clearcoatRoughness: 0.14,
        envMapIntensity: 0.75,
      }),
    );

    this.coinMat = this.registerMat(
      new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xd97706,
        emissiveIntensity: 0.5,
        metalness: 0.88,
        roughness: 0.22,
        envMapIntensity: 0.8,
      }),
    );

    this.iceMat = this.registerMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x7dd3fc,
        emissive: 0x0284c7,
        emissiveIntensity: 0.35,
        roughness: 0.14,
        metalness: 0.1,
        transparent: true,
        opacity: 0.72,
        clearcoat: isSoftwareGl ? 0 : 0.5,
      }),
    );
  }

  private streamHighDefPbrTextures(): void {
    const loader = new THREE.TextureLoader();
    const apply = (
      url: string,
      isColor: boolean,
      repeatX: number,
      repeatY: number,
      onReady: (tex: THREE.Texture) => void,
    ) => {
      loader.load(
        url,
        (tex) => {
          if (this.disposed) {
            tex.dispose();
            return;
          }
          this.registerTex(tex, isColor, repeatX, repeatY);
          onReady(tex);
        },
        undefined,
        () => {
          // Retain immediate procedural canvas fallback if interrupted
        },
      );
    };

    apply('/assets/textures/hero_armor_normal_2k.png', false, 2, 2, (tex) => {
      this.heroArmorMat.normalMap = tex;
      this.heroArmorMat.needsUpdate = true;
    });
    apply('/assets/textures/hero_carbon_albedo_2k.png', true, 6, 6, (tex) => {
      this.heroSuitMat.map = tex;
      this.heroSuitMat.needsUpdate = true;
    });
    apply('/assets/textures/asphalt_albedo_2k.png', true, 1, 24, (tex) => {
      this.asphaltMat.map = tex;
      this.asphaltMat.needsUpdate = true;
      const ew = tex.clone();
      ew.colorSpace = THREE.SRGBColorSpace;
      ew.wrapS = THREE.RepeatWrapping;
      ew.wrapT = THREE.RepeatWrapping;
      ew.repeat.set(1, 28);
      ew.center.set(0.5, 0.5);
      ew.rotation = Math.PI / 2;
      ew.anisotropy = this.anisotropy;
      ew.needsUpdate = true;
      this.textures.push(ew);
      this.asphaltEWMat.map = ew;
      this.asphaltEWMat.needsUpdate = true;
    });
    apply('/assets/textures/asphalt_normal_1k.png', false, 8, 96, (tex) => {
      this.asphaltMat.normalMap = tex;
      this.asphaltEWMat.normalMap = tex;
      this.asphaltMat.needsUpdate = true;
      this.asphaltEWMat.needsUpdate = true;
    });
    apply('/assets/textures/sidewalk_albedo_2k.png', true, 24, 24, (tex) => {
      this.sidewalkMat.map = tex;
      this.sidewalkMat.needsUpdate = true;
    });
    apply('/assets/textures/sidewalk_normal_1k.png', false, 24, 24, (tex) => {
      this.sidewalkMat.normalMap = tex;
      this.sidewalkMat.normalScale.set(0.32, 0.32);
      this.sidewalkMat.needsUpdate = true;
    });
    apply('/assets/textures/plaza_stone_albedo_2k.png', true, 6, 6, (tex) => {
      this.plazaTileMat.map = tex;
      this.plazaTileMat.needsUpdate = true;
    });
    apply('/assets/textures/grass_albedo_1k.png', true, 14, 14, (tex) => {
      this.grassMat.map = tex;
      this.grassMat.needsUpdate = true;
    });
    apply('/assets/textures/sand_albedo_1k.png', true, 16, 8, (tex) => {
      this.sandMat.map = tex;
      this.sandMat.needsUpdate = true;
    });
    apply('/assets/textures/water_normal_1k.png', false, 36, 36, (tex) => {
      this.waterNormTex = tex;
      this.waterMat.normalMap = tex;
      this.waterMat.needsUpdate = true;
    });
    apply('/assets/textures/skyscraper_glass_albedo_2k.png', true, 2, 4, (tex) => {
      for (const m of this.skyscraperGlassMats) {
        m.map = tex;
        m.needsUpdate = true;
      }
    });
    apply('/assets/textures/skyscraper_glass_emissive_2k.png', true, 2, 4, (tex) => {
      for (const m of this.skyscraperGlassMats) {
        m.emissiveMap = tex;
        m.needsUpdate = true;
      }
    });
    apply('/assets/textures/skyscraper_glass_roughness_2k.png', false, 2, 4, (tex) => {
      for (const m of this.skyscraperGlassMats) {
        m.roughnessMap = tex;
        m.needsUpdate = true;
      }
    });
    apply('/assets/textures/nyc_brick_albedo_2k.png', true, 2, 3, (tex) => {
      this.nycBrickMat.map = tex;
      this.nycBrickMat.needsUpdate = true;
    });
    apply('/assets/textures/nyc_brick_emissive_2k.png', true, 2, 3, (tex) => {
      this.nycBrickMat.emissiveMap = tex;
      this.nycBrickMat.needsUpdate = true;
    });
  }

  public updateOcean(dt: number): void {
    if (this.waterNormTex) {
      this.waterNormTex.offset.x = (this.waterNormTex.offset.x + dt * 0.032) % 1;
      this.waterNormTex.offset.y = (this.waterNormTex.offset.y + dt * 0.018) % 1;
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.textures.forEach((t) => t.dispose());
    this.materials.forEach((m) => m.dispose());
    this.textures = [];
    this.materials = [];
  }
}
