import * as THREE from 'three';
import { BaseType, CupState, FlavorType, GarnishType, MixType } from '../data/recipes';
import { ActionCamera } from './ActionCamera';
import { TextureRegistry } from './TextureRegistry';

export const STATION_X = [-5.0, -2.5, 0.0, 2.5, 5.0] as const;

export type BaristaAnim = 'idle' | 'scoop' | 'cheer' | 'panic';

export type PourStreamKind =
  | 'lemonade'
  | 'milkshake'
  | 'coffee'
  | 'chocolate'
  | 'caramel'
  | 'cherry'
  | 'strawberry'
  | 'strawberry_puree';

export interface RenderCupEntry {
  cup: CupState;
  x: number;
  y: number;
  z: number;
  squashY: number;
  squashXZ: number;
  rotY: number;
  reaction: 'happy' | 'dizzy' | null;
  reactionAlpha: number;
  matchedRecipeId?: string | null;
}

export interface SceneRenderState {
  activeCup: RenderCupEntry | null;
  extraCups: readonly RenderCupEntry[];
  activeStation: number;
  baristaId: string;
  baristaX: number;
  baristaAnim: BaristaAnim;
  baristaAnimPhase: number;
  beltScrollOffset: number;
  machineBounce: readonly number[];
  nozzlePreviewFlavor: FlavorType | null;
  coopRange: [number, number] | null;
  punchGlow: number;
  pourStreamKind: PourStreamKind | null;
  pourStreamTimer: number;
  pourStreamX: number;
}

export interface DebugStats {
  fps: number;
  drawCalls: number;
  triangles: number;
  dpr: number;
  activeParticles: number;
  opaqueInstances: number;
  glassInstances: number;
}

export type ParticleKind =
  | 'pt_ice'
  | 'pt_boba_cherry'
  | 'pt_boba_strawberry'
  | 'pt_syrup_choco'
  | 'pt_syrup_caramel'
  | 'pt_fizz'
  | 'pt_cream'
  | 'pt_oreo'
  | 'pt_speculoos'
  | 'pt_shortcake'
  | 'pt_star_gold'
  | 'pt_star_pink'
  | 'pt_sweat';

interface ParticleSlot {
  active: boolean;
  tileId: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  size: number;
  life: number;
  maxLife: number;
  settleY: number;
}

const MAX_OPAQUE_INSTANCES = 320;
const MAX_GLASS_INSTANCES = 420;
const MAX_BILLBOARD_INSTANCES = 320;
const PARTICLE_POOL_SIZE = 256;
const CUP_H = 1.24;

const STACK_VERT = `
attribute vec4 aUvRect;
attribute vec4 aTint;
attribute vec2 aClip;
varying vec2 vUv;
varying vec2 vLocalUv;
varying vec4 vTint;
varying vec2 vClip;
void main() {
  vUv = aUvRect.xy + uv * aUvRect.zw;
  vLocalUv = uv;
  vTint = aTint;
  vClip = aClip;
  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const OPAQUE_FRAG = `
uniform sampler2D uMap;
varying vec2 vUv;
varying vec2 vLocalUv;
varying vec4 vTint;
varying vec2 vClip;
void main() {
  if (vLocalUv.y < vClip.x || vLocalUv.y > vClip.y) discard;
  vec4 texel = texture2D(uMap, vUv);
  if (texel.a < 0.45) discard;
  gl_FragColor = vec4(texel.rgb * vTint.rgb, 1.0);
}
`;

const ALPHA_FRAG = `
uniform sampler2D uMap;
varying vec2 vUv;
varying vec2 vLocalUv;
varying vec4 vTint;
varying vec2 vClip;
void main() {
  if (vLocalUv.y < vClip.x || vLocalUv.y > vClip.y) discard;
  vec4 texel = texture2D(uMap, vUv);
  float alpha = texel.a * vTint.a;
  if (alpha < 0.015) discard;
  gl_FragColor = vec4(texel.rgb * vTint.rgb, alpha);
}
`;

const MACHINE_IDS = [
  'machine_cup_ice',
  'machine_base',
  'machine_boba',
  'machine_mix',
  'machine_topping'
] as const;

export class SpriteStackRenderer {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly cameraCtrl: ActionCamera;
  public readonly dpr: number;

  private readonly registry: TextureRegistry;

  private readonly opaqueMesh: THREE.InstancedMesh;
  private readonly opaqueUvData = new Float32Array(MAX_OPAQUE_INSTANCES * 4);
  private readonly opaqueTintData = new Float32Array(MAX_OPAQUE_INSTANCES * 4);
  private readonly opaqueClipData = new Float32Array(MAX_OPAQUE_INSTANCES * 2);
  private readonly opaqueUvAttr: THREE.InstancedBufferAttribute;
  private readonly opaqueTintAttr: THREE.InstancedBufferAttribute;
  private readonly opaqueClipAttr: THREE.InstancedBufferAttribute;
  private opaqueCount = 0;

  private readonly glassMesh: THREE.InstancedMesh;
  private readonly glassUvData = new Float32Array(MAX_GLASS_INSTANCES * 4);
  private readonly glassTintData = new Float32Array(MAX_GLASS_INSTANCES * 4);
  private readonly glassClipData = new Float32Array(MAX_GLASS_INSTANCES * 2);
  private readonly glassUvAttr: THREE.InstancedBufferAttribute;
  private readonly glassTintAttr: THREE.InstancedBufferAttribute;
  private readonly glassClipAttr: THREE.InstancedBufferAttribute;
  private glassCount = 0;

  private readonly billboardMesh: THREE.InstancedMesh;
  private readonly billboardUvData = new Float32Array(MAX_BILLBOARD_INSTANCES * 4);
  private readonly billboardTintData = new Float32Array(MAX_BILLBOARD_INSTANCES * 4);
  private readonly billboardClipData = new Float32Array(MAX_BILLBOARD_INSTANCES * 2);
  private readonly billboardUvAttr: THREE.InstancedBufferAttribute;
  private readonly billboardTintAttr: THREE.InstancedBufferAttribute;
  private readonly billboardClipAttr: THREE.InstancedBufferAttribute;
  private billboardCount = 0;

  private readonly glowMesh: THREE.InstancedMesh;
  private readonly shadowMesh: THREE.InstancedMesh;
  private readonly beltMaterial: THREE.MeshBasicMaterial;
  private readonly backdropMesh: THREE.Mesh;

  private readonly particles: ParticleSlot[] = [];
  private particleCursor = 0;
  private activeParticleCount = 0;

  private readonly scratchPos = new THREE.Vector3();
  private readonly scratchScale = new THREE.Vector3();
  private readonly scratchQuat = new THREE.Quaternion();
  private readonly scratchEuler = new THREE.Euler();
  private readonly scratchMat = new THREE.Matrix4();
  private readonly scratchColor = new THREE.Color();

  private elapsedSec = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private measuredFps = 60;
  private sweatCooldown = 0;

  constructor(canvas: HTMLCanvasElement, registry: TextureRegistry) {
    this.registry = registry;

    const nav = navigator as Navigator & { deviceMemory?: number };
    const maxDpr = nav.deviceMemory && nav.deviceMemory <= 2 ? 1.0 : 1.5;
    this.dpr = Math.min(window.devicePixelRatio || 1, maxDpr);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
      alpha: false
    });
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.shadowMap.enabled = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#D38BA6');

    const aspect =
      canvas.clientWidth && canvas.clientHeight
        ? canvas.clientWidth / canvas.clientHeight
        : 1.36;
    this.cameraCtrl = new ActionCamera(aspect);

    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particles.push({
        active: false,
        tileId: 0,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        gravity: 9.8,
        size: 0.25,
        life: 0,
        maxLife: 1,
        settleY: -99
      });
    }

    const { backdropMesh, beltMaterial } = this.buildCafeEnvironment();
    this.backdropMesh = backdropMesh;
    this.beltMaterial = beltMaterial;

    // 1. Soft Contact Shadows under cups and counter baristas
    const shadowGeo = new THREE.PlaneGeometry(1, 1);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: registry.env.shadowSpriteTex,
      transparent: true,
      depthWrite: false
    });
    this.shadowMesh = new THREE.InstancedMesh(shadowGeo, shadowMat, 20);
    this.shadowMesh.frustumCulled = false;
    this.shadowMesh.renderOrder = 0;
    this.scene.add(this.shadowMesh);

    // 2. Additive Glow Sprites (neon pulse + active station highlight)
    const glowMat = new THREE.MeshBasicMaterial({
      map: registry.env.glowSpriteTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    this.glowMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), glowMat, 16);
    this.glowMesh.frustumCulled = false;
    this.glowMesh.renderOrder = 3;
    this.glowMesh.setColorAt(0, this.scratchColor.setHex(0xffffff));
    this.scene.add(this.glowMesh);

    // 3. Opaque Cutouts & Pour Streams
    const stackGeo = new THREE.PlaneGeometry(1, 1);
    this.opaqueUvAttr = new THREE.InstancedBufferAttribute(this.opaqueUvData, 4);
    this.opaqueTintAttr = new THREE.InstancedBufferAttribute(this.opaqueTintData, 4);
    this.opaqueClipAttr = new THREE.InstancedBufferAttribute(this.opaqueClipData, 2);
    this.opaqueUvAttr.setUsage(THREE.DynamicDrawUsage);
    this.opaqueTintAttr.setUsage(THREE.DynamicDrawUsage);
    this.opaqueClipAttr.setUsage(THREE.DynamicDrawUsage);
    stackGeo.setAttribute('aUvRect', this.opaqueUvAttr);
    stackGeo.setAttribute('aTint', this.opaqueTintAttr);
    stackGeo.setAttribute('aClip', this.opaqueClipAttr);

    const opaqueMat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: registry.atlasTexture } },
      vertexShader: STACK_VERT,
      fragmentShader: OPAQUE_FRAG,
      side: THREE.DoubleSide
    });
    this.opaqueMesh = new THREE.InstancedMesh(
      stackGeo,
      opaqueMat,
      MAX_OPAQUE_INSTANCES
    );
    this.opaqueMesh.frustumCulled = false;
    this.opaqueMesh.renderOrder = 1;
    this.scene.add(this.opaqueMesh);

    // 4. Crisp Alpha Layered Sprites (Baristas, Machines, Glass Cups, Finished Drinks, Garnishes)
    const glassGeo = stackGeo.clone();
    this.glassUvAttr = new THREE.InstancedBufferAttribute(this.glassUvData, 4);
    this.glassTintAttr = new THREE.InstancedBufferAttribute(this.glassTintData, 4);
    this.glassClipAttr = new THREE.InstancedBufferAttribute(this.glassClipData, 2);
    this.glassUvAttr.setUsage(THREE.DynamicDrawUsage);
    this.glassTintAttr.setUsage(THREE.DynamicDrawUsage);
    this.glassClipAttr.setUsage(THREE.DynamicDrawUsage);
    glassGeo.setAttribute('aUvRect', this.glassUvAttr);
    glassGeo.setAttribute('aTint', this.glassTintAttr);
    glassGeo.setAttribute('aClip', this.glassClipAttr);

    const glassMat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: registry.atlasTexture } },
      vertexShader: STACK_VERT,
      fragmentShader: ALPHA_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    this.glassMesh = new THREE.InstancedMesh(glassGeo, glassMat, MAX_GLASS_INSTANCES);
    this.glassMesh.frustumCulled = false;
    this.glassMesh.renderOrder = 2;
    this.scene.add(this.glassMesh);

    // 5. Billboard Particles & Happy/Dizzy Badges
    const billGeo = stackGeo.clone();
    this.billboardUvAttr = new THREE.InstancedBufferAttribute(this.billboardUvData, 4);
    this.billboardTintAttr = new THREE.InstancedBufferAttribute(
      this.billboardTintData,
      4
    );
    this.billboardClipAttr = new THREE.InstancedBufferAttribute(
      this.billboardClipData,
      2
    );
    this.billboardUvAttr.setUsage(THREE.DynamicDrawUsage);
    this.billboardTintAttr.setUsage(THREE.DynamicDrawUsage);
    this.billboardClipAttr.setUsage(THREE.DynamicDrawUsage);
    billGeo.setAttribute('aUvRect', this.billboardUvAttr);
    billGeo.setAttribute('aTint', this.billboardTintAttr);
    billGeo.setAttribute('aClip', this.billboardClipAttr);

    const billMat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: registry.atlasTexture } },
      vertexShader: STACK_VERT,
      fragmentShader: ALPHA_FRAG,
      transparent: true,
      depthWrite: false
    });
    this.billboardMesh = new THREE.InstancedMesh(
      billGeo,
      billMat,
      MAX_BILLBOARD_INSTANCES
    );
    this.billboardMesh.frustumCulled = false;
    this.billboardMesh.renderOrder = 4;
    this.scene.add(this.billboardMesh);
  }

  private buildCafeEnvironment(): {
    backdropMesh: THREE.Mesh;
    beltMaterial: THREE.MeshBasicMaterial;
  } {
    const env = this.registry.env;

    // 1. Hand-painted studio café upper wall (soffit, downlights, tiles, KWENCH neon sign)
    const backdropMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(19.2, 5.2),
      new THREE.MeshBasicMaterial({ map: env.wallTex })
    );
    backdropMesh.position.set(0, 2.25, -2.05);
    this.scene.add(backdropMesh);

    // 2. Overhead brushed-brass rail pipe suspending all 5 Comfy Cakes carousels
    const rail = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, 15.6, 10),
      new THREE.MeshBasicMaterial({ color: '#E6BA73' })
    );
    rail.rotation.z = Math.PI / 2;
    rail.position.set(0, 2.94, 0.34);
    this.scene.add(rail);

    // 3. Painted honey-teak café countertop slab (top face at y=0.135, back edge z=-0.575..+1.275)
    const teakTop = new THREE.Mesh(
      new THREE.PlaneGeometry(17.8, 1.85),
      new THREE.MeshBasicMaterial({ map: env.teakTopTex })
    );
    teakTop.rotation.x = -Math.PI / 2;
    teakTop.position.set(0, 0.135, 0.35);
    this.scene.add(teakTop);

    // 4. Painted beveled honey-teak front counter lip
    const teakLip = new THREE.Mesh(
      new THREE.PlaneGeometry(17.8, 0.24),
      new THREE.MeshBasicMaterial({ map: env.teakEdgeTex })
    );
    teakLip.position.set(0, 0.015, 1.275);
    this.scene.add(teakLip);

    // 5. Painted fluted blush-pink scalloped counter front
    const pinkFront = new THREE.Mesh(
      new THREE.PlaneGeometry(18.0, 2.2),
      new THREE.MeshBasicMaterial({ map: env.pinkFrontTex })
    );
    pinkFront.position.set(0, -1.2, 1.275);
    this.scene.add(pinkFront);

    // 6. High-contrast conveyor belt track resting cleanly atop painted honey-teak
    const beltMaterial = new THREE.MeshBasicMaterial({ map: env.beltTex });
    const belt = new THREE.Mesh(new THREE.PlaneGeometry(15.6, 0.92), beltMaterial);
    belt.rotation.x = -Math.PI / 2;
    belt.position.set(0, 0.145, 0.56);
    this.scene.add(belt);

    return { backdropMesh, beltMaterial };
  }

  public resize(width: number, height: number): void {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    this.renderer.setSize(w, h, false);
    this.cameraCtrl.setAspect(w / h);
  }

  public spawnBurst(
    kind: ParticleKind,
    x: number,
    y: number,
    z: number,
    count: number,
    spread = 0.75,
    upSpeed = 2.4,
    settleY = 0.22
  ): void {
    const tileId = this.registry.getFrameId(kind);
    for (let i = 0; i < count; i++) {
      const slot = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % PARTICLE_POOL_SIZE;
      slot.active = true;
      slot.tileId = tileId;
      slot.x = x + (Math.random() - 0.5) * 0.34;
      slot.y = y + (Math.random() - 0.5) * 0.16;
      slot.z = z + (Math.random() - 0.5) * 0.24;
      const angle = Math.random() * Math.PI * 2;
      const speed = (0.35 + Math.random() * 0.85) * spread;
      slot.vx = Math.cos(angle) * speed;
      slot.vy = upSpeed * (0.65 + Math.random() * 0.65);
      slot.vz = Math.sin(angle) * speed * 0.4;
      slot.gravity =
        kind === 'pt_fizz' || kind === 'pt_star_gold' || kind === 'pt_star_pink'
          ? -1.4
          : 7.5;
      slot.size =
        kind === 'pt_fizz' ? 0.14 : kind.startsWith('pt_star') ? 0.28 : 0.21;
      slot.life = 0;
      slot.maxLife = 0.45 + Math.random() * 0.3;
      slot.settleY = settleY;
    }
  }

  public getDebugStats(): DebugStats {
    return {
      fps: Math.round(this.measuredFps),
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      dpr: this.dpr,
      activeParticles: this.activeParticleCount,
      opaqueInstances: this.opaqueCount,
      glassInstances: this.glassCount
    };
  }

  public render(dt: number, state: SceneRenderState): void {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    this.elapsedSec += safeDt;

    this.fpsAccum += safeDt;
    this.fpsFrames++;
    if (this.fpsAccum >= 0.4) {
      this.measuredFps = this.fpsFrames / this.fpsAccum;
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    this.cameraCtrl.update(safeDt, this.elapsedSec);

    // Subtle parallax on studio café wall so neon KWENCH sign stays framed naturally
    this.backdropMesh.position.x = this.cameraCtrl.camera.position.x * 0.3;

    if (this.beltMaterial.map) {
      this.beltMaterial.map.offset.x = -(state.beltScrollOffset * 0.38) % 1;
    }

    if (state.baristaAnim === 'panic') {
      this.sweatCooldown -= safeDt;
      if (this.sweatCooldown <= 0) {
        this.sweatCooldown = 0.38;
        this.spawnBurst(
          'pt_sweat',
          state.baristaX + (Math.random() > 0.5 ? 0.42 : -0.42),
          1.55,
          -0.75,
          1,
          1.3,
          1.5,
          0.3
        );
      }
    }

    this.updateParticles(safeDt);

    this.opaqueCount = 0;
    this.glassCount = 0;
    this.billboardCount = 0;

    this.updateShadowsAndGlows(state);

    // 5 Pure Overhead Hanging Boutique Carousels
    for (let i = 0; i < 5; i++) {
      const mx = STATION_X[i];
      const bounce = state.machineBounce[i] ?? 0;
      const frame = this.registry.getFrame(MACHINE_IDS[i]);
      const mh = 1.4 * (1 + bounce * 0.045);
      const mw = mh * frame.aspect;
      const dropY = 2.26 - bounce * 0.1;
      let dim = 1.0;
      if (state.coopRange) {
        const [minS, maxS] = state.coopRange;
        if (i < minS || i > maxS) dim = 0.65;
      }
      this.pushCutout25D(frame.id, mx, dropY, 0.34, mw, mh, dim, dim, dim, 1.0);
    }

    // Station 3 nozzle preview droplet right under Boba carousel chute
    const previewFlavor = state.nozzlePreviewFlavor ?? 'cherry';
    const previewKey =
      previewFlavor === 'cherry'
        ? 'pt_boba_cherry'
        : previewFlavor === 'strawberry'
          ? 'pt_boba_strawberry'
          : previewFlavor === 'strawberry_puree'
            ? 'pt_shortcake'
            : previewFlavor === 'chocolate'
              ? 'pt_syrup_choco'
              : 'pt_syrup_caramel';
    const nozzleBob = Math.sin(this.elapsedSec * 4.2) * 0.024;
    this.pushBillboard(
      this.registry.getFrameId(previewKey),
      STATION_X[2],
      1.52 + nozzleBob,
      0.44,
      0.19,
      0.19,
      1,
      1,
      1,
      0.96
    );

    // Pour stream descending from overhead dispenser nozzle into the cup
    if (state.pourStreamTimer > 0 && state.pourStreamKind) {
      this.pushPourStream(state.pourStreamKind, state.pourStreamX, state.pourStreamTimer);
    }

    // Kwench Crew Barista behind the teak counter
    this.pushBarista(state);

    // Active Cup & any sliding/exiting cups
    if (state.activeCup) {
      this.pushCup(state.activeCup);
    }
    for (let i = 0; i < state.extraCups.length; i++) {
      this.pushCup(state.extraCups[i]);
    }

    this.pushParticlesToBillboards();

    // Flush GPU instance buffers
    this.opaqueMesh.count = this.opaqueCount;
    this.opaqueMesh.instanceMatrix.needsUpdate = true;
    this.opaqueUvAttr.needsUpdate = true;
    this.opaqueTintAttr.needsUpdate = true;
    this.opaqueClipAttr.needsUpdate = true;

    this.glassMesh.count = this.glassCount;
    this.glassMesh.instanceMatrix.needsUpdate = true;
    this.glassUvAttr.needsUpdate = true;
    this.glassTintAttr.needsUpdate = true;
    this.glassClipAttr.needsUpdate = true;

    this.billboardMesh.count = this.billboardCount;
    this.billboardMesh.instanceMatrix.needsUpdate = true;
    this.billboardUvAttr.needsUpdate = true;
    this.billboardTintAttr.needsUpdate = true;
    this.billboardClipAttr.needsUpdate = true;

    this.renderer.render(this.scene, this.cameraCtrl.camera);
  }

  private pushCutout25D(
    frameId: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    r: number,
    g: number,
    b: number,
    alpha: number
  ): void {
    // 2.5D warm-berry cardstock bevel extrusion + crisp front painted card
    this.pushGlassQuad(frameId, x + 0.025, y - 0.022, z - 0.032, w, h, 0.38, 0.16, 0.24, alpha * 0.85);
    this.pushGlassQuad(frameId, x, y, z, w, h, r, g, b, alpha);
  }

  private pushPourStream(kind: PourStreamKind, x: number, timer: number): void {
    const tileId = this.registry.getFrameId(`stream_${kind}`);
    const progress = Math.min(1, timer / 0.42);
    const pulseW =
      (0.24 + Math.sin(this.elapsedSec * 28) * 0.025) * Math.min(1, progress * 2.2);
    const clipMin = timer < 0.14 ? 1 - timer / 0.14 : 0;
    this.pushOpaqueQuad(tileId, x, 1.08, 0.44, pulseW, 0.96, 1, 1, 1, clipMin, 1);
  }

  private updateParticles(dt: number): void {
    let activeCount = 0;
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        continue;
      }
      activeCount++;
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < p.settleY && p.gravity > 0) {
        p.y = p.settleY;
        p.vy *= -0.32;
        p.vx *= 0.65;
        p.vz *= 0.65;
      }
    }
    this.activeParticleCount = activeCount;
  }

  private updateShadowsAndGlows(state: SceneRenderState): void {
    let sCount = 0;
    const addShadow = (x: number, z: number, sx: number, sz: number) => {
      if (sCount >= 20) return;
      this.scratchPos.set(x, 0.15, z);
      this.scratchScale.set(sx, 1, sz);
      this.scratchQuat.identity();
      this.scratchMat.compose(this.scratchPos, this.scratchQuat, this.scratchScale);
      this.shadowMesh.setMatrixAt(sCount++, this.scratchMat);
    };

    if (state.activeCup) {
      addShadow(state.activeCup.x, state.activeCup.z + 0.08, 1.05, 0.55);
    }
    for (let i = 0; i < state.extraCups.length; i++) {
      addShadow(state.extraCups[i].x, state.extraCups[i].z + 0.08, 1.0, 0.5);
    }
    this.shadowMesh.count = sCount;
    this.shadowMesh.instanceMatrix.needsUpdate = true;

    let gCount = 0;
    const camQuat = this.cameraCtrl.camera.quaternion;
    const addGlow = (
      x: number,
      y: number,
      z: number,
      sx: number,
      sy: number,
      hex: string,
      intensity: number,
      flat = false
    ) => {
      if (gCount >= 16) return;
      this.scratchPos.set(x, y, z);
      this.scratchScale.set(sx, sy, 1);
      if (flat) {
        this.scratchEuler.set(-Math.PI / 2, 0, 0);
        this.scratchQuat.setFromEuler(this.scratchEuler);
      } else {
        this.scratchQuat.copy(camQuat);
      }
      this.scratchMat.compose(this.scratchPos, this.scratchQuat, this.scratchScale);
      this.glowMesh.setMatrixAt(gCount, this.scratchMat);
      this.scratchColor.set(hex).multiplyScalar(intensity);
      this.glowMesh.setColorAt(gCount, this.scratchColor);
      gCount++;
    };

    // Soft additive pulse in sync with painted KWENCH neon sign + active pour flash
    const neonPulse =
      0.16 + Math.sin(this.elapsedSec * 2.4) * 0.04 + state.punchGlow * 0.18;
    addGlow(this.backdropMesh.position.x, 2.46, -1.96, 4.8, 1.8, '#FF4DA6', neonPulse, false);

    if (state.activeCup) {
      addGlow(
        state.activeCup.x,
        0.154,
        0.56,
        1.45 + state.punchGlow * 0.42,
        0.96 + state.punchGlow * 0.28,
        '#FF9EC8',
        0.32 + state.punchGlow * 0.32,
        true
      );
    }

    this.glowMesh.count = gCount;
    this.glowMesh.instanceMatrix.needsUpdate = true;
    if (this.glowMesh.instanceColor) {
      this.glowMesh.instanceColor.needsUpdate = true;
    }
  }

  private pushBarista(state: SceneRenderState): void {
    const t = this.elapsedSec;
    let bobY = Math.sin(t * 3.4) * 0.02;
    let offsetX = 0;

    if (state.baristaAnim === 'scoop') {
      const s = Math.sin(state.baristaAnimPhase * Math.PI);
      bobY = s * 0.065;
    } else if (state.baristaAnim === 'cheer') {
      bobY = Math.abs(Math.sin(t * 10.5)) * 0.13;
    } else if (state.baristaAnim === 'panic') {
      bobY = Math.abs(Math.sin(t * 15.0)) * 0.055;
      offsetX = Math.sin(t * 34.0) * 0.035;
    }

    const frame = this.registry.getFrame(`crew_${state.baristaId}`);
    const bh = 1.66;
    const bw = bh * frame.aspect;
    const bx = state.baristaX + offsetX;
    // Tuck waist below -0.05 at z=-0.86 so teak counter (top y=0.135, back z=-0.575) naturally frames her waist-up
    const by = -0.05 + bh * 0.5 + Math.max(0, bobY);
    const bz = -0.86;

    this.pushCutout25D(frame.id, bx, by, bz, bw, bh, 1, 1, 1, 1.0);
  }

  private pushCup(entry: RenderCupEntry): void {
    const cup = entry.cup;
    if (!cup.cupType) return;

    const baseY = entry.y + 0.15;
    const cz = entry.z + 0.08;

    // Showcase or Completed Drink -> Pop smoothly into the bespoke studio Menu illustration!
    if (entry.matchedRecipeId) {
      const f = this.registry.getFrame(`drink_${entry.matchedRecipeId}`);
      const dw = CUP_H * f.cupRatioW * entry.squashXZ;
      const dh = CUP_H * f.cupRatioH * entry.squashY;
      const dy = baseY + dh * 0.5;
      this.pushGlassQuad(f.id, entry.x, dy, cz + 0.04, dw, dh, 1, 1, 1, 1.0);
      this.pushReactionBadge(entry, baseY + dh + 0.26, cz + 0.2);
      return;
    }

    // Modular In-Progress Assembly inside the clear/frosted cup!
    const cupFrame = this.registry.getFrame(
      cup.cupType === 'frosted' ? 'cup_frosted' : 'cup_clear'
    );
    const cw = CUP_H * cupFrame.cupRatioW * entry.squashXZ;
    const ch = CUP_H * cupFrame.cupRatioH * entry.squashY;
    const cy = baseY + ch * 0.5;

    // 1. Back subtle cup tint shell (frosted cup uses rich matte pink back wall so clear vs frosted is unmistakable)
    const backOpacity = cup.cupType === 'frosted' ? 0.9 : 0.3;
    this.pushGlassQuad(cupFrame.id, entry.x, cy, cz - 0.045, cw, ch, 1, 1, 1, backOpacity);

    // 2. Base liquid fill column (clipped cleanly bottom-to-top during pour!)
    if (cup.base && cup.fillProgress > 0.02) {
      const liqFrame = this.registry.getFrame(`base_${cup.base}`);
      const lw = CUP_H * liqFrame.cupRatioW * entry.squashXZ * 0.96;
      const lh = CUP_H * liqFrame.cupRatioH * entry.squashY * 0.94;
      const ly = baseY + 0.055 * ch + lh * 0.5;
      const tint = this.getBlendedBaseTint(cup.base, cup.flavor, cup.mix, cup.mixProgress);
      this.pushGlassQuadClipped(
        liqFrame.id,
        entry.x,
        ly,
        cz - 0.025,
        lw,
        lh,
        tint[0],
        tint[1],
        tint[2],
        0.95,
        0,
        cup.fillProgress
      );
    }

    // 3. Crisp submerged Ice cubes (rendered behind boba/syrup ribbons so pearls & caramel pop vividly)
    if (cup.hasIce) {
      const iceFrame = this.registry.getFrame('ice');
      const bob = Math.sin(this.elapsedSec * 3.2 + entry.x) * 0.012;
      const iw = CUP_H * iceFrame.cupRatioW * entry.squashXZ * 0.68;
      const ih = CUP_H * iceFrame.cupRatioH * entry.squashY * 0.56;
      const iy = baseY + (cup.base ? 0.3 : 0.08) * ch + ih * 0.5 + bob;
      this.pushGlassQuad(iceFrame.id, entry.x, iy, cz - 0.005, iw, ih, 1, 1, 1, 0.56);
    }

    // 4. Boba mound / Syrup swirl ribbons vividly in front of ice inside cup
    if (cup.flavor && cup.bobaProgress > 0.02) {
      const f = this.registry.getFrame(`flavor_${cup.flavor}`);
      const isBoba = cup.flavor === 'cherry' || cup.flavor === 'strawberry';
      const fw = CUP_H * f.cupRatioW * entry.squashXZ * (isBoba ? 0.95 : 0.88);
      const fh = CUP_H * f.cupRatioH * entry.squashY * (isBoba ? 0.95 : 0.86);
      const dropY = (1 - cup.bobaProgress) * (isBoba ? 0.3 : 0.22);
      const fy = isBoba
        ? baseY + 0.06 * ch + fh * 0.5 + dropY
        : baseY + 0.1 * ch + fh * 0.5 + dropY;
      this.pushGlassQuad(f.id, entry.x, fy, cz + 0.022, fw, fh, 1, 1, 1, 0.98);
    }

    // 5. Mix shimmer (carbonator fizz / creamy vortex)
    if (cup.mix && cup.mixProgress > 0.1) {
      const fxId = this.registry.getFrameId(
        cup.mix === 'fizz' ? 'fx_fizz' : 'fx_vortex'
      );
      const bobY = cup.mix === 'fizz' ? Math.sin(this.elapsedSec * 7) * 0.02 : 0;
      this.pushGlassQuad(
        fxId,
        entry.x,
        cy + 0.04 * ch + bobY,
        cz + 0.036,
        cw * 0.78,
        ch * 0.74,
        1,
        1,
        1,
        0.78
      );
    }

    // 6. Front crystal glass / frosted shell enclosing all liquid + ice + boba
    const frontOpacity =
      cup.cupType === 'frosted'
        ? !cup.base && !cup.flavor
          ? 0.98
          : 0.44
        : 0.9;
    this.pushGlassQuad(
      cupFrame.id,
      entry.x,
      cy,
      cz + 0.056,
      cw,
      ch,
      1,
      1,
      1,
      frontOpacity
    );

    // 7. Diagonal Candy-Striped Straw poking right of rim
    if (cup.hasStraw && cup.strawProgress > 0.02) {
      const sf = this.registry.getFrame('straw');
      const sw = CUP_H * sf.cupRatioW * entry.squashXZ * 0.84;
      const sh = CUP_H * sf.cupRatioH * entry.squashY * 0.84;
      const dropOffset = (1 - cup.strawProgress) * 0.42;
      this.pushGlassQuad(
        sf.id,
        entry.x + 0.16 * cw,
        baseY + 0.92 * ch + dropOffset,
        cz + 0.064,
        sw,
        sh,
        1,
        1,
        1,
        1.0
      );
    }

    // 8. Garnishes (Lemon wedge tucked inside right rim, Krunch crumbles flat-mounded atop shake rim)
    if (cup.garnish) {
      this.pushGarnish(cup.garnish, entry.x, baseY, cz, cw, ch);
    }

    // 10. Reaction badge above served / failed cup
    this.pushReactionBadge(entry, baseY + 1.38 * ch, cz + 0.2);
  }

  private pushReactionBadge(entry: RenderCupEntry, y: number, z: number): void {
    if (!entry.reaction || entry.reactionAlpha <= 0.01) return;
    const frameId = this.registry.getFrameId(
      entry.reaction === 'happy' ? 'face_happy' : 'face_dizzy'
    );
    const floatUp = (1 - entry.reactionAlpha) * 0.24;
    this.pushBillboard(
      frameId,
      entry.x,
      y + floatUp,
      z,
      0.54,
      0.54,
      1,
      1,
      1,
      Math.min(1, entry.reactionAlpha * 1.5)
    );
  }

  private pushGarnish(
    garnish: GarnishType,
    x: number,
    baseY: number,
    cz: number,
    cw: number,
    ch: number
  ): void {
    const f = this.registry.getFrame(`garnish_${garnish}`);
    if (garnish === 'lemon') {
      const gw = 0.5 * cw;
      const gh = gw / f.aspect;
      // Tuck lemon wedge inside the top-right rim like official Cloudy Sparkling Lemonade
      this.pushGlassQuad(
        f.id,
        x + 0.24 * cw,
        baseY + 0.88 * ch,
        cz + 0.084,
        gw,
        gh,
        1,
        1,
        1,
        1.0
      );
      return;
    }

    // Krunch crumbs sit flat-mounded right atop the shake rim (compensate for hanging drip offset per sprite)
    const gw = 0.92 * cw;
    const gh = gw / f.aspect;
    const rimCenterRatio =
      garnish === 'speculoos' ? 0.75 : garnish === 'oreo' ? 0.835 : 0.91;
    const gy = baseY + rimCenterRatio * ch;
    this.pushGlassQuad(f.id, x, gy, cz + 0.09, gw, gh, 1, 1, 1, 1.0);
  }

  private getBlendedBaseTint(
    base: BaseType,
    flavor: FlavorType | null,
    mix: MixType | null,
    mixProgress: number
  ): [number, number, number] {
    if (mix !== 'blend' || mixProgress <= 0.25 || !flavor) return [1, 1, 1];
    // Krunch shakes and Iced Lattes keep an ivory/milky core framed by thick sauce drips;
    // only strawberry puree gives a subtle pale pink blush to shakes when blended.
    if (base === 'milkshake' && flavor === 'strawberry_puree') {
      return [1.0, 0.86, 0.9];
    }
    return [1, 1, 1];
  }

  private pushParticlesToBillboards(): void {
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      const t = p.life / p.maxLife;
      const alpha = t < 0.7 ? 1 : Math.max(0, (1 - t) / 0.3);
      this.pushBillboard(
        p.tileId,
        p.x,
        p.y,
        p.z,
        p.size,
        p.size,
        1,
        1,
        1,
        alpha
      );
    }
  }

  private pushOpaqueQuad(
    tileIdx: number,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    r: number,
    g: number,
    b: number,
    clipMinY: number,
    clipMaxY: number
  ): void {
    if (this.opaqueCount >= MAX_OPAQUE_INSTANCES) return;
    const i = this.opaqueCount++;
    this.scratchPos.set(x, y, z);
    this.scratchScale.set(sx, sy, 1);
    this.scratchQuat.identity();
    this.scratchMat.compose(this.scratchPos, this.scratchQuat, this.scratchScale);
    this.opaqueMesh.setMatrixAt(i, this.scratchMat);

    const uvSrc = tileIdx * 4;
    const dst = i * 4;
    const uvTable = this.registry.uvTable;
    this.opaqueUvData[dst] = uvTable[uvSrc];
    this.opaqueUvData[dst + 1] = uvTable[uvSrc + 1];
    this.opaqueUvData[dst + 2] = uvTable[uvSrc + 2];
    this.opaqueUvData[dst + 3] = uvTable[uvSrc + 3];

    this.opaqueTintData[dst] = r;
    this.opaqueTintData[dst + 1] = g;
    this.opaqueTintData[dst + 2] = b;
    this.opaqueTintData[dst + 3] = 1;

    const cDst = i * 2;
    this.opaqueClipData[cDst] = clipMinY;
    this.opaqueClipData[cDst + 1] = clipMaxY;
  }

  private pushGlassQuad(
    tileIdx: number,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    r: number,
    g: number,
    b: number,
    a: number
  ): void {
    this.pushGlassQuadClipped(tileIdx, x, y, z, sx, sy, r, g, b, a, 0, 1);
  }

  private pushGlassQuadClipped(
    tileIdx: number,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    r: number,
    g: number,
    b: number,
    a: number,
    clipMinY: number,
    clipMaxY: number
  ): void {
    if (this.glassCount >= MAX_GLASS_INSTANCES) return;
    const i = this.glassCount++;
    this.scratchPos.set(x, y, z);
    this.scratchScale.set(sx, sy, 1);
    this.scratchQuat.identity();
    this.scratchMat.compose(this.scratchPos, this.scratchQuat, this.scratchScale);
    this.glassMesh.setMatrixAt(i, this.scratchMat);

    const uvSrc = tileIdx * 4;
    const dst = i * 4;
    const uvTable = this.registry.uvTable;
    this.glassUvData[dst] = uvTable[uvSrc];
    this.glassUvData[dst + 1] = uvTable[uvSrc + 1];
    this.glassUvData[dst + 2] = uvTable[uvSrc + 2];
    this.glassUvData[dst + 3] = uvTable[uvSrc + 3];

    this.glassTintData[dst] = r;
    this.glassTintData[dst + 1] = g;
    this.glassTintData[dst + 2] = b;
    this.glassTintData[dst + 3] = a;

    const cDst = i * 2;
    this.glassClipData[cDst] = clipMinY;
    this.glassClipData[cDst + 1] = clipMaxY;
  }

  private pushBillboard(
    tileIdx: number,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    r: number,
    g: number,
    b: number,
    a: number
  ): void {
    if (this.billboardCount >= MAX_BILLBOARD_INSTANCES) return;
    const i = this.billboardCount++;
    this.scratchPos.set(x, y, z);
    this.scratchScale.set(sx, sy, 1);
    this.scratchQuat.copy(this.cameraCtrl.camera.quaternion);
    this.scratchMat.compose(this.scratchPos, this.scratchQuat, this.scratchScale);
    this.billboardMesh.setMatrixAt(i, this.scratchMat);

    const uvSrc = tileIdx * 4;
    const dst = i * 4;
    const uvTable = this.registry.uvTable;
    this.billboardUvData[dst] = uvTable[uvSrc];
    this.billboardUvData[dst + 1] = uvTable[uvSrc + 1];
    this.billboardUvData[dst + 2] = uvTable[uvSrc + 2];
    this.billboardUvData[dst + 3] = uvTable[uvSrc + 3];

    this.billboardTintData[dst] = r;
    this.billboardTintData[dst + 1] = g;
    this.billboardTintData[dst + 2] = b;
    this.billboardTintData[dst + 3] = a;

    const cDst = i * 2;
    this.billboardClipData[cDst] = 0;
    this.billboardClipData[cDst + 1] = 1;
  }

  public dispose(): void {
    this.renderer.dispose();
  }
}
