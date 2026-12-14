// Everything that never moves (halls, walls, terraces, statues) is poured
// into a handful of big meshes, one per material, so a phone draws the whole
// palace in about ten draw calls. A Batch collects triangles with a color per
// vertex; build() turns it into one mesh.

import * as THREE from 'three';

export type MaterialKey = 'flat' | 'roof' | 'stone' | 'paving' | 'wall' | 'door' | 'dancheong' | 'glow';

type Bucket = { positions: number[]; normals: number[]; colors: number[]; uvs: number[]; indices: number[] };

const scratchColor = new THREE.Color();
const scratchVector = new THREE.Vector3();
const scratchNormal = new THREE.Vector3();
const normalMatrix = new THREE.Matrix3();

export class Batch {
  private readonly buckets = new Map<MaterialKey, Bucket>();

  /** Record only triangles added between a landmark's start and end.
   * Reuse its silhouette and doorways for the additive light pass. */
  startProjection() {
    const starts = new Map([...this.buckets].map(([key,b])=>[key,b.indices.length]));
    return (centerZ:number) => {
      const points:number[]=[];
      for(const [key,b] of this.buckets){
        for(let i=starts.get(key)??0;i<b.indices.length;i+=3){
          const a=b.indices[i]*3, d=b.indices[i+1]*3, e=b.indices[i+2]*3;
          if(Math.max(b.positions[a+2],b.positions[d+2],b.positions[e+2])<=centerZ) continue;
          for(const j of [a,d,e]) points.push(b.positions[j],b.positions[j+1],b.positions[j+2]);
        }
      }
      const g=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
      g.computeBoundingSphere();
      return g;
    };
  }

  private bucket(key: MaterialKey): Bucket {
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = { positions: [], normals: [], colors: [], uvs: [], indices: [] };
      this.buckets.set(key, bucket);
    }
    return bucket;
  }

  /** Appends a three.js geometry, moved by `matrix`, tinted `color`. Its own uvs are kept (scaled by uvScale). */
  add(key: MaterialKey, geometry: THREE.BufferGeometry, matrix: THREE.Matrix4, color: THREE.ColorRepresentation, uvScale: [number, number] = [1, 1], bakeLight = false): void {
    const bucket = this.bucket(key);
    const source = geometry.index ? geometry.toNonIndexed() : geometry;
    const position = source.getAttribute('position');
    const normal = source.getAttribute('normal');
    const uv = source.getAttribute('uv');
    const base = bucket.positions.length / 3;
    scratchColor.set(color);
    normalMatrix.getNormalMatrix(matrix);
    for (let index = 0; index < position.count; index++) {
      scratchVector.fromBufferAttribute(position, index).applyMatrix4(matrix);
      bucket.positions.push(scratchVector.x, scratchVector.y, scratchVector.z);
      if (normal) scratchNormal.fromBufferAttribute(normal, index).applyMatrix3(normalMatrix).normalize();
      else scratchNormal.set(0, 1, 0);
      bucket.normals.push(scratchNormal.x, scratchNormal.y, scratchNormal.z);
      // Soft top light for self-lit winter decorations, independent of night exposure.
      const light = bakeLight ? .65 + .32 * scratchNormal.y - .12 * scratchNormal.x : 1;
      bucket.colors.push(scratchColor.r*light, scratchColor.g*light, scratchColor.b*light);
      bucket.uvs.push(uv ? uv.getX(index) * uvScale[0] : 0, uv ? uv.getY(index) * uvScale[1] : 0);
      bucket.indices.push(base + index);
    }
    if (source !== geometry) source.dispose();
  }

  /**
   * A box given by its center and size. Its texture repeats once per
   * `tile` meters on every face, so a long wall and a short one show the
   * same size of stones.
   */
  box(
    key: MaterialKey,
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    color: THREE.ColorRepresentation,
    options: { tile?: number; tileV?: number; topColor?: THREE.ColorRepresentation; skipBottom?: boolean; rotY?: number } = {},
  ): void {
    const bucket = this.bucket(key);
    const tile = options.tile ?? 2;
    const tileV = options.tileV ?? tile;
    const hx = sx / 2;
    const hy = sy / 2;
    const hz = sz / 2;
    const cos = Math.cos(options.rotY ?? 0);
    const sin = Math.sin(options.rotY ?? 0);
    const side = scratchColor.set(color).clone();
    const top = options.topColor !== undefined ? new THREE.Color(options.topColor) : side;
    // corner(dx, dy, dz) in local space, then turned around y and moved.
    const push = (dx: number, dy: number, dz: number, nx: number, ny: number, nz: number, u: number, v: number, tint: THREE.Color) => {
      bucket.positions.push(cx + dx * cos + dz * sin, cy + dy, cz - dx * sin + dz * cos);
      bucket.normals.push(nx * cos + nz * sin, ny, -nx * sin + nz * cos);
      bucket.colors.push(tint.r, tint.g, tint.b);
      // Upright faces repeat every tile x tileV; the top and bottom every tile x tile.
      bucket.uvs.push(u / tile, v / (ny === 0 ? tileV : tile));
    };
    const quad = (
      a: [number, number, number],
      b: [number, number, number],
      c: [number, number, number],
      d: [number, number, number],
      normal: [number, number, number],
      uLength: number,
      vLength: number,
      tint: THREE.Color,
    ) => {
      const base = bucket.positions.length / 3;
      push(a[0], a[1], a[2], normal[0], normal[1], normal[2], 0, 0, tint);
      push(b[0], b[1], b[2], normal[0], normal[1], normal[2], uLength, 0, tint);
      push(c[0], c[1], c[2], normal[0], normal[1], normal[2], uLength, vLength, tint);
      push(d[0], d[1], d[2], normal[0], normal[1], normal[2], 0, vLength, tint);
      bucket.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };
    // +z (south) and -z (north)
    quad([-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz], [0, 0, 1], sx, sy, side);
    quad([hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz], [0, 0, -1], sx, sy, side);
    // +x (east) and -x (west)
    quad([hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz], [1, 0, 0], sz, sy, side);
    quad([-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz], [-1, 0, 0], sz, sy, side);
    // top, bottom
    quad([-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz], [0, 1, 0], sx, sz, top);
    if (!options.skipBottom) quad([-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz], [0, -1, 0], sx, sz, side);
  }

  /** A flat quad lying on the ground (y up), for paving and painted markings. */
  ground(key: MaterialKey, x0: number, x1: number, z0: number, z1: number, y: number, color: THREE.ColorRepresentation, tile = 2): void {
    const bucket = this.bucket(key);
    const base = bucket.positions.length / 3;
    scratchColor.set(color);
    const corners: Array<[number, number]> = [
      [x0, z1],
      [x1, z1],
      [x1, z0],
      [x0, z0],
    ];
    for (const [x, z] of corners) {
      bucket.positions.push(x, y, z);
      bucket.normals.push(0, 1, 0);
      bucket.colors.push(scratchColor.r, scratchColor.g, scratchColor.b);
      bucket.uvs.push(x / tile, -z / tile);
    }
    bucket.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** Raw triangles: positions as xyz triples, one color for all, normals worked out per triangle unless given. */
  triangles(key: MaterialKey, positions: number[], color: THREE.ColorRepresentation, uvs?: number[], normals?: number[]): void {
    const bucket = this.bucket(key);
    const base = bucket.positions.length / 3;
    scratchColor.set(color);
    const count = positions.length / 3;
    for (let index = 0; index < count; index += 3) {
      const ax = positions[index * 3];
      const ay = positions[index * 3 + 1];
      const az = positions[index * 3 + 2];
      const bx = positions[index * 3 + 3];
      const by = positions[index * 3 + 4];
      const bz = positions[index * 3 + 5];
      const cx = positions[index * 3 + 6];
      const cy = positions[index * 3 + 7];
      const cz = positions[index * 3 + 8];
      let nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
      let ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
      let nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      const length = Math.hypot(nx, ny, nz) || 1;
      nx /= length;
      ny /= length;
      nz /= length;
      for (let corner = 0; corner < 3; corner++) {
        const at = (index + corner) * 3;
        bucket.positions.push(positions[at], positions[at + 1], positions[at + 2]);
        if (normals) bucket.normals.push(normals[at], normals[at + 1], normals[at + 2]);
        else bucket.normals.push(nx, ny, nz);
        bucket.colors.push(scratchColor.r, scratchColor.g, scratchColor.b);
        bucket.uvs.push(uvs ? uvs[(index + corner) * 2] : 0, uvs ? uvs[(index + corner) * 2 + 1] : 0);
        bucket.indices.push(base + index + corner);
      }
    }
  }

  /** One mesh per material that got something. */
  build(materials: Record<MaterialKey, THREE.Material>): THREE.Mesh[] {
    const meshes: THREE.Mesh[] = [];
    for (const [key, bucket] of this.buckets) {
      if (bucket.indices.length === 0) continue;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(bucket.positions, 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(bucket.normals, 3));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(bucket.colors, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(bucket.uvs, 2));
      geometry.setIndex(bucket.indices);
      geometry.computeBoundingSphere();
      const mesh = new THREE.Mesh(geometry, materials[key]);
      mesh.name = `static:${key}`;
      mesh.matrixAutoUpdate = false;
      meshes.push(mesh);
    }
    this.buckets.clear();
    return meshes;
  }

  /** Everything added under one key as a bare geometry (for instanced meshes and avatars). */
  geometry(key: MaterialKey = 'flat'): THREE.BufferGeometry {
    const bucket = this.bucket(key);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(bucket.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(bucket.normals, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(bucket.colors, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(bucket.uvs, 2));
    geometry.setIndex(bucket.indices);
    geometry.computeBoundingSphere();
    this.buckets.delete(key);
    return geometry;
  }

  get vertexCount(): number {
    let count = 0;
    for (const bucket of this.buckets.values()) count += bucket.positions.length / 3;
    return count;
  }
}

/** A matrix from position, rotation (Euler XYZ) and scale, for Batch.add. */
export function trs(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx): THREE.Matrix4 {
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
}
