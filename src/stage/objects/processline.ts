import * as THREE from "three";
import {
  makeBrushedMetalSet,
  makeFabricPbrSet,
  makePolymerSurfaceSet,
  makePowderCoatSet,
  type PbrTextureSet,
} from "../textures/pbr-maps";
import { makeMachineContact } from "../textures/machine-contact";
import { makeFurnaceHeat } from "../textures/machine-heat";
import { makeMachineWear } from "../textures/machine-wear";
import { mountGlb } from "../util/glb";
import { clamp01, lerp, smoothstep } from "../util/math";
import { createRng } from "../util/rng";
import { createToteProduct, type ProductHandle } from "./products";
import { mergeParts } from "./realism-geometry";
import {
  buildCutterShaft,
  buildFurnaceFallback,
  buildFurnaceHardware,
  buildShredderFrame,
  buildSpinneretSupport,
  buildTankHardware,
} from "./realism-process";

export type ProcessStationId = "cacah" | "cuci" | "lebur" | "cetak";

export interface ProcessStationSpec {
  readonly id: ProcessStationId;
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export const PROCESS_STATIONS: readonly ProcessStationSpec[] = [
  { id: "cacah", label: "01 CACAH", x: 0, y: 2.8, z: 0 },
  { id: "cuci", label: "02 CUCI", x: 6, y: 2.8, z: 0 },
  { id: "lebur", label: "03 LEBUR", x: 12, y: 2.8, z: 0 },
  { id: "cetak", label: "04 CETAK", x: 18, y: 2.8, z: 0 },
];

export const PROCESS_COUNTS = {
  flakesHigh: 400,
  flakesCompact: 150,
  bubblesHigh: 80,
  bubblesCompact: 30,
  filamentsHigh: 60,
  filamentsCompact: 24,
} as const;

function buildMeltRibbonGeometry(): THREE.BufferGeometry {
  const geom = new THREE.PlaneGeometry(2.1, 0.34, 8, 1);
  const pos = geom.getAttribute("position");
  const colors = new Float32Array(pos.count * 3);
  const amber = new THREE.Color("#F6B35A");
  const cream = new THREE.Color("#FBE7C6");
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const u = clamp01((pos.getX(i) + 1.05) / 2.1);
    c.lerpColors(amber, cream, u);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geom.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geom;
}

export class ProcessLine {
  readonly group = new THREE.Group();
  readonly furnaceLight: THREE.PointLight;
  readonly tote: ProductHandle;

  private readonly rotorGroup: THREE.Group;
  private readonly counterRotorGroup: THREE.Group;
  private readonly flakesMesh: THREE.InstancedMesh;
  private readonly flakeSeeds: readonly {
    x: number;
    y: number;
    z: number;
    rx: number;
    ry: number;
  }[];
  private readonly bubblePoints: THREE.Points;
  private readonly bubbleSeeds: readonly { x: number; z: number; phase: number }[];
  private readonly filamentLines: THREE.LineSegments;
  private readonly spoolMesh: THREE.Mesh;
  private readonly fabricMesh: THREE.Mesh;
  private readonly mouthMat: THREE.MeshBasicMaterial;
  private readonly ribbonMat: THREE.MeshBasicMaterial;
  private readonly shimmerMesh: THREE.Mesh;
  private readonly furnaceModel: ReturnType<typeof mountGlb>;
  private readonly heatTexture: THREE.DataTexture;
  private readonly paintWear: THREE.DataTexture;
  private readonly contactMap: THREE.DataTexture;

  private readonly dummy = new THREE.Object3D();
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly textureSets: PbrTextureSet[] = [];
  private compactMode = false;

  constructor(parent: THREE.Object3D, compact = false) {
    this.group.name = "O-PROCESS";
    this.compactMode = compact;

    const textureSize = compact ? 64 : 128;
    const metalSet = makeBrushedMetalSet(textureSize, 1, 1);
    const polymerSet = makePolymerSurfaceSet(textureSize, 2, 2);
    const fabricSet = makeFabricPbrSet("canvas", textureSize, 2, 2);
    const paintSet = makePowderCoatSet(textureSize);
    this.paintWear = makeMachineWear(textureSize);
    this.textureSets.push(metalSet, polymerSet, fabricSet, paintSet);

    const metalDark = new THREE.MeshStandardMaterial({
      color: "#4a6668",
      map: this.paintWear,
      normalMap: paintSet.normalMap ?? null,
      normalScale: new THREE.Vector2(0.4, 0.4),
      roughnessMap: paintSet.roughnessMap ?? null,
      roughness: 0.66,
      metalness: 0.34,
      envMapIntensity: 1.05,
    });
    const steelBright = new THREE.MeshStandardMaterial({
      color: "#8FA0AE",
      map: metalSet.map ?? null,
      normalMap: metalSet.normalMap ?? null,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughnessMap: metalSet.roughnessMap ?? null,
      roughness: 0.24,
      metalness: 0.88,
      envMapIntensity: 1.3,
    });
    const tealAccent = new THREE.MeshStandardMaterial({
      color: "#2B7A73",
      normalMap: polymerSet.normalMap ?? null,
      roughnessMap: polymerSet.roughnessMap ?? null,
      roughness: 0.46,
      metalness: 0.16,
    });
    const glassPanelMat = new THREE.MeshStandardMaterial({
      color: "#9DE8D6",
      transparent: true,
      opacity: 0.22,
      roughness: 0.08,
      metalness: 0.1,
      envMapIntensity: 1.35,
      depthWrite: false,
    });
    const floorMat = new THREE.MeshStandardMaterial({
      color: "#0E2221",
      roughness: 0.9,
      metalness: 0.05,
    });
    const floorGeom = new THREE.PlaneGeometry(34, 10);
    floorGeom.rotateX(-Math.PI * 0.5);
    const floor = new THREE.Mesh(floorGeom, floorMat);
    floor.position.set(9, -0.02, 0);
    const shadows = mergeParts(
      PROCESS_STATIONS.map(({ x }) =>
        new THREE.PlaneGeometry(4.1, 2.7).rotateX(-Math.PI / 2).translate(x, -0.01, 0),
      ),
    );
    this.contactMap = makeMachineContact();
    const contactMat = new THREE.MeshBasicMaterial({
      color: "#081817",
      alphaMap: this.contactMap,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    });
    this.geometries.push(floorGeom, shadows);
    this.materials.push(metalDark, steelBright, tealAccent, glassPanelMat, floorMat, contactMat);
    this.group.add(floor, new THREE.Mesh(shadows, contactMat));

    // ------------------------------------------------------------------
    // 01 CACAH (x = 0)
    // ------------------------------------------------------------------
    const cacahGroup = new THREE.Group();
    cacahGroup.position.set(0, 0, 0);

    const funnelGeom = new THREE.CylinderGeometry(1.17, 0.63, 1.25, 4, 1, true)
      .rotateY(Math.PI / 4)
      .scale(1.46, 1, 0.95);
    const funnel = new THREE.Mesh(funnelGeom, metalDark);
    funnel.position.set(0, 2.52, 0);

    const panelGeom = new THREE.PlaneGeometry(2.6, 1.5);
    const panel = new THREE.Mesh(panelGeom, glassPanelMat);
    panel.position.set(0, 1.15, 0.95);

    this.rotorGroup = new THREE.Group();
    this.rotorGroup.name = "crusher-drive-shaft";
    this.rotorGroup.position.set(-0.28, 1.16, 0);
    this.counterRotorGroup = new THREE.Group();
    this.counterRotorGroup.name = "crusher-return-shaft";
    this.counterRotorGroup.position.set(0.28, 1.16, 0);
    const rotorGeom = buildCutterShaft(compact);
    this.rotorGroup.add(new THREE.Mesh(rotorGeom, steelBright));
    this.counterRotorGroup.add(new THREE.Mesh(rotorGeom, steelBright));
    const shredderFrame = buildShredderFrame();

    const trayGeom = new THREE.BoxGeometry(2.4, 0.3, 1.6);
    const tray = new THREE.Mesh(trayGeom, metalDark);
    tray.position.set(0, 0.15, 0);

    const flakeGeom = new THREE.BufferGeometry();
    flakeGeom.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(
        [-0.072, -0.03, 0, -0.034, 0.05, 0, 0.063, 0.067, -0.018, 0.046, -0.052, 0.022],
        3,
      ),
    );
    flakeGeom.setIndex([0, 2, 1, 0, 3, 2]);
    flakeGeom.computeVertexNormals();
    const flakeMat = new THREE.MeshStandardMaterial({
      color: "#CDE8F8",
      roughness: 0.2,
      metalness: 0.1,
      side: THREE.DoubleSide,
    });
    this.flakesMesh = new THREE.InstancedMesh(flakeGeom, flakeMat, PROCESS_COUNTS.flakesHigh);

    const rand = createRng(909);
    const builtFlakes: { x: number; y: number; z: number; rx: number; ry: number }[] = [];
    for (let i = 0; i < PROCESS_COUNTS.flakesHigh; i++) {
      this.flakesMesh.setColorAt(
        i,
        new THREE.Color(i % 5 === 0 ? "#74adad" : i % 3 === 0 ? "#92bacb" : "#ebf9fc"),
      );
      builtFlakes.push({
        x: lerp(-0.95, 0.95, rand()),
        y: lerp(0.32, 0.52, rand()),
        z: lerp(-0.62, 0.62, rand()),
        rx: rand() * Math.PI,
        ry: rand() * Math.PI,
      });
    }
    this.flakeSeeds = builtFlakes;

    this.geometries.push(funnelGeom, panelGeom, rotorGeom, shredderFrame, trayGeom, flakeGeom);
    this.materials.push(flakeMat);
    cacahGroup.add(
      funnel,
      panel,
      this.rotorGroup,
      this.counterRotorGroup,
      tray,
      this.flakesMesh,
      new THREE.Mesh(shredderFrame, metalDark),
    );
    this.group.add(cacahGroup);

    // ------------------------------------------------------------------
    // 02 CUCI (x = 6)
    // ------------------------------------------------------------------
    const cuciGroup = new THREE.Group();
    cuciGroup.position.set(6, 0, 0);

    const tankFloorGeom = new THREE.BoxGeometry(3.2, 0.18, 2.0);
    const tankWallFrontGeom = new THREE.BoxGeometry(3.2, 1.4, 0.14);
    const tankWallSideGeom = new THREE.BoxGeometry(0.14, 1.4, 2.0);
    const tankFloor = new THREE.Mesh(tankFloorGeom, metalDark);
    tankFloor.position.set(0, 0.09, 0);
    const wallBack = new THREE.Mesh(tankWallFrontGeom, metalDark);
    wallBack.position.set(0, 0.7, -0.93);
    const wallFront = new THREE.Mesh(tankWallFrontGeom, glassPanelMat);
    wallFront.position.set(0, 0.7, 0.93);
    const wallLeft = new THREE.Mesh(tankWallSideGeom, steelBright);
    wallLeft.position.set(-1.53, 0.7, 0);
    const wallRight = new THREE.Mesh(tankWallSideGeom, steelBright);
    wallRight.position.set(1.53, 0.7, 0);
    const tankHardware = buildTankHardware(compact);

    const waterGeom = new THREE.BoxGeometry(2.92, 0.84, 1.72);
    const waterMat = new THREE.MeshStandardMaterial({
      color: "#2C9E9A",
      transparent: true,
      opacity: 0.56,
      roughness: 0.12,
      metalness: 0.08,
      envMapIntensity: 1.3,
      normalMap: polymerSet.normalMap ?? null,
      normalScale: new THREE.Vector2(0.15, 0.19),
      depthWrite: false,
    });
    const water = new THREE.Mesh(waterGeom, waterMat);
    water.position.set(0, 0.62, 0);

    const bubblePositions = new Float32Array(PROCESS_COUNTS.bubblesHigh * 3);
    const builtBubbles: { x: number; z: number; phase: number }[] = [];
    for (let i = 0; i < PROCESS_COUNTS.bubblesHigh; i++) {
      const bx = lerp(-1.3, 1.3, rand());
      const bz = lerp(-0.7, 0.7, rand());
      const phase = rand();
      builtBubbles.push({ x: bx, z: bz, phase });
      bubblePositions[i * 3] = bx;
      bubblePositions[i * 3 + 1] = lerp(0.25, 1.02, phase);
      bubblePositions[i * 3 + 2] = bz;
    }
    this.bubbleSeeds = builtBubbles;
    const bubbleGeom = new THREE.BufferGeometry();
    bubbleGeom.setAttribute("position", new THREE.BufferAttribute(bubblePositions, 3));
    const bubbleMat = new THREE.PointsMaterial({
      color: "#E2F7FF",
      size: 0.09,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.bubblePoints = new THREE.Points(bubbleGeom, bubbleMat);

    this.geometries.push(
      tankFloorGeom,
      tankWallFrontGeom,
      tankWallSideGeom,
      waterGeom,
      bubbleGeom,
      tankHardware,
    );
    this.materials.push(waterMat, bubbleMat);
    cuciGroup.add(
      tankFloor,
      wallBack,
      wallFront,
      wallLeft,
      wallRight,
      water,
      this.bubblePoints,
      new THREE.Mesh(tankHardware, metalDark),
    );
    this.group.add(cuciGroup);

    // ------------------------------------------------------------------
    // 03 LEBUR (x = 12) — Satu-satunya area amber (<= 4% layar)
    // ------------------------------------------------------------------
    const leburGroup = new THREE.Group();
    leburGroup.position.set(12, 0, 0);

    const furnaceGeom = buildFurnaceFallback();
    const furnace = new THREE.Mesh(furnaceGeom, metalDark);
    const furnaceAnchor = new THREE.Group();
    furnaceAnchor.add(furnace);
    this.furnaceModel = mountGlb(furnaceAnchor, furnace, "process-furnace.glb", !compact);
    const furnaceHardware = buildFurnaceHardware();

    const mouthGeom = new THREE.PlaneGeometry(1.06, 0.725);
    this.heatTexture = makeFurnaceHeat();
    this.mouthMat = new THREE.MeshBasicMaterial({ color: "#F6B35A", map: this.heatTexture });
    const mouth = new THREE.Mesh(mouthGeom, this.mouthMat);
    mouth.position.set(0, 1.15, 0.626);

    this.furnaceLight = new THREE.PointLight("#F6B35A", 2.2, 4.2);
    this.furnaceLight.position.set(0, 1.15, 1.4);

    const ribbonGeom = buildMeltRibbonGeometry();
    this.ribbonMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
    });
    const ribbon = new THREE.Mesh(ribbonGeom, this.ribbonMat);
    ribbon.position.set(3.2, 1.05, 0);

    const shimmerGeom = new THREE.PlaneGeometry(1.4, 0.9);
    const shimmerMat = new THREE.MeshBasicMaterial({
      color: "#c0c9c3",
      alphaMap: this.heatTexture,
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
    });
    this.shimmerMesh = new THREE.Mesh(shimmerGeom, shimmerMat);
    this.shimmerMesh.position.set(0, 2.65, 0.9);

    this.geometries.push(furnaceGeom, mouthGeom, furnaceHardware, ribbonGeom, shimmerGeom);
    this.materials.push(this.mouthMat, this.ribbonMat, shimmerMat);
    leburGroup.add(
      furnaceAnchor,
      mouth,
      this.furnaceLight,
      new THREE.Mesh(furnaceHardware, metalDark),
      ribbon,
      this.shimmerMesh,
    );
    this.group.add(leburGroup);

    // ------------------------------------------------------------------
    // 04 CETAK (x = 18)
    // ------------------------------------------------------------------
    const cetakGroup = new THREE.Group();
    cetakGroup.position.set(18, 0, 0);

    const spinneretGeom = buildSpinneretSupport();
    const spinneret = new THREE.Mesh(spinneretGeom, steelBright);

    const filamentPositions = new Float32Array(PROCESS_COUNTS.filamentsHigh * 6);
    for (let i = 0; i < PROCESS_COUNTS.filamentsHigh; i++) {
      const u = (i / (PROCESS_COUNTS.filamentsHigh - 1)) * 2 - 1;
      const baseIdx = i * 6;
      filamentPositions[baseIdx] = -1.8 + u * 0.32;
      filamentPositions[baseIdx + 1] = 1.75;
      filamentPositions[baseIdx + 2] = Math.sin(i * 1.7) * 0.25;
      filamentPositions[baseIdx + 3] = -0.8;
      filamentPositions[baseIdx + 4] = 1.05 + u * 0.2;
      filamentPositions[baseIdx + 5] = Math.cos(i * 1.3) * 0.4;
    }
    const filamentGeom = new THREE.BufferGeometry();
    filamentGeom.setAttribute("position", new THREE.BufferAttribute(filamentPositions, 3));
    const filamentMat = new THREE.LineBasicMaterial({ color: "#DCE8F0" });
    this.filamentLines = new THREE.LineSegments(filamentGeom, filamentMat);

    const spoolGeom = new THREE.LatheGeometry(
      [
        [0, -0.57],
        [0.52, -0.57],
        [0.53, -0.52],
        [0.38, -0.52],
        [0.38, 0.52],
        [0.53, 0.52],
        [0.52, 0.57],
        [0, 0.57],
      ].map(([x, y]) => new THREE.Vector2(x, y)),
      compact ? 12 : 20,
    );
    spoolGeom.rotateX(Math.PI * 0.5);
    this.spoolMesh = new THREE.Mesh(spoolGeom, tealAccent);
    this.spoolMesh.position.set(-0.7, 1.05, 0);

    const fabricGeom = new THREE.PlaneGeometry(2.4, 1.6);
    fabricGeom.rotateX(-Math.PI * 0.5);
    const fabricMat = new THREE.MeshStandardMaterial({
      color: "#2A7F78",
      map: fabricSet.map ?? null,
      normalMap: fabricSet.normalMap ?? null,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: fabricSet.roughnessMap ?? null,
      roughness: 0.78,
      side: THREE.DoubleSide,
    });
    this.fabricMesh = new THREE.Mesh(fabricGeom, fabricMat);
    this.fabricMesh.position.set(0.35, 0.82, 0);

    this.tote = createToteProduct();
    this.tote.group.position.set(1.2, 0.8, 0);
    this.tote.group.scale.setScalar(0.5);

    this.geometries.push(spinneretGeom, filamentGeom, spoolGeom, fabricGeom);
    this.materials.push(filamentMat, fabricMat);
    cetakGroup.add(spinneret, this.filamentLines, this.spoolMesh, this.fabricMesh, this.tote.group);
    this.group.add(cetakGroup);

    parent.add(this.group);
    this.setCompactMode(compact);
    this.update(0);
  }

  setCompactMode(compact: boolean): void {
    this.compactMode = compact;
    this.flakesMesh.count = compact ? PROCESS_COUNTS.flakesCompact : PROCESS_COUNTS.flakesHigh;
    this.bubblePoints.geometry.setDrawRange(
      0,
      compact ? PROCESS_COUNTS.bubblesCompact : PROCESS_COUNTS.bubblesHigh,
    );
    this.filamentLines.geometry.setDrawRange(
      0,
      (compact ? PROCESS_COUNTS.filamentsCompact : PROCESS_COUNTS.filamentsHigh) * 2,
    );
  }

  getFlakeCount(): number {
    return this.flakesMesh.count;
  }

  getBubbleCount(): number {
    return this.compactMode ? PROCESS_COUNTS.bubblesCompact : PROCESS_COUNTS.bubblesHigh;
  }

  getFilamentCount(): number {
    return this.compactMode ? PROCESS_COUNTS.filamentsCompact : PROCESS_COUNTS.filamentsHigh;
  }

  update(t: number, motionTime = 0): void {
    const progress = clamp01(t);

    // 01 Cacah: putar rotor & pancarkan serpihan setelah botol masuk
    const shaftAngle = progress * Math.PI * 10 + motionTime * 1.8;
    this.rotorGroup.rotation.z = -shaftAngle;
    this.counterRotorGroup.rotation.z = shaftAngle + 0.23;
    this.rotorGroup.position.y = this.counterRotorGroup.position.y =
      1.16 + Math.sin(progress * 133 + motionTime * 18) * 0.007;
    const flakeReveal = smoothstep(0.06, 0.22, progress);
    for (let i = 0; i < this.flakesMesh.count; i++) {
      const s = this.flakeSeeds[i]!;
      const drop = clamp01(flakeReveal * 1.3 - (i % 10) * 0.03);
      this.dummy.position.set(s.x, lerp(1.2, s.y, drop), s.z);
      this.dummy.rotation.set(s.rx + progress * 2, s.ry, 0);
      this.dummy.scale.setScalar(drop > 0.02 ? 1 : 0.001);
      this.dummy.updateMatrix();
      this.flakesMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.flakesMesh.instanceMatrix.needsUpdate = true;

    // 02 Cuci: gelembung naik di tangki
    const activeBubbles = this.getBubbleCount();
    const bAttr = this.bubblePoints.geometry.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < activeBubbles; i++) {
      const b = this.bubbleSeeds[i]!;
      const yCycle = (b.phase + progress * 4 + motionTime * 0.28) % 1;
      bAttr.setXYZ(i, b.x, lerp(0.24, 1.02, yCycle), b.z);
    }
    bAttr.needsUpdate = true;

    // 03 Lebur: puncak amber di t = 0.5
    const furnacePeak = Math.sin(clamp01((progress - 0.34) / 0.34) * Math.PI);
    const activeGlow = progress >= 0.34 && progress <= 0.68 ? furnacePeak : 0.25;
    this.furnaceLight.intensity = lerp(0.6, 2.2, activeGlow);
    this.mouthMat.color.set("#F6B35A").multiplyScalar(lerp(0.92, 1.65, activeGlow));
    this.ribbonMat.opacity = lerp(0.7, 1.0, activeGlow);
    this.shimmerMesh.position.y = 2.65 + Math.sin(progress * Math.PI * 6) * 0.04;

    // 04 Cetak: gulung benang -> kain -> tote bag
    this.spoolMesh.rotation.z = -progress * Math.PI * 8 - motionTime * 1.05;
    const printReveal = smoothstep(0.62, 0.92, progress);
    this.fabricMesh.scale.x = lerp(0.35, 1.0, printReveal);
    this.tote.group.scale.setScalar(lerp(0.28, 0.58, printReveal));
    this.tote.group.rotation.y = lerp(-0.3, 0.35, printReveal);
  }

  reset(): void {
    this.group.visible = true;
    this.update(0);
  }

  dispose(): void {
    this.furnaceModel.dispose();
    this.heatTexture.dispose();
    this.paintWear.dispose();
    this.contactMap.dispose();
    this.flakesMesh.dispose();
    this.group.removeFromParent();
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    for (const s of this.textureSets) s.dispose();
    this.tote.dispose();
  }
}
