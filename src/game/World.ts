import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { AtmospherePreset } from './types';
import type { MaterialLibrary } from './MaterialLibrary';
import type { AssetLoader } from './AssetLoader';

export interface BuildingCollider {
  id: string;
  destructible: boolean;
  x: number;
  z: number;
  w: number;
  d: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY: number;
  origMaxY: number;
  coinY?: number;
  mesh: THREE.Object3D;
  hp: number;
  maxHp: number;
  damageStage: 0 | 1 | 2 | 3;
  destroyed: boolean;
  collapseProgress: number;
  tiltSignX: number;
  tiltSignZ: number;
  body: CANNON.Body | null;
  fireGroup: THREE.Group | null;
  rubbleGroup: THREE.Group | null;
}

export interface MissionMarkerVisual {
  group: THREE.Group;
  ring: THREE.Mesh;
  beam: THREE.Mesh;
  diamond: THREE.Mesh;
}

export interface WorldProp {
  id: string;
  kind: 'vehicle' | 'container' | 'barrier' | 'lamppost';
  name: string;
  mesh: THREE.Group;
  body: CANNON.Body;
  halfExtents: THREE.Vector3;
  mass: number;
  heat: number;
  exploded: boolean;
  heldByPlayer: boolean;
  thrownActive: boolean;
  throwTimer: number;
  trafficAxis?: 'x' | 'z';
  trafficDir?: 1 | -1;
  trafficSpeed?: number;
  baseColor: number;
  variant?: 'taxi' | 'sports' | 'suv';
  frozenTimer: number;
  spawnPos: THREE.Vector3;
  spawnYaw: number;
  respawnTimer: number;
  charredApplied?: boolean;
}

export interface CoinPickup {
  mesh: THREE.Mesh;
  position: THREE.Vector3;
  collected: boolean;
  respawnTimer: number;
  value: number;
}

export interface InteractableNode {
  id: string;
  kind: 'chest' | 'terminal' | 'medpad' | 'fasttravel';
  label: string;
  position: THREE.Vector3;
  mesh: THREE.Object3D;
  used: boolean;
  cooldown: number;
}

export class PrismWorld {
  public group = new THREE.Group();
  public colliders: BuildingCollider[] = [];
  public props: WorldProp[] = [];
  public coins: CoinPickup[] = [];
  public interactables: InteractableNode[] = [];
  public raycastTargets: THREE.Object3D[] = [];
  public medPadPosition = new THREE.Vector3(0, 0, 26);
  public bossArenaCenter = new THREE.Vector3(-145, 0, -145);

  private skyMat!: THREE.ShaderMaterial;
  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private beaconMeshes: THREE.Mesh[] = [];
  private vehicleMeshes: WorldProp[] = [];
  private grassPatches: Array<{ x: number; z: number; w: number; d: number }> = [];
  private markerVisuals = new Map<string, MissionMarkerVisual>();
  private boatMeshes: Array<{ mesh: THREE.Group; baseY: number; phase: number }> = [];
  private heliGroup: THREE.Group | null = null;
  private heliMainRotor: THREE.Object3D | null = null;
  private heliTailRotor: THREE.Object3D | null = null;
  private yachtGroup: THREE.Group | null = null;
  private disposed = false;
  public onBuildingCollapsed?: (b: BuildingCollider) => void;
  public onBuildingDamaged?: (pos: THREE.Vector3, heavy: boolean) => void;

  constructor(
    private scene: THREE.Scene,
    private physicsWorld: CANNON.World,
    private mats: MaterialLibrary,
    private assets: AssetLoader,
    isSoftwareGl: boolean,
  ) {
    this.scene.add(this.group);
    this.setupSkyAndLights(isSoftwareGl);
    this.buildTerrainBeachAndWater();
    this.buildRoadGrid();
    this.buildDistrictsAndCentralPark();
    this.buildApexCoins();
    this.buildTrafficAndProps();
    this.buildInteractables();
    if (!isSoftwareGl) {
      this.loadSculptedGlbLandmarks();
    }
  }

  private setupSkyAndLights(isSoftwareGl: boolean): void {
    this.hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x334155, 0.68);
    this.group.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfffbeb, 1.75);
    this.sunLight.position.set(130, 195, 110);
    if (!isSoftwareGl) {
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(2048, 2048);
      this.sunLight.shadow.camera.near = 10;
      this.sunLight.shadow.camera.far = 520;
      const d = 145;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.bias = -0.0005;
      this.sunLight.shadow.normalBias = 0.02;
    }
    this.group.add(this.sunLight);
    this.group.add(this.sunLight.target);

    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x1d4ed8) },
        horizonColor: { value: new THREE.Color(0xbae6fd) },
        sunColor: { value: new THREE.Color(0xfef9c3) },
        sunDir: { value: new THREE.Vector3(0.5, 0.7, 0.4).normalize() },
        cloudColor: { value: new THREE.Color(0xf8fafc) },
        cloudAlpha: { value: 0.42 },
        uTime: { value: 0 },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        uniform vec3 sunColor;
        uniform vec3 sunDir;
        uniform vec3 cloudColor;
        uniform float cloudAlpha;
        uniform float uTime;
        varying vec3 vWorldPos;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float noise2(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * noise2(p);
            p *= 2.04;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 d = normalize(vWorldPos);
          float h = clamp(d.y, 0.0, 1.0);
          vec3 col = mix(horizonColor, topColor, pow(h, 0.55));
          if (d.y > 0.03) {
            vec2 skyUv = (d.xz / (d.y + 0.18)) * 0.65 + vec2(uTime * 0.008, uTime * 0.004);
            float cNoise = fbm(skyUv * 2.2);
            float cloudMask = smoothstep(0.48, 0.78, cNoise) * smoothstep(0.03, 0.25, d.y);
            col = mix(col, cloudColor, cloudMask * cloudAlpha);
          }
          float sunGlow = max(0.0, dot(d, normalize(sunDir)));
          col += sunColor * pow(sunGlow, 16.0) * 0.38;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(980, 24, 16), this.skyMat);
    this.group.add(skyDome);

    this.setAtmosphere('apex_noon');
  }

  public setPhoneShadowBudget(mobileOptimized: boolean): void {
    if (!this.sunLight.castShadow) return;
    const size = mobileOptimized ? 1024 : 2048;
    if (this.sunLight.shadow.mapSize.x !== size) {
      this.sunLight.shadow.mapSize.set(size, size);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }
  }

  public setAtmosphere(preset: AtmospherePreset): void {
    if (preset === 'midnight_neon') {
      this.scene.fog = new THREE.FogExp2(0x0b1224, 0.0021);
      this.scene.background = new THREE.Color(0x0b1224);
      this.skyMat.uniforms.topColor.value.setHex(0x050816);
      this.skyMat.uniforms.horizonColor.value.setHex(0x141e38);
      this.skyMat.uniforms.sunColor.value.setHex(0x818cf8);
      this.skyMat.uniforms.cloudColor.value.setHex(0x1e293b);
      this.skyMat.uniforms.cloudAlpha.value = 0.25;
      this.sunLight.color.setHex(0xbfd8ff);
      this.sunLight.intensity = 1.25;
      this.sunLight.position.set(110, 165, -90);
      this.hemiLight.color.setHex(0x4f7cff);
      this.hemiLight.groundColor.setHex(0x111827);
      this.hemiLight.intensity = 0.62;
      this.mats.skyscraperGlassMats.forEach((m) => (m.emissiveIntensity = 0.68));
      this.mats.nycBrickMat.emissiveIntensity = 0.55;
    } else if (preset === 'golden_hour') {
      this.scene.fog = new THREE.FogExp2(0x4b2e3b, 0.0018);
      this.scene.background = new THREE.Color(0x4b2e3b);
      this.skyMat.uniforms.topColor.value.setHex(0x1e2954);
      this.skyMat.uniforms.horizonColor.value.setHex(0xd97757);
      this.skyMat.uniforms.sunColor.value.setHex(0xfbbf24);
      this.skyMat.uniforms.cloudColor.value.setHex(0xfda4af);
      this.skyMat.uniforms.cloudAlpha.value = 0.36;
      this.sunLight.color.setHex(0xffb86c);
      this.sunLight.intensity = 1.65;
      this.sunLight.position.set(180, 75, 130);
      this.hemiLight.color.setHex(0xfda4af);
      this.hemiLight.groundColor.setHex(0x1f2937);
      this.hemiLight.intensity = 0.64;
      this.mats.skyscraperGlassMats.forEach((m) => (m.emissiveIntensity = 0.36));
      this.mats.nycBrickMat.emissiveIntensity = 0.28;
    } else {
      this.scene.fog = new THREE.FogExp2(0x9bc4e2, 0.0014);
      this.scene.background = new THREE.Color(0x9bc4e2);
      this.skyMat.uniforms.topColor.value.setHex(0x1d4ed8);
      this.skyMat.uniforms.horizonColor.value.setHex(0xbae6fd);
      this.skyMat.uniforms.sunColor.value.setHex(0xfef9c3);
      this.skyMat.uniforms.cloudColor.value.setHex(0xf8fafc);
      this.skyMat.uniforms.cloudAlpha.value = 0.42;
      this.sunLight.color.setHex(0xfffbeb);
      this.sunLight.intensity = 1.75;
      this.sunLight.position.set(130, 210, 100);
      this.hemiLight.color.setHex(0x93c5fd);
      this.hemiLight.groundColor.setHex(0x334155);
      this.hemiLight.intensity = 0.68;
      this.mats.skyscraperGlassMats.forEach((m) => (m.emissiveIntensity = 0.14));
      this.mats.nycBrickMat.emissiveIntensity = 0.1;
    }
    this.skyMat.uniforms.sunDir.value.copy(this.sunLight.position).normalize();
  }

  public updateSunAnchor(playerPos: THREE.Vector3): void {
    const dir = this.skyMat.uniforms.sunDir.value;
    this.sunLight.target.position.set(playerPos.x, 0, playerPos.z);
    this.sunLight.position.set(
      playerPos.x + dir.x * 200,
      Math.max(60, dir.y * 220),
      playerPos.z + dir.z * 200,
    );
  }

  private buildTerrainBeachAndWater(): void {
    // Atlantic Ocean Bay surrounding the entire city island
    const ocean = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), this.mats.waterMat);
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.y = -1.25;
    ocean.receiveShadow = true;
    this.group.add(ocean);

    // Main New York City Island Concrete Deck (-265..265 on X, -265..192 on Z)
    const cityDeck = new THREE.Mesh(new THREE.BoxGeometry(530, 2.0, 457), this.mats.sidewalkMat);
    cityDeck.position.set(0, -1.0, -36.5);
    cityDeck.receiveShadow = true;
    this.group.add(cityDeck);
    this.raycastTargets.push(cityDeck);

    // Coastal Boardwalk Promenade along South Beach (z = 192..202)
    const boardwalk = new THREE.Mesh(new THREE.BoxGeometry(530, 0.35, 10), this.mats.boardwalkMat);
    boardwalk.position.set(0, 0.04, 197);
    boardwalk.receiveShadow = true;
    this.group.add(boardwalk);
    this.raycastTargets.push(boardwalk);

    // Golden Sandy Beach (z = 202..262, sloped down gently into ocean)
    const beachFlat = new THREE.Mesh(new THREE.BoxGeometry(530, 1.8, 44), this.mats.sandMat);
    beachFlat.position.set(0, -0.92, 224);
    beachFlat.receiveShadow = true;
    this.group.add(beachFlat);
    this.raycastTargets.push(beachFlat);

    const beachSlope = new THREE.Mesh(new THREE.BoxGeometry(530, 0.8, 22), this.mats.sandMat);
    beachSlope.position.set(0, -0.95, 255);
    beachSlope.rotation.x = 0.08;
    beachSlope.receiveShadow = true;
    this.group.add(beachSlope);

    // East Coast Mini-Beach Cove (x = 265..302, z = -120..192)
    const eastSand = new THREE.Mesh(new THREE.BoxGeometry(40, 1.4, 320), this.mats.sandMat);
    eastSand.position.set(282, -0.82, 42);
    eastSand.receiveShadow = true;
    this.group.add(eastSand);
    this.raycastTargets.push(eastSand);

    // Beach Umbrellas & Lounge Chairs (InstancedMesh for phone performance!)
    const poleGeo = new THREE.CylinderGeometry(0.06, 0.06, 2.4, 6);
    poleGeo.translate(0, 1.2, 0);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4, metalness: 0.5 });
    const canopyGeo = new THREE.ConeGeometry(1.65, 0.65, 8);
    canopyGeo.translate(0, 2.35, 0);
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 });

    const umbrellaCount = 24;
    const instPoles = new THREE.InstancedMesh(poleGeo, poleMat, umbrellaCount);
    const instCanopies = new THREE.InstancedMesh(canopyGeo, canopyMat, umbrellaCount);
    const dummy = new THREE.Object3D();
    const umbrellaColors = [0xef4444, 0x06b6d4, 0xf59e0b, 0x10b981, 0x8b5cf6];
    const tmpCol = new THREE.Color();

    for (let i = 0; i < umbrellaCount; i++) {
      const ux = -210 + i * 18.5;
      const uz = 214 + (i % 2) * 14;
      dummy.position.set(ux, 0, uz);
      dummy.rotation.y = i * 0.7;
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      instPoles.setMatrixAt(i, dummy.matrix);
      instCanopies.setMatrixAt(i, dummy.matrix);
      tmpCol.setHex(umbrellaColors[i % umbrellaColors.length]);
      instCanopies.setColorAt(i, tmpCol);
    }
    instPoles.computeBoundingSphere();
    instCanopies.computeBoundingSphere();
    this.group.add(instPoles, instCanopies);

    // Palm Trees along Boardwalk & Beach (InstancedMesh)
    const palmTrunkGeo = new THREE.CylinderGeometry(0.18, 0.32, 6.2, 7);
    palmTrunkGeo.translate(0, 3.1, 0);
    const palmHeadGeo = new THREE.ConeGeometry(2.3, 1.5, 7);
    palmHeadGeo.translate(0, 6.3, 0);
    const palmCount = 20;
    const instPalmTrunks = new THREE.InstancedMesh(palmTrunkGeo, this.mats.treeBarkMat, palmCount);
    const instPalmHeads = new THREE.InstancedMesh(palmHeadGeo, this.mats.palmFoliageMat, palmCount);
    for (let i = 0; i < palmCount; i++) {
      const px = -220 + i * 23;
      const pz = 204 + (i % 2) * 6;
      dummy.position.set(px, 0, pz);
      dummy.rotation.set(0.06, i * 1.1, (i % 2 === 0 ? 1 : -1) * 0.08);
      dummy.scale.setScalar(0.9 + (i % 3) * 0.14);
      dummy.updateMatrix();
      instPalmTrunks.setMatrixAt(i, dummy.matrix);
      instPalmHeads.setMatrixAt(i, dummy.matrix);
    }
    instPalmTrunks.computeBoundingSphere();
    instPalmHeads.computeBoundingSphere();
    this.group.add(instPalmTrunks, instPalmHeads);

    // Static Physics Ground Plane
    const groundBody = new CANNON.Body({
      type: CANNON.Body.STATIC,
      shape: new CANNON.Plane(),
    });
    groundBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    this.physicsWorld.addBody(groundBody);

    // Distant Skyline / Island Silhouette Ring across bay
    const mtnMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.95 });
    for (let i = 0; i < 22; i++) {
      const ang = (i / 22) * Math.PI * 2;
      const dist = 600 + (i % 3) * 75;
      const h = 65 + ((i * 37) % 85);
      const r = 68 + ((i * 23) % 45);
      const mtn = new THREE.Mesh(new THREE.ConeGeometry(r, h, 6), mtnMat);
      mtn.position.set(Math.cos(ang) * dist, h * 0.45 - 6, Math.sin(ang) * dist);
      mtn.rotation.y = ang;
      this.group.add(mtn);
    }

    // South Beach Wooden Lifeguard Tower & Fishing Pier
    const towerGrp = new THREE.Group();
    const whiteWood = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.72 });
    const redAccent = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.55 });
    for (const [lx, lz] of [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.8, 0.18), this.mats.boardwalkMat);
      leg.position.set(lx, 1.4, lz);
      leg.castShadow = true;
      towerGrp.add(leg);
    }
    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.2, 2.9), this.mats.boardwalkMat);
    deck.position.y = 2.8;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.8, 2.0), whiteWood);
    cabin.position.y = 3.8;
    cabin.castShadow = true;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.75, 0.75, 4), redAccent);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 5.08;
    towerGrp.add(deck, cabin, roof);
    towerGrp.position.set(-48, 0, 224);
    this.group.add(towerGrp);

    const pier = new THREE.Mesh(new THREE.BoxGeometry(8, 0.4, 34), this.mats.boardwalkMat);
    pier.position.set(165, 0.1, 266);
    pier.receiveShadow = true;
    pier.castShadow = true;
    this.group.add(pier);
    this.raycastTargets.push(pier);

    // Coastal Bay Sailboats & Yachts
    const boatSpots: Array<[number, number, number]> = [
      [-140, 315, 0.4],
      [-35, 338, -0.5],
      [78, 310, 0.9],
      [195, 330, -1.1],
      [340, 65, 0.2],
    ];
    const hullMat = new THREE.MeshPhysicalMaterial({ color: 0xf1f5f9, roughness: 0.25, clearcoat: 0.8 });
    const sailMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, side: THREE.DoubleSide });
    for (let i = 0; i < boatSpots.length; i++) {
      const [bx, bz, rot] = boatSpots[i];
      const bg = new THREE.Group();
      const hull = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.2, 8.8), hullMat);
      hull.position.y = 0.2;
      const trim = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.25, 8.6), redAccent);
      trim.position.y = 0.65;
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 8.5, 8), poleMat);
      mast.position.set(0, 4.6, 0.3);
      const sail = new THREE.Mesh(new THREE.ConeGeometry(2.6, 7.2, 3), sailMat);
      sail.position.set(0, 4.7, -0.5);
      sail.scale.set(0.12, 1, 1);
      bg.add(hull, trim, mast, sail);
      bg.position.set(bx, -0.8, bz);
      bg.rotation.y = rot;
      this.group.add(bg);
      this.boatMeshes.push({ mesh: bg, baseY: -0.8, phase: i * 1.3 });
    }

    // West Harbor Suspension Bridge Landmark (extends west from x = -265 across Atlantic bay)
    const bridgeGrp = new THREE.Group();
    const steelBridgeMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.78, roughness: 0.35 });
    const cableMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.85, roughness: 0.28 });
    const bridgeDeck = new THREE.Mesh(new THREE.BoxGeometry(240, 2.2, 16), this.mats.asphaltEWMat);
    bridgeDeck.position.set(-385, 11, 0);
    bridgeDeck.castShadow = true;
    bridgeDeck.receiveShadow = true;
    bridgeGrp.add(bridgeDeck);
    this.raycastTargets.push(bridgeDeck);

    const ramp = new THREE.Mesh(new THREE.BoxGeometry(36, 1.4, 16), this.mats.asphaltEWMat);
    ramp.position.set(-275, 5.5, 0);
    ramp.rotation.z = 0.31;
    bridgeGrp.add(ramp);

    const beaconRedMat = new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0xe11d48, emissiveIntensity: 1.1 });
    for (const tx of [-330, -445]) {
      for (const tz of [-7.5, 7.5]) {
        const pylon = new THREE.Mesh(new THREE.BoxGeometry(3.2, 54, 3.2), steelBridgeMat);
        pylon.position.set(tx, 26, tz);
        pylon.castShadow = true;
        bridgeGrp.add(pylon);

        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.65, 8, 8), beaconRedMat);
        tip.position.set(tx, 53.5, tz);
        bridgeGrp.add(tip);
      }
      const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(2.8, 3.0, 18), steelBridgeMat);
      crossBeam.position.set(tx, 46, 0);
      const midBeam = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.5, 18), steelBridgeMat);
      midBeam.position.set(tx, 28, 0);
      bridgeGrp.add(crossBeam, midBeam);
    }

    for (const sz of [-7.5, 7.5]) {
      const topSpan = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 115, 6), cableMat);
      topSpan.rotation.z = Math.PI / 2;
      topSpan.position.set(-387.5, 48, sz);
      bridgeGrp.add(topSpan);

      for (let hx = -435; hx <= -340; hx += 19) {
        const hanger = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 36, 6), cableMat);
        hanger.position.set(hx, 29, sz);
        bridgeGrp.add(hanger);
      }
    }
    this.group.add(bridgeGrp);
  }

  private buildRoadGrid(): void {
    const nsRoads = [-180, -90, 0, 90, 180];
    const ewRoads = [-180, -90, 0, 90, 182];

    for (const c of nsRoads) {
      // Stop central avenue x=0 inside Central Park (z=52..168) so park stays continuous green!
      if (c === 0) {
        const northSeg = new THREE.Mesh(new THREE.PlaneGeometry(16, 304), this.mats.asphaltMat);
        northSeg.rotation.x = -Math.PI / 2;
        northSeg.position.set(0, 0.025, -104);
        northSeg.receiveShadow = true;
        this.group.add(northSeg);
      } else {
        const roadNS = new THREE.Mesh(new THREE.PlaneGeometry(16, 444), this.mats.asphaltMat);
        roadNS.rotation.x = -Math.PI / 2;
        roadNS.position.set(c, 0.025, -36);
        roadNS.receiveShadow = true;
        this.group.add(roadNS);
      }
    }

    for (const r of ewRoads) {
      if (r === 90) {
        // Split 90S around Central Park so the park stays continuous green
        for (const [sx, w] of [[-150, 220], [150, 220]] as Array<[number, number]>) {
          const seg = new THREE.Mesh(new THREE.PlaneGeometry(w, 16), this.mats.asphaltEWMat);
          seg.rotation.x = -Math.PI / 2;
          seg.position.set(sx, 0.03, r);
          seg.receiveShadow = true;
          this.group.add(seg);
        }
      } else {
        const roadEW = new THREE.Mesh(new THREE.PlaneGeometry(520, 16), this.mats.asphaltEWMat);
        roadEW.rotation.x = -Math.PI / 2;
        roadEW.position.set(0, 0.03, r);
        roadEW.receiveShadow = true;
        this.group.add(roadEW);
      }
    }

    // Zebra Crosswalks at Downtown & Midtown intersections (both axes)
    const cwGeo = new THREE.PlaneGeometry(1.1, 4.2);
    const cwGeoEW = new THREE.PlaneGeometry(4.2, 1.1);
    const cwMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.72 });
    for (const rx of [-90, 0, 90]) {
      for (const rz of [-90, 0, 90]) {
        if (rx === 0 && rz === 90) continue;
        for (let s = -5; s <= 5; s += 2.2) {
          const stripeNS = new THREE.Mesh(cwGeo, cwMat);
          stripeNS.rotation.x = -Math.PI / 2;
          stripeNS.position.set(rx + s, 0.036, rz + 10);
          this.group.add(stripeNS);

          const stripeEW = new THREE.Mesh(cwGeoEW, cwMat);
          stripeEW.rotation.x = -Math.PI / 2;
          stripeEW.position.set(rx + 10, 0.036, rz + s);
          this.group.add(stripeEW);
        }
      }
    }

    // Intersection Traffic Light Signals (InstancedMesh)
    const sigCoords: Array<[number, number]> = [
      [-80, -80], [80, -80], [-80, 10], [80, 10],
      [-80, 100], [80, 100], [10, -80], [170, 10],
    ];
    const sigPoleGeo = new THREE.CylinderGeometry(0.12, 0.15, 5.4, 6);
    sigPoleGeo.translate(0, 2.7, 0);
    const sigBoxGeo = new THREE.BoxGeometry(0.45, 1.2, 0.45);
    sigBoxGeo.translate(0, 5.2, 0);
    const sigPoleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.85, roughness: 0.35 });
    const sigBoxMat = new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.5, roughness: 0.4 });
    const instSigPoles = new THREE.InstancedMesh(sigPoleGeo, sigPoleMat, sigCoords.length);
    const instSigBoxes = new THREE.InstancedMesh(sigBoxGeo, sigBoxMat, sigCoords.length);
    const dummySig = new THREE.Object3D();
    sigCoords.forEach(([sx, sz], i) => {
      dummySig.position.set(sx, 0, sz);
      dummySig.updateMatrix();
      instSigPoles.setMatrixAt(i, dummySig.matrix);
      instSigBoxes.setMatrixAt(i, dummySig.matrix);
    });
    instSigPoles.computeBoundingSphere();
    instSigBoxes.computeBoundingSphere();
    this.group.add(instSigPoles, instSigBoxes);

    // Times / Apex Plaza Central Paved Disc
    const plaza = new THREE.Mesh(new THREE.CylinderGeometry(42, 44, 0.08, 32), this.mats.plazaTileMat);
    plaza.position.set(0, 0.04, 0);
    plaza.receiveShadow = true;
    this.group.add(plaza);
    this.raycastTargets.push(plaza);
  }

  private addBuilding(
    x: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    style: 'glass' | 'artdeco' | 'brick' | 'industrial' | 'penthouse' = 'glass',
    rooftopBeacon = false,
  ): void {
    const group = new THREE.Group();
    let coinY = h + 1.4;

    if (style === 'artdeco' && h > 42) {
      // Tiered Manhattan Art-Deco Skyscraper (Empire/Chrysler silhouette)
      const h1 = h * 0.55;
      const h2 = h * 0.28;
      const h3 = h * 0.17;
      const m1 = new THREE.Mesh(new THREE.BoxGeometry(w, h1, d), mat);
      m1.position.y = h1 / 2;
      m1.castShadow = true;
      m1.receiveShadow = true;
      const m2 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.74, h2, d * 0.74), mat);
      m2.position.y = h1 + h2 / 2;
      m2.castShadow = true;
      m2.receiveShadow = true;
      const m3 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.46, h3, d * 0.46), mat);
      m3.position.y = h1 + h2 + h3 / 2;
      m3.castShadow = true;
      m3.receiveShadow = true;
      const crown = new THREE.Mesh(new THREE.ConeGeometry(w * 0.2, 12, 4), this.mats.concreteWallMat);
      crown.rotation.y = Math.PI / 4;
      crown.position.y = h + 6;
      group.add(m1, m2, m3, crown);
      this.raycastTargets.push(m1, m2, m3);
      coinY = h + 13.5;
    } else if (style === 'penthouse') {
      // Modern Stepped Glass Tower with Rooftop Helipad & HVAC Penthouse
      const h1 = h * 0.72;
      const h2 = h * 0.28;
      const m1 = new THREE.Mesh(new THREE.BoxGeometry(w, h1, d), mat);
      m1.position.y = h1 / 2;
      m1.castShadow = true;
      m1.receiveShadow = true;
      const m2 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, h2, d * 0.82), mat);
      m2.position.y = h1 + h2 / 2;
      m2.castShadow = true;
      m2.receiveShadow = true;
      const padBase = new THREE.Mesh(
        new THREE.CylinderGeometry(w * 0.3, w * 0.32, 0.35, 20),
        this.mats.concreteWallMat,
      );
      padBase.position.y = h + 0.18;
      const padRing = new THREE.Mesh(
        new THREE.RingGeometry(w * 0.22, w * 0.26, 20),
        new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.6 }),
      );
      padRing.rotation.x = -Math.PI / 2;
      padRing.position.y = h + 0.38;
      const hvac = new THREE.Mesh(new THREE.BoxGeometry(w * 0.22, 2.2, d * 0.18), this.mats.concreteWallMat);
      hvac.position.set(-w * 0.26, h + 1.1, -d * 0.25);
      group.add(m1, m2, padBase, padRing, hvac);
      this.raycastTargets.push(m1, m2, padBase);
      coinY = h + 1.8;
    } else {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      mesh.position.y = h / 2;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);

      const roofTrim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 0.8, d + 0.6), this.mats.concreteWallMat);
      roofTrim.position.y = h + 0.4;
      roofTrim.castShadow = true;
      roofTrim.receiveShadow = true;
      group.add(roofTrim);

      // Classic NYC rooftop water tower + HVAC unit on brick towers
      if (style === 'brick') {
        const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 2.2, 10), this.mats.treeBarkMat);
        tank.position.set(w * 0.22, h + 2.4, d * 0.2);
        const cone = new THREE.Mesh(new THREE.ConeGeometry(1.45, 0.9, 10), this.mats.concreteWallMat);
        cone.position.set(w * 0.22, h + 3.9, d * 0.2);
        group.add(tank, cone);
      }

      this.raycastTargets.push(mesh, roofTrim);
    }

    // Illuminated Times Square Billboard near Midtown Plaza
    if (Math.abs(x) < 110 && Math.abs(z) < 95 && h > 28) {
      const bbColors = [0x06b6d4, 0xf43f5e, 0xfacc15, 0x8b5cf6];
      const col = bbColors[Math.abs(Math.round(x + z)) % bbColors.length];
      const bb = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.68, 4.5, 0.4),
        new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.72 }),
      );
      bb.position.set(0, 10, z > 0 ? -d / 2 - 0.25 : d / 2 + 0.25);
      group.add(bb);
    }

    if (rooftopBeacon) {
      if (style !== 'artdeco') {
        const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.35, 8, 8), this.mats.concreteWallMat);
        spire.position.y = h + 4.4;
        group.add(spire);
        coinY = h + 10.2;
      }
      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.6, 10, 10),
        new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 1.25 }),
      );
      bulb.position.y = style === 'artdeco' ? h + 12.4 : h + 8.6;
      group.add(bulb);
      this.beaconMeshes.push(bulb);
    }

    group.position.set(x, 0, z);
    this.group.add(group);

    const body = new CANNON.Body({
      type: CANNON.Body.STATIC,
      shape: new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)),
      position: new CANNON.Vec3(x, h / 2, z),
    });
    this.physicsWorld.addBody(body);

    const colliderIdx = this.colliders.length;
    group.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        child.userData.buildingIndex = colliderIdx;
      }
    });

    const maxHp = Math.round(240 + h * 4.5 + (w + d) * 2.2);
    this.colliders.push({
      id: `bldg_${colliderIdx}`,
      destructible: true,
      x,
      z,
      w,
      d,
      minX: x - w / 2,
      maxX: x + w / 2,
      minZ: z - d / 2,
      maxZ: z + d / 2,
      maxY: h + 0.8,
      origMaxY: h + 0.8,
      coinY,
      mesh: group,
      hp: maxHp,
      maxHp,
      damageStage: 0,
      destroyed: false,
      collapseProgress: 0,
      tiltSignX: colliderIdx % 2 === 0 ? 1 : -1,
      tiltSignZ: colliderIdx % 3 === 0 ? 1 : -1,
      body,
      fireGroup: null,
      rubbleGroup: null,
    });
  }

  private buildDistrictsAndCentralPark(): void {
    // 1. CENTRAL PRIDE PLAZA SPINE MONUMENT & GATEWAY ARCH (Times / Apex Plaza)
    const spireMat = new THREE.MeshPhysicalMaterial({
      color: 0x1e293b,
      metalness: 0.86,
      roughness: 0.26,
      clearcoat: 0.4,
      envMapIntensity: 0.7,
    });
    const spireBase = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 7.5, 6, 8), spireMat);
    spireBase.position.set(0, 3, -24);
    spireBase.castShadow = true;
    spireBase.receiveShadow = true;
    this.group.add(spireBase);
    const spireObelisk = new THREE.Mesh(new THREE.ConeGeometry(4.2, 34, 6), spireMat);
    spireObelisk.position.set(0, 23, -24);
    spireObelisk.castShadow = true;
    this.group.add(spireObelisk);
    const spireRing = new THREE.Mesh(
      new THREE.TorusGeometry(6.2, 0.35, 10, 32),
      new THREE.MeshStandardMaterial({ color: 0x8b5cf6, emissive: 0x7c3aed, emissiveIntensity: 1.15 }),
    );
    spireRing.rotation.x = Math.PI / 2;
    spireRing.position.set(0, 12, -24);
    this.group.add(spireRing);
    this.beaconMeshes.push(spireRing);

    // Times Pride Plaza South Gateway Archway (frames the hero behind start)
    for (const ax of [-11, 11]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(2.2, 13, 2.2), spireMat);
      col.position.set(ax, 6.5, 34);
      col.castShadow = true;
      this.group.add(col);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(24.5, 2.1, 2.6), spireMat);
    lintel.position.set(0, 13.5, 34);
    lintel.castShadow = true;
    const archTrim = new THREE.Mesh(
      new THREE.BoxGeometry(22.5, 0.35, 2.75),
      new THREE.MeshStandardMaterial({ color: 0x8b5cf6, emissive: 0x7c3aed, emissiveIntensity: 1.05 }),
    );
    archTrim.position.set(0, 13.5, 34);
    this.group.add(lintel, archTrim);

    this.colliders.push({
      id: 'plaza_spire',
      destructible: false,
      x: 0,
      z: -24,
      w: 12,
      d: 12,
      minX: -6,
      maxX: 6,
      minZ: -30,
      maxZ: -18,
      maxY: 40,
      origMaxY: 40,
      coinY: 42.5,
      mesh: spireBase,
      hp: 99999,
      maxHp: 99999,
      damageStage: 0,
      destroyed: false,
      collapseProgress: 0,
      tiltSignX: 1,
      tiltSignZ: 1,
      body: null,
      fireGroup: null,
      rubbleGroup: null,
    });

    // 2. CENTRAL PARK (Lush Green Grass Lawn, Pond, Winding Paths & 55+ Trees!)
    const parkW = 74;
    const parkD = 112;
    const parkX = 0;
    const parkZ = 112;
    const parkLawn = new THREE.Mesh(new THREE.PlaneGeometry(parkW, parkD), this.mats.grassMat);
    parkLawn.rotation.x = -Math.PI / 2;
    parkLawn.position.set(parkX, 0.045, parkZ);
    parkLawn.receiveShadow = true;
    this.group.add(parkLawn);
    this.raycastTargets.push(parkLawn);
    this.grassPatches.push({ x: parkX, z: parkZ, w: parkW, d: parkD });

    // Central Park Lake
    const pond = new THREE.Mesh(new THREE.CircleGeometry(14, 24), this.mats.waterMat);
    pond.rotation.x = -Math.PI / 2;
    pond.position.set(0, 0.06, 126);
    this.group.add(pond);

    // Park Footpaths
    const pathNS = new THREE.Mesh(new THREE.PlaneGeometry(5, parkD - 6), this.mats.parkPathMat);
    pathNS.rotation.x = -Math.PI / 2;
    pathNS.position.set(-20, 0.055, parkZ);
    this.group.add(pathNS);
    const pathEW = new THREE.Mesh(new THREE.PlaneGeometry(parkW - 6, 5), this.mats.parkPathMat);
    pathEW.rotation.x = -Math.PI / 2;
    pathEW.position.set(0, 0.055, 86);
    this.group.add(pathEW);

    // Extra Ground Grass Lawns: Times Pride Plaza Planter Lawns, Pocket Parks & Coastal Grass Dunes
    const extraGrassLawns: Array<[number, number, number, number]> = [
      [135, 135, 48, 48],
      [-45, 135, 36, 42],
      [135, -45, 42, 36],
      [-135, -45, 38, 34],
      [-37, 0, 13, 34],
      [37, 0, 13, 34],
      [0, 48, 36, 10],
      [-45, -45, 34, 34],
      [45, -45, 34, 34],
      [0, 189.5, 480, 5.5], // Lush coastal dune grass belt along South Beach boardwalk
    ];
    for (const [px, pz, pw, pd] of extraGrassLawns) {
      const lawn = new THREE.Mesh(new THREE.PlaneGeometry(pw, pd), this.mats.grassMat);
      lawn.rotation.x = -Math.PI / 2;
      lawn.position.set(px, 0.045, pz);
      lawn.receiveShadow = true;
      this.group.add(lawn);
      this.raycastTargets.push(lawn);
      this.grassPatches.push({ x: px, z: pz, w: pw, d: pd });
    }

    // InstancedMesh 3D Grass Blade Tufts across Central Park, Plaza Lawns & Pocket Parks
    const bladeGeo = new THREE.ConeGeometry(0.09, 0.52, 3);
    bladeGeo.translate(0, 0.26, 0);
    const bladeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.02,
    });
    const bladePositions: Array<[number, number, number]> = [];
    // Populate Central Park grass tufts (avoid pond at (0, 126) & paths)
    for (let i = 0; i < 2400; i++) {
      const gx = -34 + ((i * 37.3 + Math.sin(i * 1.7) * 9) % 68);
      const gz = 58 + ((i * 53.7 + Math.cos(i * 2.3) * 11) % 106);
      if (Math.hypot(gx, gz - 126) < 15.2) continue;
      if (Math.abs(gx + 20) < 3.0 || Math.abs(gz - 86) < 3.0) continue;
      bladePositions.push([gx, gz, 0.72 + ((i * 13) % 55) / 100]);
    }
    // Populate Plaza lawns & Coastal dune grass & Pocket parks
    const zoneTufts: Array<[number, number, number, number, number]> = [
      [-37, 0, 11, 31, 220],
      [37, 0, 11, 31, 220],
      [0, 48, 33, 8, 180],
      [135, 135, 44, 44, 320],
      [-45, 135, 32, 38, 220],
      [135, -45, 38, 32, 220],
      [-135, -45, 34, 30, 180],
      [0, 189.5, 440, 4.2, 420],
    ];
    for (const [cx, cz, zw, zd, cnt] of zoneTufts) {
      for (let i = 0; i < cnt; i++) {
        const rx = cx - zw * 0.5 + (((i * 29.1 + cx * 3.7) % 1000) / 1000) * zw;
        const rz = cz - zd * 0.5 + (((i * 41.3 + cz * 5.1) % 1000) / 1000) * zd;
        bladePositions.push([rx, rz, 0.65 + ((i * 19) % 55) / 100]);
      }
    }

    const instBlades = new THREE.InstancedMesh(bladeGeo, bladeMat, bladePositions.length);
    const bladeDummy = new THREE.Object3D();
    const bladeCol = new THREE.Color();
    const bladeHexes = [0x2d7a36, 0x3b9644, 0x4aad52, 0x24632c];
    bladePositions.forEach(([bx, bz, sc], i) => {
      bladeDummy.position.set(bx, 0.04, bz);
      bladeDummy.rotation.set((i % 5 - 2) * 0.08, i * 1.13, ((i * 3) % 5 - 2) * 0.08);
      bladeDummy.scale.set(0.9 + (i % 3) * 0.25, sc, 0.9 + (i % 3) * 0.25);
      bladeDummy.updateMatrix();
      instBlades.setMatrixAt(i, bladeDummy.matrix);
      bladeCol.setHex(bladeHexes[i % bladeHexes.length]);
      instBlades.setColorAt(i, bladeCol);
    });
    instBlades.computeBoundingSphere();
    this.group.add(instBlades);

    // InstancedMesh Park & Boulevard Trees (68 trees!)
    const treePositions: Array<[number, number]> = [];
    for (let i = 0; i < 42; i++) {
      const tx = -31 + ((i * 19) % 62);
      const tz = 62 + ((i * 29) % 100);
      if (Math.hypot(tx, tz - 126) < 16) continue; // keep out of pond
      treePositions.push([tx, tz]);
    }
    // Pocket park & avenue trees
    for (let i = 0; i < 14; i++) {
      treePositions.push([118 + (i % 4) * 11, 118 + Math.floor(i / 4) * 12]);
      treePositions.push([-48 + (i % 3) * 11, 122 + Math.floor(i / 3) * 10]);
    }

    const trunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 3.2, 7);
    trunkGeo.translate(0, 1.6, 0);
    const crownGeo = new THREE.DodecahedronGeometry(2.2, 1);
    crownGeo.translate(0, 4.4, 0);

    const instTrunks = new THREE.InstancedMesh(trunkGeo, this.mats.treeBarkMat, treePositions.length);
    const instCrowns = new THREE.InstancedMesh(crownGeo, this.mats.foliageMat, treePositions.length);
    const dummy = new THREE.Object3D();
    const leafCol = new THREE.Color();
    const leafHexes = [0x2e7d32, 0x388e3c, 0x43a047, 0x1b5e20];

    treePositions.forEach(([tx, tz], i) => {
      const sc = 0.85 + ((i * 17) % 35) / 100;
      dummy.position.set(tx, 0, tz);
      dummy.rotation.y = i * 0.9;
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      instTrunks.setMatrixAt(i, dummy.matrix);
      instCrowns.setMatrixAt(i, dummy.matrix);
      leafCol.setHex(leafHexes[i % leafHexes.length]);
      instCrowns.setColorAt(i, leafCol);
    });
    instTrunks.computeBoundingSphere();
    instCrowns.computeBoundingSphere();
    this.group.add(instTrunks, instCrowns);

    // 3. MANHATTAN SKYLINE BLOCKS & INDUSTRIAL DOCKS (Expanded across outer Manhattan!)
    const blockCenters = [-225, -135, -45, 45, 135, 225];
    let idx = 0;
    for (const bx of blockCenters) {
      for (const bz of blockCenters) {
        idx++;
        if (bz > 155) continue; // Keep South Beach promenade clear
        if (Math.abs(bx) < 55 && Math.abs(bz) < 55) continue; // Times Plaza
        if (Math.abs(bx) < 50 && bz >= 50 && bz <= 160) continue; // Central Park
        if (bx <= -95 && bx >= -190 && bz <= -95 && bz >= -190) continue; // Reactor Boss Arena
        if (bx === 135 && bz === 135) continue; // East Pocket Park

        // Industrial Docks (West Side)
        if (bx <= -95 && bz >= 45) {
          this.addBuilding(bx - 12, bz, 26, 13, 34, this.mats.concreteWallMat, 'industrial', false);
          this.addBuilding(bx + 18, bz + 10, 18, 9, 22, this.mats.containerMats[idx % this.mats.containerMats.length], 'industrial', false);
          continue;
        }

        // Midtown Manhattan Skyscrapers (Art-Deco, Penthouse Helipad Towers, Glass Towers & Brick Mid-Rises)
        const h1 = 42 + ((idx * 19) % 66);
        const h2 = 24 + ((idx * 13) % 44);
        const glass1 = this.mats.skyscraperGlassMats[idx % this.mats.skyscraperGlassMats.length];
        const mat2 = idx % 3 === 0 ? this.mats.nycBrickMat : this.mats.skyscraperGlassMats[(idx + 1) % this.mats.skyscraperGlassMats.length];
        const tallStyle = h1 > 78 ? 'artdeco' : idx % 4 === 0 ? 'penthouse' : 'glass';

        this.addBuilding(bx - 13, bz - 11, 22, h1, 22, glass1, tallStyle, h1 > 84 && tallStyle !== 'penthouse');
        this.addBuilding(bx + 14, bz + 12, 19, h2, 20, mat2, idx % 3 === 0 ? 'brick' : 'glass', false);
      }
    }

    // 4. REACTOR DISTRICT — Boss Arena Pylons around (-145, -145)
    const ac = this.bossArenaCenter;
    const arenaFloor = new THREE.Mesh(
      new THREE.CylinderGeometry(42, 44, 0.14, 32),
      new THREE.MeshStandardMaterial({ color: 0x181c28, metalness: 0.7, roughness: 0.35 }),
    );
    arenaFloor.position.set(ac.x, 0.07, ac.z);
    arenaFloor.receiveShadow = true;
    this.group.add(arenaFloor);

    const reactorRing = new THREE.Mesh(
      new THREE.TorusGeometry(39, 0.5, 10, 48),
      new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0xe11d48, emissiveIntensity: 1.05 }),
    );
    reactorRing.rotation.x = Math.PI / 2;
    reactorRing.position.set(ac.x, 0.25, ac.z);
    this.group.add(reactorRing);

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const px = ac.x + Math.cos(a) * 44;
      const pz = ac.z + Math.sin(a) * 44;
      this.addBuilding(px, pz, 6, 22, 6, this.mats.concreteWallMat, 'industrial', true);
    }

    // 5. NYC Streetlamps InstancedMesh along avenues
    const lampPositions: Array<[number, number]> = [];
    for (let p = -210; p <= 170; p += 42) {
      for (const road of [-90, 0, 90]) {
        if (Math.abs(p) < 42 && road === 0) continue;
        if (road === 0 && p > 50) continue;
        lampPositions.push([road + 10, p]);
        lampPositions.push([p, road - 10]);
      }
    }
    const poleGeo = new THREE.CylinderGeometry(0.12, 0.16, 6.2, 6);
    poleGeo.translate(0, 3.1, 0);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x262b34, metalness: 0.85, roughness: 0.3 });
    const instPoles = new THREE.InstancedMesh(poleGeo, poleMat, lampPositions.length);
    const bulbGeo = new THREE.SphereGeometry(0.28, 8, 8);
    bulbGeo.translate(0, 6.25, 0);
    const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfde047, emissiveIntensity: 0.9 });
    const instBulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, lampPositions.length);

    lampPositions.forEach(([lx, lz], i) => {
      dummy.position.set(lx, 0, lz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      instPoles.setMatrixAt(i, dummy.matrix);
      instBulbs.setMatrixAt(i, dummy.matrix);
    });
    instPoles.computeBoundingSphere();
    instBulbs.computeBoundingSphere();
    this.group.add(instPoles, instBulbs);

    // 6. Central Park & Boardwalk Benches + Sidewalk NYC Fire Hydrants (InstancedMesh)
    const benchSpots: Array<[number, number, number]> = [
      [-16, 72, Math.PI / 2],
      [-16, 98, Math.PI / 2],
      [-16, 128, Math.PI / 2],
      [-16, 152, Math.PI / 2],
      [-28, 194, 0],
      [15, 194, 0],
      [62, 194, 0],
      [-85, 194, 0],
    ];
    const benchGeo = new THREE.BoxGeometry(2.2, 0.55, 0.72);
    benchGeo.translate(0, 0.35, 0);
    const instBenches = new THREE.InstancedMesh(benchGeo, this.mats.boardwalkMat, benchSpots.length);
    benchSpots.forEach(([bx, bz, rot], i) => {
      dummy.position.set(bx, 0, bz);
      dummy.rotation.set(0, rot, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      instBenches.setMatrixAt(i, dummy.matrix);
    });
    instBenches.computeBoundingSphere();
    this.group.add(instBenches);

    const hydrantSpots: Array<[number, number]> = [
      [10, -45], [-10, -52], [80, -35], [100, 12], [-80, 12], [-100, -45], [80, 102], [-80, 102],
    ];
    const hydGeo = new THREE.CylinderGeometry(0.18, 0.22, 0.85, 8);
    hydGeo.translate(0, 0.425, 0);
    const hydMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, metalness: 0.4, roughness: 0.35 });
    const instHyd = new THREE.InstancedMesh(hydGeo, hydMat, hydrantSpots.length);
    hydrantSpots.forEach(([hx, hz], i) => {
      dummy.position.set(hx, 0, hz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      instHyd.setMatrixAt(i, dummy.matrix);
    });
    instHyd.computeBoundingSphere();
    this.group.add(instHyd);
  }

  private buildApexCoins(): void {
    const coinGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.16, 16);
    coinGeo.rotateX(Math.PI / 2);

    const spots: Array<[number, number, number]> = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      spots.push([Math.cos(a) * 32, 1.3, Math.sin(a) * 32]);
    }
    // Central Park & Beach trail coins
    for (let i = -2; i <= 2; i++) {
      spots.push([i * 15, 1.3, 212]); // Beach coins
      spots.push([-20, 1.3, 95 + i * 18]); // Park path coins
      spots.push([90, 1.3, i * 35]);
    }
    for (const c of this.colliders.slice(0, 14)) {
      const cx = (c.minX + c.maxX) * 0.5;
      const cz = (c.minZ + c.maxZ) * 0.5;
      spots.push([cx, c.coinY ?? c.maxY + 1.4, cz]);
    }

    for (const [x, y, z] of spots) {
      const mesh = new THREE.Mesh(coinGeo, this.mats.coinMat);
      mesh.position.set(x, y, z);
      this.group.add(mesh);
      this.coins.push({
        mesh,
        position: new THREE.Vector3(x, y, z),
        collected: false,
        respawnTimer: 0,
        value: 25,
      });
    }
  }

  public spawnDroppedCoins(origin: THREE.Vector3, count: number, valueEach = 20): void {
    const coinGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.15, 14);
    coinGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const r = 1.4 + Math.random() * 2.2;
      const pos = new THREE.Vector3(origin.x + Math.cos(ang) * r, Math.max(1.2, origin.y + 0.8), origin.z + Math.sin(ang) * r);
      const mesh = new THREE.Mesh(coinGeo, this.mats.coinMat);
      mesh.position.copy(pos);
      this.group.add(mesh);
      this.coins.push({
        mesh,
        position: pos,
        collected: false,
        respawnTimer: -1,
        value: valueEach,
      });
    }
  }

  private wrapVehicleMesh(visual: THREE.Group, halfHeight: number): THREE.Group {
    const wrapper = new THREE.Group();
    visual.position.set(0, -halfHeight, 0);
    wrapper.add(visual);
    wrapper.visible = true;
    return wrapper;
  }

  private buildTrafficAndProps(): void {
    const carColors = [0xf59e0b, 0x2563eb, 0xdc2626, 0x10b981, 0xe2e8f0, 0x7c3aed];
    const variants: Array<'taxi' | 'sports' | 'suv'> = ['taxi', 'sports', 'suv', 'taxi', 'sports', 'suv'];
    const carConfigs: Array<{ x: number; z: number; axis?: 'x' | 'z'; dir?: 1 | -1 }> = [
      // Hero-proximate parked & slow vehicles right in front & around Times Pride Plaza
      { x: 16, z: -8 },
      { x: -16, z: -12 },
      { x: 22, z: 16 },
      { x: -22, z: 14 },
      // Clear NYC Avenues (avoiding Spire & Central Park lake!)
      { x: 90 - 3.8, z: -120, axis: 'z', dir: 1 },
      { x: 90 + 3.8, z: 110, axis: 'z', dir: -1 },
      { x: -90 - 3.8, z: 50, axis: 'z', dir: 1 },
      { x: -90 + 3.8, z: -70, axis: 'z', dir: -1 },
      { x: 180 - 3.8, z: -40, axis: 'z', dir: 1 },
      { x: -180 + 3.8, z: 40, axis: 'z', dir: -1 },
      { x: 140, z: -90 - 3.8, axis: 'x', dir: -1 },
      { x: -120, z: -90 + 3.8, axis: 'x', dir: 1 },
      { x: 45, z: -180 + 3.8, axis: 'x', dir: 1 },
      { x: 75, z: 182 - 3.8, axis: 'x', dir: 1 }, // Beachfront avenue
      { x: -75, z: 182 + 3.8, axis: 'x', dir: -1 },
      { x: 24, z: 38 },
      { x: -26, z: 34 },
      { x: 64, z: 22 },
      { x: -115, z: 72 },
      { x: 42, z: 174 },
    ];

    carConfigs.forEach((cfg, idx) => {
      const color = carColors[idx % carColors.length];
      const variant = variants[idx % variants.length];
      const customCar = this.assets.cloneCustomInstance('vehicle');
      const visual = customCar ? customCar.scene : this.assets.buildProceduralVehicle(color, variant);
      const halfExtents = new THREE.Vector3(0.95, 0.72, 2.1);
      const mesh = this.wrapVehicleMesh(visual, halfExtents.y);

      let yaw = 0;
      if (cfg.axis === 'x') {
        yaw = cfg.dir === 1 ? Math.PI / 2 : -Math.PI / 2;
      } else if (cfg.dir === -1) {
        yaw = Math.PI;
      } else if (!cfg.axis) {
        yaw = (idx % 2 === 0 ? 1 : -1) * 0.25;
      }

      mesh.position.set(cfg.x, halfExtents.y, cfg.z);
      mesh.rotation.y = yaw;
      this.group.add(mesh);
      this.raycastTargets.push(mesh);

      const body = new CANNON.Body({
        mass: 1400,
        shape: new CANNON.Box(new CANNON.Vec3(halfExtents.x, halfExtents.y, halfExtents.z)),
        position: new CANNON.Vec3(cfg.x, halfExtents.y, cfg.z),
        linearDamping: 0.25,
        angularDamping: 0.45,
      });
      body.quaternion.setFromEuler(0, yaw, 0);
      this.physicsWorld.addBody(body);

      const carLabel = variant === 'taxi' ? 'NYC Yellow Cab' : variant === 'suv' ? 'Metropolis SUV' : 'Apex Sports Coupe';

      const prop: WorldProp = {
        id: `car_${idx}`,
        kind: 'vehicle',
        name: carLabel,
        mesh,
        body,
        halfExtents,
        mass: 1400,
        heat: 0,
        exploded: false,
        heldByPlayer: false,
        thrownActive: false,
        throwTimer: 0,
        trafficAxis: cfg.axis,
        trafficDir: cfg.dir,
        trafficSpeed: cfg.axis ? 11 + (idx % 3) * 2.5 : 0,
        baseColor: color,
        variant,
        frozenTimer: 0,
        spawnPos: new THREE.Vector3(cfg.x, halfExtents.y, cfg.z),
        spawnYaw: yaw,
        respawnTimer: -1,
      };
      this.props.push(prop);
      this.vehicleMeshes.push(prop);
    });

    // Liftable Shipping Containers in Industrial Docks
    const containerSpots: Array<[number, number, number]> = [
      [-115, 0, 95],
      [-125, 0, 115],
      [-155, 0, 82],
      [-165, 0, 125],
      [-105, 0, 155],
    ];
    containerSpots.forEach(([x, , z], idx) => {
      const grp = new THREE.Group();
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(2.5, 2.6, 6.0),
        this.mats.containerMats[idx % this.mats.containerMats.length],
      );
      box.position.y = 0;
      box.castShadow = true;
      box.receiveShadow = true;
      grp.add(box);
      grp.position.set(x, 1.3, z);
      this.group.add(grp);
      this.raycastTargets.push(box);

      const halfExtents = new THREE.Vector3(1.25, 1.3, 3.0);
      const body = new CANNON.Body({
        mass: 2800,
        shape: new CANNON.Box(new CANNON.Vec3(halfExtents.x, halfExtents.y, halfExtents.z)),
        position: new CANNON.Vec3(x, 1.3, z),
        linearDamping: 0.3,
        angularDamping: 0.4,
      });
      this.physicsWorld.addBody(body);

      this.props.push({
        id: `container_${idx}`,
        kind: 'container',
        name: 'Cargo Container',
        mesh: grp,
        body,
        halfExtents,
        mass: 2800,
        heat: 0,
        exploded: false,
        heldByPlayer: false,
        thrownActive: false,
        throwTimer: 0,
        baseColor: 0x3b82f6,
        frozenTimer: 0,
        spawnPos: new THREE.Vector3(x, 1.3, z),
        spawnYaw: 0,
        respawnTimer: -1,
      });
    });

    // Concrete Barriers
    const barrierSpots: Array<[number, number]> = [
      [18, -38],
      [-18, -38],
      [-102, -120],
      [-108, -145],
      [-145, -102],
      [75, 15],
      [75, -15],
    ];
    barrierSpots.forEach(([x, z], idx) => {
      const grp = new THREE.Group();
      const bar = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.0, 0.7), this.mats.concreteWallMat);
      bar.position.y = 0;
      bar.castShadow = true;
      bar.receiveShadow = true;
      grp.add(bar);
      grp.position.set(x, 0.5, z);
      this.group.add(grp);
      this.raycastTargets.push(bar);

      const halfExtents = new THREE.Vector3(1.3, 0.5, 0.35);
      const body = new CANNON.Body({
        mass: 650,
        shape: new CANNON.Box(new CANNON.Vec3(halfExtents.x, halfExtents.y, halfExtents.z)),
        position: new CANNON.Vec3(x, 0.5, z),
        linearDamping: 0.3,
        angularDamping: 0.4,
      });
      this.physicsWorld.addBody(body);

      this.props.push({
        id: `barrier_${idx}`,
        kind: 'barrier',
        name: 'Concrete Barrier',
        mesh: grp,
        body,
        halfExtents,
        mass: 650,
        heat: 0,
        exploded: false,
        heldByPlayer: false,
        thrownActive: false,
        throwTimer: 0,
        baseColor: 0x64748b,
        frozenTimer: 0,
        spawnPos: new THREE.Vector3(x, 0.5, z),
        spawnYaw: 0,
        respawnTimer: -1,
      });
    });
  }

  private buildInteractables(): void {
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(4.2, 4.5, 0.14, 24),
      new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x059669, emissiveIntensity: 0.85 }),
    );
    pad.position.copy(this.medPadPosition).setY(0.08);
    this.group.add(pad);
    this.interactables.push({
      id: 'medpad_plaza',
      kind: 'medpad',
      label: 'Apex Med-Pad (Heal & Rescue Drop)',
      position: this.medPadPosition.clone(),
      mesh: pad,
      used: false,
      cooldown: 0,
    });

    const chestSpots: Array<[number, number]> = [
      [34, 16],
      [110, 75],
      [-130, 102],
      [-115, -165],
      [25, 205],
    ];
    chestSpots.forEach(([x, z], i) => {
      const grp = new THREE.Group();
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(1.5, 0.9, 1.0),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.85, roughness: 0.25 }),
      );
      box.position.y = 0.45;
      box.castShadow = true;
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(1.54, 0.18, 1.04),
        new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xeab308, emissiveIntensity: 0.95 }),
      );
      strip.position.y = 0.72;
      grp.add(box, strip);
      grp.position.set(x, 0, z);
      this.group.add(grp);

      this.interactables.push({
        id: `chest_${i}`,
        kind: 'chest',
        label: '[F] Open Supply Chest (+120 Coins)',
        position: new THREE.Vector3(x, 0, z),
        mesh: grp,
        used: false,
        cooldown: 0,
      });
    });

    const termSpots: Array<[number, number, string]> = [
      [-132, 72, '[F] Hack Dockyard Security Terminal'],
      [105, -105, '[F] Hack Midtown Relay Terminal'],
    ];
    termSpots.forEach(([x, z, label], i) => {
      const grp = new THREE.Group();
      const pillar = new THREE.Mesh(
        new THREE.BoxGeometry(0.9, 1.65, 0.6),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.8, roughness: 0.3 }),
      );
      pillar.position.y = 0.825;
      const screen = new THREE.Mesh(
        new THREE.PlaneGeometry(0.7, 0.5),
        new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 1.0 }),
      );
      screen.position.set(0, 1.25, 0.31);
      grp.add(pillar, screen);
      grp.position.set(x, 0, z);
      this.group.add(grp);

      this.interactables.push({
        id: `terminal_${i}`,
        kind: 'terminal',
        label,
        position: new THREE.Vector3(x, 0, z),
        mesh: grp,
        used: false,
        cooldown: 0,
      });
    });
  }

  public getDistrictName(pos: THREE.Vector3): string {
    if (pos.z >= 188) return 'South Beach Boardwalk';
    if (Math.abs(pos.x) < 42 && pos.z >= 52 && pos.z < 188) return 'Central Park';
    if (Math.abs(pos.x) < 58 && Math.abs(pos.z) < 58) return 'Times Pride Plaza';
    if (pos.x <= -62 && pos.z < 0) return 'Reactor District';
    if (pos.x <= -62 && pos.z >= 0) return 'Industrial Docks';
    return 'Midtown Manhattan';
  }

  public getGroundHeightAt(x: number, z: number, currentY: number): number {
    let groundY = 0;
    for (const c of this.colliders) {
      if (x >= c.minX - 0.3 && x <= c.maxX + 0.3 && z >= c.minZ - 0.3 && z <= c.maxZ + 0.3) {
        if (currentY >= c.maxY - 0.85 && c.maxY > groundY) {
          groundY = c.maxY;
        }
      }
    }
    return groundY;
  }

  public resolveHorizontalCollision(pos: THREE.Vector3, radius: number): { hitWall: boolean; wallNormal: THREE.Vector3 } {
    let hitWall = false;
    const wallNormal = new THREE.Vector3();

    if (pos.x < -265) {
      pos.x = -265;
      hitWall = true;
      wallNormal.set(1, 0, 0);
    } else if (pos.x > 292) {
      pos.x = 292;
      hitWall = true;
      wallNormal.set(-1, 0, 0);
    }
    if (pos.z < -265) {
      pos.z = -265;
      hitWall = true;
      wallNormal.set(0, 0, 1);
    } else if (pos.z > 258) {
      pos.z = 258;
      hitWall = true;
      wallNormal.set(0, 0, -1);
    }

    for (const c of this.colliders) {
      if (pos.y >= c.maxY - 0.35) continue;
      const nearestX = Math.max(c.minX, Math.min(pos.x, c.maxX));
      const nearestZ = Math.max(c.minZ, Math.min(pos.z, c.maxZ));
      const dx = pos.x - nearestX;
      const dz = pos.z - nearestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        hitWall = true;
        if (distSq > 0.00001) {
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const nz = dz / dist;
          pos.x = nearestX + nx * radius;
          pos.z = nearestZ + nz * radius;
          wallNormal.set(nx, 0, nz);
        } else {
          const dLeft = Math.abs(pos.x - c.minX);
          const dRight = Math.abs(c.maxX - pos.x);
          const dTop = Math.abs(pos.z - c.minZ);
          const dBot = Math.abs(c.maxZ - pos.z);
          const minD = Math.min(dLeft, dRight, dTop, dBot);
          if (minD === dLeft) {
            pos.x = c.minX - radius;
            wallNormal.set(-1, 0, 0);
          } else if (minD === dRight) {
            pos.x = c.maxX + radius;
            wallNormal.set(1, 0, 0);
          } else if (minD === dTop) {
            pos.z = c.minZ - radius;
            wallNormal.set(0, 0, -1);
          } else {
            pos.z = c.maxZ + radius;
            wallNormal.set(0, 0, 1);
          }
        }
      }
    }
    return { hitWall, wallNormal };
  }

  public getMinimapStaticLayout(): {
    buildings: Array<{ x: number; z: number; w: number; d: number }>;
    grass: Array<{ x: number; z: number; w: number; d: number }>;
  } {
    return {
      buildings: this.colliders.map((c) => ({
        x: (c.minX + c.maxX) * 0.5,
        z: (c.minZ + c.maxZ) * 0.5,
        w: c.maxX - c.minX,
        d: c.maxZ - c.minZ,
      })),
      grass: this.grassPatches,
    };
  }

  public refreshVehicleSlot(assets: AssetLoader): void {
    for (const prop of this.vehicleMeshes) {
      this.group.remove(prop.mesh);
      const custom = assets.cloneCustomInstance('vehicle');
      const visual = custom ? custom.scene : assets.buildProceduralVehicle(prop.baseColor, prop.variant || 'sports');
      const newMesh = this.wrapVehicleMesh(visual, prop.halfExtents.y);
      newMesh.position.set(prop.body.position.x, prop.body.position.y, prop.body.position.z);
      newMesh.quaternion.set(prop.body.quaternion.x, prop.body.quaternion.y, prop.body.quaternion.z, prop.body.quaternion.w);
      this.group.add(newMesh);
      prop.mesh = newMesh;
      prop.charredApplied = false;
      this.raycastTargets.push(newMesh);
    }
  }

  public damageBuilding(index: number, damage: number, hitPoint?: THREE.Vector3): boolean {
    const b = this.colliders[index];
    if (!b || !b.destructible || b.destroyed) return false;

    b.hp = Math.max(0, b.hp - damage);
    if (hitPoint && this.onBuildingDamaged) {
      this.onBuildingDamaged(hitPoint, damage >= 40);
    }

    const frac = b.hp / b.maxHp;
    if (frac < 0.72 && b.damageStage < 1) {
      b.damageStage = 1;
      this.attachBuildingScorchFX(b, false);
    }
    if (frac < 0.36 && b.damageStage < 2) {
      b.damageStage = 2;
      this.attachBuildingScorchFX(b, true);
    }

    if (b.hp <= 0 && !b.destroyed) {
      b.destroyed = true;
      b.damageStage = 3;
      b.collapseProgress = 0;
      if (b.body) {
        this.physicsWorld.removeBody(b.body);
        b.body = null;
      }
      this.onBuildingCollapsed?.(b);
      return true;
    }
    return false;
  }

  public damageBuildingAtPoint(point: THREE.Vector3, damage: number, hitObj?: THREE.Object3D | null): boolean {
    let idx: number | undefined;
    let cur: THREE.Object3D | null | undefined = hitObj;
    while (cur) {
      if (typeof cur.userData?.buildingIndex === 'number') {
        idx = cur.userData.buildingIndex;
        break;
      }
      cur = cur.parent;
    }

    if (idx === undefined) {
      for (let i = 0; i < this.colliders.length; i++) {
        const b = this.colliders[i];
        if (!b.destructible || b.destroyed) continue;
        if (
          point.x >= b.minX - 1.2 &&
          point.x <= b.maxX + 1.2 &&
          point.z >= b.minZ - 1.2 &&
          point.z <= b.maxZ + 1.2 &&
          point.y <= b.maxY + 1.5
        ) {
          idx = i;
          break;
        }
      }
    }

    if (idx !== undefined) {
      return this.damageBuilding(idx, damage, point);
    }
    return false;
  }

  public damageBuildingsInRadius(center: THREE.Vector3, radius: number, damage: number): void {
    for (let i = 0; i < this.colliders.length; i++) {
      const b = this.colliders[i];
      if (!b.destructible || b.destroyed) continue;
      const nx = Math.max(b.minX, Math.min(center.x, b.maxX));
      const nz = Math.max(b.minZ, Math.min(center.z, b.maxZ));
      const dist = Math.hypot(center.x - nx, center.z - nz);
      if (dist <= radius && center.y <= b.maxY + 4) {
        const hitPt = new THREE.Vector3(nx, Math.max(1.2, Math.min(b.maxY - 1, center.y + 1.5)), nz);
        this.damageBuilding(i, damage * (1 - (dist / (radius + 2)) * 0.45), hitPt);
      }
    }
  }

  private attachBuildingScorchFX(b: BuildingCollider, heavyFire: boolean): void {
    if (!b.fireGroup) {
      b.fireGroup = new THREE.Group();
      b.mesh.add(b.fireGroup);
    }
    const count = heavyFire ? 6 : 3;
    const mat = new THREE.MeshBasicMaterial({
      color: heavyFire ? 0xff4500 : 0x1e293b,
      transparent: true,
      opacity: heavyFire ? 0.85 : 0.72,
    });
    for (let i = 0; i < count; i++) {
      const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(heavyFire ? 1.8 : 1.3, 0), mat);
      const side = i % 4;
      const px = side === 0 ? b.w * 0.48 : side === 1 ? -b.w * 0.48 : (Math.random() - 0.5) * b.w * 0.7;
      const pz = side === 2 ? b.d * 0.48 : side === 3 ? -b.d * 0.48 : (Math.random() - 0.5) * b.d * 0.7;
      puff.position.set(px, 2.2 + ((i * 7) % Math.max(4, b.origMaxY * 0.65)), pz);
      b.fireGroup.add(puff);
    }
  }

  private spawnBuildingRubble(b: BuildingCollider): void {
    if (b.rubbleGroup) return;
    const rGrp = new THREE.Group();
    const concreteMat = this.mats.concreteWallMat;
    const scorchMat = new THREE.MeshStandardMaterial({ color: 0x1f242d, roughness: 0.92, metalness: 0.25 });
    const count = 14;
    for (let i = 0; i < count; i++) {
      const rw = 2.0 + ((i * 1.3) % 3.5);
      const rh = 1.1 + ((i * 0.7) % 2.1);
      const rd = 2.0 + ((i * 1.1) % 3.2);
      const chunk = new THREE.Mesh(new THREE.BoxGeometry(rw, rh, rd), i % 2 === 0 ? concreteMat : scorchMat);
      chunk.position.set(
        (((i * 37) % 100) / 100 - 0.5) * b.w * 0.82,
        rh * 0.42,
        (((i * 53) % 100) / 100 - 0.5) * b.d * 0.82,
      );
      chunk.rotation.set((i % 3) * 0.24, i * 0.7, ((i + 1) % 3) * 0.22);
      chunk.castShadow = true;
      chunk.receiveShadow = true;
      rGrp.add(chunk);
    }
    rGrp.position.set(b.x, 0, b.z);
    this.group.add(rGrp);
    b.rubbleGroup = rGrp;
  }

  public resetWorldDestruction(): void {
    for (const b of this.colliders) {
      if (!b.destructible) continue;
      b.hp = b.maxHp;
      b.damageStage = 0;
      b.destroyed = false;
      b.collapseProgress = 0;
      b.maxY = b.origMaxY;
      b.mesh.visible = true;
      b.mesh.position.set(b.x, 0, b.z);
      b.mesh.rotation.set(0, 0, 0);
      if (b.fireGroup) {
        b.mesh.remove(b.fireGroup);
        b.fireGroup = null;
      }
      if (b.rubbleGroup) {
        this.group.remove(b.rubbleGroup);
        b.rubbleGroup = null;
      }
      if (!b.body) {
        const h = b.origMaxY - 0.8;
        const body = new CANNON.Body({
          type: CANNON.Body.STATIC,
          shape: new CANNON.Box(new CANNON.Vec3(b.w / 2, h / 2, b.d / 2)),
          position: new CANNON.Vec3(b.x, h / 2, b.z),
        });
        this.physicsWorld.addBody(body);
        b.body = body;
      }
    }
  }

  public updateMissionMarkers(
    elapsed: number,
    markers: Array<{
      id: string;
      waypoint: [number, number, number];
      started: boolean;
      completed: boolean;
      isMini?: boolean;
    }>,
  ): void {
    for (const m of markers) {
      let vis = this.markerVisuals.get(m.id);
      if (!vis) {
        const color = m.isMini ? 0x22d3ee : 0xfbbf24;
        const grp = new THREE.Group();
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(4.6, 5.4, 32),
          new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.72 }),
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.14;

        const beam = new THREE.Mesh(
          new THREE.CylinderGeometry(0.45, 1.5, 42, 14, 1, true),
          new THREE.MeshBasicMaterial({
            color,
            transparent: true,
            opacity: 0.24,
            side: THREE.DoubleSide,
            depthWrite: false,
          }),
        );
        beam.position.y = 21;

        const diamond = new THREE.Mesh(
          new THREE.OctahedronGeometry(1.05, 0),
          new THREE.MeshStandardMaterial({
            color,
            emissive: color,
            emissiveIntensity: 0.9,
            roughness: 0.25,
            metalness: 0.45,
          }),
        );
        diamond.position.y = 3.2;

        grp.add(ring, beam, diamond);
        grp.position.set(m.waypoint[0], 0, m.waypoint[2]);
        this.group.add(grp);
        vis = { group: grp, ring, beam, diamond };
        this.markerVisuals.set(m.id, vis);
      }

      if (m.completed) {
        vis.group.visible = false;
        continue;
      }

      vis.group.visible = true;
      const pulse = 1 + Math.sin(elapsed * 4.2) * 0.08;
      vis.ring.scale.setScalar(m.started ? 0.65 : pulse);
      vis.beam.visible = !m.started;
      vis.diamond.visible = !m.started;
      vis.diamond.rotation.y = elapsed * 2.1;
      vis.diamond.position.y = 3.1 + Math.sin(elapsed * 3.0) * 0.45;
    }
  }

  private loadSculptedGlbLandmarks(): void {
    const loader = new GLTFLoader();
    const prepShadows = (obj: THREE.Object3D) => {
      obj.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });
    };

    // 1. Times Pride Monument Statue (Center Plaza focal landmark)
    loader.load(
      '/models/pride_monument.glb',
      (gltf) => {
        if (this.disposed) return;
        const statue = gltf.scene;
        statue.position.set(0, 0, -28);
        prepShadows(statue);
        this.group.add(statue);
        this.raycastTargets.push(statue);
      },
      undefined,
      () => {},
    );

    // 2. NYPD / SkyNews Patrol Helicopter circling Manhattan skyline
    loader.load(
      '/models/nyc_helicopter.glb',
      (gltf) => {
        if (this.disposed) return;
        const heli = gltf.scene;
        heli.position.set(110, 68, -40);
        prepShadows(heli);
        this.heliMainRotor = heli.getObjectByName('MainRotor') || null;
        this.heliTailRotor = heli.getObjectByName('TailRotor') || null;
        this.heliGroup = heli;
        this.group.add(heli);
      },
      undefined,
      () => {},
    );

    // 3. Manhattan Harbor Luxury Yacht cruising South Beach coast
    loader.load(
      '/models/harbor_yacht.glb',
      (gltf) => {
        if (this.disposed) return;
        const yacht = gltf.scene;
        yacht.position.set(-140, -1.6, 256);
        yacht.rotation.y = Math.PI / 2;
        prepShadows(yacht);
        this.yachtGroup = yacht;
        this.group.add(yacht);
      },
      undefined,
      () => {},
    );
  }

  public dispose(): void {
    this.disposed = true;
  }

  public update(dt: number, elapsed: number, playerPos: THREE.Vector3): void {
    this.skyMat.uniforms.uTime.value = elapsed;
    this.mats.updateOcean(dt);

    for (const b of this.beaconMeshes) {
      b.rotation.y += dt * 0.8;
    }

    if (this.heliGroup) {
      const ang = elapsed * 0.14;
      const hx = Math.cos(ang) * 145;
      const hz = Math.sin(ang) * 145 - 20;
      this.heliGroup.position.set(hx, 68 + Math.sin(elapsed * 0.9) * 1.4, hz);
      this.heliGroup.rotation.y = -ang;
      this.heliGroup.rotation.z = 0.08;
      if (this.heliMainRotor) this.heliMainRotor.rotation.y += dt * 26;
      if (this.heliTailRotor) this.heliTailRotor.rotation.x += dt * 34;
    }

    if (this.yachtGroup) {
      const yx = -220 + ((elapsed * 7.5) % 440);
      this.yachtGroup.position.set(yx, -1.6 + Math.sin(elapsed * 1.2) * 0.14, 258 + Math.sin(elapsed * 0.35) * 3);
      this.yachtGroup.rotation.z = Math.sin(elapsed * 0.95) * 0.025;
    }

    for (const boat of this.boatMeshes) {
      boat.mesh.position.y = boat.baseY + Math.sin(elapsed * 1.3 + boat.phase) * 0.16;
      boat.mesh.rotation.z = Math.sin(elapsed * 1.1 + boat.phase) * 0.04;
    }

    for (const c of this.coins) {
      if (c.collected) {
        if (c.respawnTimer > 0) {
          c.respawnTimer -= dt;
          if (c.respawnTimer <= 0) {
            c.collected = false;
            c.mesh.visible = true;
          }
        }
        continue;
      }
      c.mesh.rotation.y = elapsed * 2.6;
      c.mesh.position.y = c.position.y + Math.sin(elapsed * 3.0 + c.position.x) * 0.22;
    }

    // Animate Destructible Collapsing Buildings
    for (const b of this.colliders) {
      if (!b.destructible || !b.destroyed) continue;
      if (b.collapseProgress < 1) {
        b.collapseProgress = Math.min(1, b.collapseProgress + dt * 0.72);
        const ease = b.collapseProgress * b.collapseProgress;
        const shakeX = Math.sin(elapsed * 42) * 0.45 * (1 - b.collapseProgress);
        const shakeZ = Math.cos(elapsed * 37) * 0.45 * (1 - b.collapseProgress);
        b.mesh.position.set(b.x + shakeX, -b.origMaxY * 0.94 * ease, b.z + shakeZ);
        b.mesh.rotation.x = b.tiltSignX * 0.14 * b.collapseProgress;
        b.mesh.rotation.z = b.tiltSignZ * 0.12 * b.collapseProgress;
        b.maxY = Math.max(2.6, b.origMaxY * (1 - ease));
        if (b.collapseProgress >= 1) {
          b.mesh.visible = false;
          b.maxY = 2.6;
          this.spawnBuildingRubble(b);
        }
      }
    }

    for (const p of this.props) {
      if (p.heldByPlayer) continue;
      if (p.frozenTimer > 0) p.frozenTimer -= dt;

      // Guard against NaN or void-fallen vehicles so cars NEVER turn invisible
      if (
        !Number.isFinite(p.body.position.x) ||
        !Number.isFinite(p.body.position.y) ||
        !Number.isFinite(p.body.position.z) ||
        p.body.position.y < -10 ||
        Math.abs(p.body.position.x) > 295 ||
        p.body.position.z > 275 ||
        p.body.position.z < -275
      ) {
        this.respawnProp(p);
      }

      if (p.exploded) {
        if (p.kind === 'vehicle' && !p.charredApplied) {
          p.charredApplied = true;
          p.mesh.traverse((child) => {
            if ((child as THREE.Mesh).isMesh) {
              const m = child as THREE.Mesh;
              m.material = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.92, metalness: 0.3 });
            }
          });
        }
        if (p.respawnTimer < 0) p.respawnTimer = 18;
        p.respawnTimer -= dt;
        if (p.respawnTimer <= 0) {
          this.respawnProp(p);
          if (p.kind === 'vehicle') {
            this.refreshSingleVehicleVisual(p);
          }
        }
      }

      if (p.thrownActive) {
        p.throwTimer += dt;
        if (p.throwTimer > 4.0) p.thrownActive = false;
      }

      // Prevent tunneling below main island concrete deck (|x| < 264, z < 192)
      if (Math.abs(p.body.position.x) < 264 && p.body.position.z < 192 && p.body.position.y < p.halfExtents.y) {
        p.body.position.y = p.halfExtents.y;
        if (p.body.velocity.y < 0) p.body.velocity.y = 0;
      }

      if (
        p.kind === 'vehicle' &&
        !p.exploded &&
        !p.thrownActive &&
        p.frozenTimer <= 0 &&
        p.trafficAxis &&
        p.trafficSpeed
      ) {
        // Keep moving NYC traffic upright unless smashed/airborne
        p.body.angularVelocity.x *= 0.45;
        p.body.angularVelocity.z *= 0.45;
        const distToPlayer = Math.hypot(p.body.position.x - playerPos.x, p.body.position.z - playerPos.z);
        if (distToPlayer > 5.5 && p.body.position.y < 1.5) {
          const dir = p.trafficDir || 1;
          const spd = p.trafficSpeed;
          const targetYaw = p.trafficAxis === 'x' ? (dir === 1 ? Math.PI / 2 : -Math.PI / 2) : dir === -1 ? Math.PI : 0;
          p.body.quaternion.setFromEuler(0, targetYaw, 0);
          if (p.trafficAxis === 'z') {
            p.body.velocity.z = dir * spd;
            p.body.velocity.x *= 0.75;
            if (p.body.position.z > 175) p.body.position.z = -235;
            if (p.body.position.z < -235) p.body.position.z = 175;
          } else {
            p.body.velocity.x = dir * spd;
            p.body.velocity.z *= 0.75;
            if (p.body.position.x > 235) p.body.position.x = -235;
            if (p.body.position.x < -235) p.body.position.x = 235;
          }
        }
      }

      // Centered pivot wrapper means mesh position & quaternion match Cannon body 1:1 with zero translateY drift!
      p.mesh.visible = true;
      p.mesh.position.set(p.body.position.x, p.body.position.y, p.body.position.z);
      p.mesh.quaternion.set(p.body.quaternion.x, p.body.quaternion.y, p.body.quaternion.z, p.body.quaternion.w);

      if (p.heat > 0 && !p.exploded) {
        p.heat = Math.max(0, p.heat - dt * 0.18);
      }
    }

    for (const node of this.interactables) {
      if (node.cooldown > 0) {
        node.cooldown = Math.max(0, node.cooldown - dt);
        if (node.cooldown <= 0) node.used = false;
      }
    }
  }

  private respawnProp(p: WorldProp): void {
    p.exploded = false;
    p.charredApplied = false;
    p.heat = 0;
    p.thrownActive = false;
    p.throwTimer = 0;
    p.respawnTimer = -1;
    p.body.type = CANNON.Body.DYNAMIC;
    p.body.mass = p.mass;
    p.body.updateMassProperties();
    p.body.position.set(p.spawnPos.x, p.spawnPos.y, p.spawnPos.z);
    p.body.velocity.set(0, 0, 0);
    p.body.angularVelocity.set(0, 0, 0);
    p.body.quaternion.setFromEuler(0, p.spawnYaw, 0);
  }

  private refreshSingleVehicleVisual(prop: WorldProp): void {
    this.group.remove(prop.mesh);
    const custom = this.assets.cloneCustomInstance('vehicle');
    const visual = custom ? custom.scene : this.assets.buildProceduralVehicle(prop.baseColor, prop.variant || 'sports');
    const newMesh = this.wrapVehicleMesh(visual, prop.halfExtents.y);
    newMesh.position.set(prop.body.position.x, prop.body.position.y, prop.body.position.z);
    newMesh.quaternion.set(prop.body.quaternion.x, prop.body.quaternion.y, prop.body.quaternion.z, prop.body.quaternion.w);
    this.group.add(newMesh);
    prop.mesh = newMesh;
    this.raycastTargets.push(newMesh);
  }
}
