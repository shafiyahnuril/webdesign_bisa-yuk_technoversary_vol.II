import * as THREE from "three";
import { Bins } from "../../stage/objects/bins";
import { Bottle } from "../../stage/objects/bottle";
import { CoralReef } from "../../stage/objects/coral";
import { Hand } from "../../stage/objects/hand";
import { createPier } from "../../stage/objects/pier";
import { QUALITY_PRESETS } from "../../stage/quality";
import { disposeObject } from "../../stage/util/dispose";

export type CompareObject = "hand" | "pier" | "bins" | "coral";
export type CompareVariant = "1" | "2" | "3" | "4";

interface Asset {
  root: THREE.Object3D;
  dispose(): void;
}

type AssetBuilder = () => Promise<Asset>;
type HandVariant = { build: AssetBuilder; grip: THREE.Object3D };

function mountBottle(asset: Asset, grip: THREE.Object3D): Asset {
  if (asset.root.getObjectById(grip.id) !== grip) {
    asset.dispose();
    throw new Error("Jangkar grip harus berada di dalam root tangan");
  }

  const root = new THREE.Group();
  root.add(asset.root);
  const bottle = new Bottle(root, QUALITY_PRESETS.high);
  // Pose tegak B2 sebelum minum, relatif terhadap pangkal tangan.
  grip.getWorldPosition(bottle.group.position);
  bottle.group.rotation.y = Math.PI * 1.2;
  bottle.setLevel(0.85);
  bottle.attachToHand(grip, true);

  return {
    root,
    dispose() {
      bottle.dispose();
      asset.dispose();
    },
  };
}

async function buildHand() {
  const hand = new Hand(new THREE.Group());
  hand.group.visible = true;
  hand.group.position.set(0, 0, 0);
  hand.setPose("GRIP", "GRIP", 1);
  return mountBottle({ root: hand.group, dispose: () => hand.dispose() }, hand.palmAnchor);
}

async function buildHandVariant(load: () => Promise<HandVariant>) {
  const variant = await load();
  const asset = await variant.build();
  return mountBottle(asset, variant.grip);
}

async function buildPier() {
  const root = createPier(new THREE.Group());
  return { root, dispose: () => disposeObject(root) };
}

async function buildBins() {
  const bins = new Bins(new THREE.Group());
  return { root: bins.group, dispose: () => bins.dispose() };
}

async function buildCoral() {
  const coral = new CoralReef(new THREE.Group());
  return { root: coral.group, dispose: () => disposeObject(coral.group) };
}

export const registry: Record<CompareObject, Record<CompareVariant, AssetBuilder>> = {
  hand: {
    1: buildHand,
    2: () => buildHandVariant(() => import("./variants/hand.v2")),
    3: () => buildHandVariant(() => import("./variants/hand.v3")),
    4: () => buildHandVariant(() => import("./variants/hand.v4")),
  },
  pier: {
    1: buildPier,
    2: async () => (await import("./variants/pier.v2")).build(),
    3: async () => (await import("./variants/pier.v3")).build(),
    4: async () => (await import("./variants/pier.v4")).build(),
  },
  bins: {
    1: buildBins,
    2: async () => (await import("./variants/bins.v2")).build(),
    3: async () => (await import("./variants/bins.v3")).build(),
    4: async () => (await import("./variants/bins.v4")).build(),
  },
  coral: {
    1: buildCoral,
    2: async () => (await import("./variants/coral.v2")).build(),
    3: async () => (await import("./variants/coral.v3")).build(),
    4: async () => (await import("./variants/coral.v4")).build(),
  },
};
