import * as THREE from "three";
import { HAND_COLOR } from "../../../../stage/objects/hand";

type Section = readonly [y: number, x: number, depth: number, width: number];
type DigitRow = readonly [x: number, y: number, z: number, height: number, depth: number];
type Digit = {
  first: number;
  angle: number;
  rows: readonly DigitRow[];
  nailSide: 1 | -1;
};

const sides = 16;
const skin = new THREE.Color(HAND_COLOR);
const knuckle = new THREE.Color("#b78776");
const pad = new THREE.Color("#dfbba4");
const nailBed = new THREE.Color("#cfa398");
const nailEdge = new THREE.Color("#e2c4b2");
const up = new THREE.Vector3(0, 1, 0);

// Potongan melintang dari ujung lengan ke kepala metakarpal.
const sections: readonly Section[] = [
  [-1.657, 3.3, 0.02, 0.02],
  [-1.63, 3.31, 0.095, 0.082],
  [-1.56, 3.272, 0.19, 0.143],
  [-1.46, 3.188, 0.308, 0.188],
  [-1.33, 2.995, 0.436, 0.197],
  [-1.12, 2.604, 0.44, 0.198],
  [-0.9, 2.15, 0.421, 0.195],
  [-0.7, 1.74, 0.412, 0.181],
  [-0.49, 1.31, 0.37, 0.168],
  [-0.3, 0.92, 0.34, 0.15],
  [-0.16, 0.63, 0.3, 0.139],
  [-0.06, 0.43, 0.255, 0.148],
  [0.015, 0.3, 0.212, 0.183],
  [0.087, 0.17, 0.22, 0.246],
  [0.151, 0.098, 0.22, 0.296],
  [0.219, 0.054, 0.204, 0.34],
  [0.25, 0.036, 0.2, 0.353],
  [0.322, 0.02, 0.191, 0.378],
  [0.395, 0.013, 0.18, 0.39],
  [0.433, 0.01, 0.175, 0.397],
  [0.509, 0.003, 0.168, 0.407],
  [0.582, -0.004, 0.166, 0.416],
  [0.623, -0.009, 0.163, 0.42],
  [0.696, -0.015, 0.16, 0.415],
  [0.77, -0.024, 0.151, 0.398],
  [0.823, -0.029, 0.137, 0.369],
  [0.876, -0.041, 0.108, 0.286],
  [0.911, -0.057, 0.069, 0.174],
  [0.925, -0.062, 0.018, 0.044],
];

// Setiap ruas mempunyai perubahan arah, bantalan dan penyempitan sebelum sendi berikutnya.
const fingerProfile: readonly DigitRow[] = [
  [-0.162, 0.0, -0.385, 0.084, 0.093],
  [-0.223, -0.001, -0.363, 0.083, 0.085],
  [-0.293, -0.001, -0.346, 0.076, 0.075],
  [-0.36, 0.003, -0.367, 0.079, 0.08],
  [-0.402, 0.002, -0.376, 0.074, 0.075],
  [-0.463, -0.004, -0.39, 0.064, 0.068],
  [-0.521, -0.007, -0.409, 0.073, 0.091],
  [-0.559, -0.013, -0.397, 0.063, 0.072],
  [-0.612, -0.021, -0.374, 0.057, 0.066],
  [-0.651, -0.028, -0.358, 0.06, 0.064],
  [-0.691, -0.038, -0.333, 0.056, 0.06],
  [-0.714, -0.044, -0.307, 0.039, 0.043],
  [-0.73, -0.048, -0.285, 0.016, 0.016],
];

const fingers = [
  { first: 24, y: 0.755, size: 0.98, tip: 0.014, lift: 0.018 },
  { first: 20, y: 0.536, size: 1.03, tip: 0.0, lift: 0.018 },
  { first: 17, y: 0.324, size: 0.95, tip: 0.019, lift: 0.022 },
  { first: 14, y: 0.154, size: 0.82, tip: 0.06, lift: 0.038 },
] as const;

const digits: Digit[] = fingers.map(({ first, y, size, tip, lift }) => ({
  first: first - 1,
  angle: 4,
  rows: fingerProfile.map(([x, dy, z, height, depth], i) => [
    x + (tip * i) / (fingerProfile.length - 1),
    y +
      dy +
      (lift * i) / (fingerProfile.length - 1) +
      0.05 * (0.41 - y) * Math.sin((Math.PI * i) / (fingerProfile.length - 1)),
    z + ((1 - size) * (fingerProfile.length - 1 - i) * 0.12) / fingerProfile.length,
    height * size,
    depth * size,
  ]),
  nailSide: 1,
}));

digits.push({
  first: 18,
  angle: 10,
  rows: [
    [-0.163, 0.503, 0.35, 0.121, 0.103],
    [-0.218, 0.57, 0.374, 0.107, 0.098],
    [-0.274, 0.64, 0.381, 0.09, 0.089],
    [-0.326, 0.683, 0.399, 0.087, 0.104],
    [-0.376, 0.711, 0.382, 0.076, 0.077],
    [-0.417, 0.735, 0.386, 0.074, 0.075],
    [-0.454, 0.754, 0.386, 0.074, 0.074],
    [-0.49, 0.763, 0.381, 0.069, 0.075],
    [-0.53, 0.765, 0.377, 0.065, 0.069],
    [-0.564, 0.757, 0.37, 0.058, 0.067],
    [-0.59, 0.746, 0.358, 0.051, 0.057],
    [-0.612, 0.736, 0.349, 0.034, 0.042],
    [-0.625, 0.727, 0.34, 0.015, 0.017],
  ],
  nailSide: -1,
});

class Surface {
  readonly points: THREE.Vector3[] = [];
  private readonly colors: number[] = [];
  private readonly uvs: number[] = [];
  private readonly indices: number[] = [];

  vertex(point: THREE.Vector3, color: THREE.Color): number {
    this.uvs.push(point.x * 0.84 + point.z * 0.42, point.y * 1.15 + point.z * 0.51);
    this.colors.push(color.r, color.g, color.b);
    return this.points.push(point) - 1;
  }

  quad(a: number, b: number, c: number, d: number) {
    this.indices.push(a, b, c, a, c, d);
  }

  cap(ring: number[], reverse: boolean) {
    const vertices = reverse ? [...ring].reverse() : ring;
    for (let i = 1; i < vertices.length - 1; i++) {
      this.indices.push(vertices[0]!, vertices[i]!, vertices[i + 1]!);
    }
  }

  geometry(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(
        this.points.flatMap((point) => point.toArray()),
        3,
      ),
    );
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    return geometry;
  }
}

function buildPalm(surface: Surface): number[][] {
  const rings = sections.map(([y, x, depth, width], index) =>
    Array.from({ length: sides }, (_, j) => {
      const angle = (j / sides) * Math.PI * 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const palm = THREE.MathUtils.smoothstep(y, 0.06, 0.35);
      const power = 1 - palm * 0.13;
      const contour = 1 + 0.043 * Math.cos(angle * 3 + y * 1.5) * Math.sin(index * 0.32);
      const point = new THREE.Vector3(
        x + Math.sign(cos) * Math.abs(cos) ** power * depth * contour,
        y,
        -Math.sign(sin) * Math.abs(sin) ** power * width * contour,
      );
      const coloration = 0.2 + 0.12 * Math.sin(5 * y + 3 * angle) + 0.08 * Math.cos(11 * y + angle);
      return surface.vertex(
        point,
        skin
          .clone()
          .lerp(knuckle, coloration)
          .lerp(pad, palm * 0.13),
      );
    }),
  );

  for (let i = 0; i < rings.length - 1; i++) {
    const lower = rings[i]!;
    const upper = rings[i + 1]!;
    for (let j = 0; j < sides; j++) {
      const opening = digits.some(
        ({ first, angle }) => i >= first && i < first + 2 && j >= angle && j < angle + 3,
      );
      if (opening) continue;
      const next = (j + 1) % sides;
      surface.quad(lower[j]!, lower[next]!, upper[next]!, upper[j]!);
    }
  }
  surface.cap(rings[0]!, true);
  surface.cap(rings[rings.length - 1]!, false);
  return rings;
}

function opening(rings: number[][], { first, angle }: Digit): number[] {
  const bottom = rings[first]!;
  const middle = rings[first + 1]!;
  const top = rings[first + 2]!;
  // Urutan keliling mengikuti lubang telapak agar normal kulit tersambung.
  return [
    ...bottom.slice(angle, angle + 4),
    middle[angle + 3]!,
    ...top.slice(angle, angle + 4).reverse(),
    middle[angle]!,
  ];
}

function buildDigit(surface: Surface, nails: Surface, digit: Digit, base: number[]) {
  const centers = digit.rows.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const root = new THREE.Vector3();
  for (const index of base) root.add(surface.points[index]!);
  root.divideScalar(base.length);

  const frames = digit.rows.map(([, , , height, depth], i) => {
    const center = centers[i]!;
    const ahead = centers[i + 1] ?? center;
    const behind = centers[i - 1] ?? root;
    const tangent = ahead.clone().sub(behind).normalize();
    const side = new THREE.Vector3().crossVectors(tangent, up).normalize();
    const vertical = new THREE.Vector3().crossVectors(side, tangent);
    return {
      vertical,
      side,
      sample(angle: number, offset = 0) {
        return center
          .clone()
          .addScaledVector(vertical, (height + offset) * Math.cos(angle))
          .addScaledVector(side, (depth + offset) * Math.sin(angle));
      },
    };
  });

  const initial = frames[0]!;
  const radial = surface.points[base[0]!]!.clone().sub(root);
  const phase = Math.atan2(radial.dot(initial.side), radial.dot(initial.vertical));
  const rings = frames.map((frame, row) =>
    base.map((_, i) => {
      const angle = phase + (i / base.length) * Math.PI * 2;
      const joint = Math.exp(-((row - 3) ** 2)) + Math.exp(-((row - 6) ** 2));
      const dorsal = (1 + Math.sin(angle) * digit.nailSide) * 0.5;
      const color = skin.clone().lerp(knuckle, joint * (0.21 + 0.22 * dorsal));
      return surface.vertex(frame.sample(angle), color.lerp(pad, 0.15 * (1 - dorsal)));
    }),
  );

  let lower = base;
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const next = (i + 1) % ring.length;
      surface.quad(lower[i]!, lower[next]!, ring[next]!, ring[i]!);
    }
    lower = ring;
  }
  surface.cap(lower, false);

  const nailWidths = [0.45, 0.67, 0.76, 0.52];
  const plate = frames.slice(8, 12).map((frame, row) =>
    Array.from({ length: 7 }, (_, i) => {
      const u = i / 6;
      const angle = (Math.PI / 2) * digit.nailSide + (u * 2 - 1) * nailWidths[row]!;
      const thickness = 0.0025 + 0.004 * Math.sin(Math.PI * u);
      const color = nailBed.clone().lerp(nailEdge, row === 3 ? 0.66 : 0.12 * row);
      return nails.vertex(frame.sample(angle, thickness), color);
    }),
  );
  for (let row = 0; row < plate.length - 1; row++) {
    for (let i = 0; i < plate[row]!.length - 1; i++) {
      nails.quad(
        plate[row]![i]!,
        plate[row]![i + 1]!,
        plate[row + 1]![i + 1]!,
        plate[row + 1]![i]!,
      );
    }
  }
}

export function makeGripGeometry() {
  const skinSurface = new Surface();
  const nailSurface = new Surface();
  const rings = buildPalm(skinSurface);
  for (const digit of digits) buildDigit(skinSurface, nailSurface, digit, opening(rings, digit));
  return { skin: skinSurface.geometry(), nails: nailSurface.geometry() };
}
