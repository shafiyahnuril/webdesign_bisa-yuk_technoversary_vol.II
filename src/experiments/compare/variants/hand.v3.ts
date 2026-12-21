import { Object3D } from "three";

// Tempatkan grip pada posisi dasar botol di dalam root tangan.
export const grip = new Object3D();

export async function build(): Promise<{ root: Object3D; dispose(): void }> {
  throw new Error("belum dibuat");
}
