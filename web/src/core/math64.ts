/**
 * Minimal float64 linear algebra for CPU-side scene composition.
 * Three.js math types are also float64 in JS, but these types make the
 * "this value is double precision and must not be sent to the GPU as-is"
 * contract explicit, and keep the frame graph independent of Three.js.
 */

export class Vec3d {
  constructor(
    public x = 0,
    public y = 0,
    public z = 0,
  ) {}

  set(x: number, y: number, z: number): this {
    this.x = x;
    this.y = y;
    this.z = z;
    return this;
  }
  copy(v: Vec3d): this {
    return this.set(v.x, v.y, v.z);
  }
  clone(): Vec3d {
    return new Vec3d(this.x, this.y, this.z);
  }
  add(v: Vec3d): this {
    return this.set(this.x + v.x, this.y + v.y, this.z + v.z);
  }
  sub(v: Vec3d): this {
    return this.set(this.x - v.x, this.y - v.y, this.z - v.z);
  }
  scale(s: number): this {
    return this.set(this.x * s, this.y * s, this.z * s);
  }
  length(): number {
    return Math.hypot(this.x, this.y, this.z);
  }
  distanceTo(v: Vec3d): number {
    return Math.hypot(this.x - v.x, this.y - v.y, this.z - v.z);
  }
}

/** 3×3 matrix, row-major named fields (avoids unchecked index access). */
export class Mat3d {
  constructor(
    public m00 = 1,
    public m01 = 0,
    public m02 = 0,
    public m10 = 0,
    public m11 = 1,
    public m12 = 0,
    public m20 = 0,
    public m21 = 0,
    public m22 = 1,
  ) {}

  static identity(): Mat3d {
    return new Mat3d();
  }

  /** Rotation about a unit axis by `angle` radians (Rodrigues). */
  static fromAxisAngle(ax: number, ay: number, az: number, angle: number): Mat3d {
    const n = Math.hypot(ax, ay, az);
    const x = ax / n;
    const y = ay / n;
    const z = az / n;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const t = 1 - c;
    return new Mat3d(
      t * x * x + c,
      t * x * y - s * z,
      t * x * z + s * y,
      t * x * y + s * z,
      t * y * y + c,
      t * y * z - s * x,
      t * x * z - s * y,
      t * y * z + s * x,
      t * z * z + c,
    );
  }

  copy(m: Mat3d): this {
    this.m00 = m.m00;
    this.m01 = m.m01;
    this.m02 = m.m02;
    this.m10 = m.m10;
    this.m11 = m.m11;
    this.m12 = m.m12;
    this.m20 = m.m20;
    this.m21 = m.m21;
    this.m22 = m.m22;
    return this;
  }

  clone(): Mat3d {
    return new Mat3d().copy(this);
  }

  /** this = a · b */
  multiplyMatrices(a: Mat3d, b: Mat3d): this {
    const r00 = a.m00 * b.m00 + a.m01 * b.m10 + a.m02 * b.m20;
    const r01 = a.m00 * b.m01 + a.m01 * b.m11 + a.m02 * b.m21;
    const r02 = a.m00 * b.m02 + a.m01 * b.m12 + a.m02 * b.m22;
    const r10 = a.m10 * b.m00 + a.m11 * b.m10 + a.m12 * b.m20;
    const r11 = a.m10 * b.m01 + a.m11 * b.m11 + a.m12 * b.m21;
    const r12 = a.m10 * b.m02 + a.m11 * b.m12 + a.m12 * b.m22;
    const r20 = a.m20 * b.m00 + a.m21 * b.m10 + a.m22 * b.m20;
    const r21 = a.m20 * b.m01 + a.m21 * b.m11 + a.m22 * b.m21;
    const r22 = a.m20 * b.m02 + a.m21 * b.m12 + a.m22 * b.m22;
    this.m00 = r00;
    this.m01 = r01;
    this.m02 = r02;
    this.m10 = r10;
    this.m11 = r11;
    this.m12 = r12;
    this.m20 = r20;
    this.m21 = r21;
    this.m22 = r22;
    return this;
  }

  /** Transpose in place (inverse for pure rotations). */
  transpose(): this {
    let t = this.m01;
    this.m01 = this.m10;
    this.m10 = t;
    t = this.m02;
    this.m02 = this.m20;
    this.m20 = t;
    t = this.m12;
    this.m12 = this.m21;
    this.m21 = t;
    return this;
  }

  /** out = this · v (out may be v itself; defaults to a new vector). */
  applyTo(v: Vec3d, out: Vec3d = new Vec3d()): Vec3d {
    const { x, y, z } = v;
    return out.set(
      this.m00 * x + this.m01 * y + this.m02 * z,
      this.m10 * x + this.m11 * y + this.m12 * z,
      this.m20 * x + this.m21 * y + this.m22 * z,
    );
  }
}

/** Module scratch vector for allocation-free composition (single-threaded, non-reentrant use only). */
const SCRATCH = new Vec3d();

/**
 * Similarity transform p' = s · R · p + t (uniform scale, rotation, translation).
 * This is the transform type between reference frames.
 */
export class Similarity {
  constructor(
    public readonly rotation = Mat3d.identity(),
    public scale = 1,
    public readonly translation = new Vec3d(),
  ) {}

  static identity(): Similarity {
    return new Similarity();
  }

  copy(o: Similarity): this {
    this.rotation.copy(o.rotation);
    this.scale = o.scale;
    this.translation.copy(o.translation);
    return this;
  }

  clone(): Similarity {
    return new Similarity().copy(this);
  }

  setIdentity(): this {
    this.rotation.copy(Mat3d.identity());
    this.scale = 1;
    this.translation.set(0, 0, 0);
    return this;
  }

  /** this = a ∘ b, i.e. apply b first, then a. Safe when `this` is `a` or `b`. Allocation-free. */
  multiply(a: Similarity, b: Similarity): this {
    // a(b(p)) = sa Ra (sb Rb p + tb) + ta
    const t = a.rotation.applyTo(b.translation, SCRATCH).scale(a.scale).add(a.translation);
    this.rotation.multiplyMatrices(a.rotation, b.rotation);
    this.scale = a.scale * b.scale;
    this.translation.copy(t);
    return this;
  }

  /** this = inverse(o). Safe when `this` is `o`. */
  invertOf(o: Similarity): this {
    if (o !== this) this.copy(o);
    return this.invert();
  }

  /** Inverse: p = (1/s) Rᵀ (p' − t) */
  invert(): this {
    this.rotation.transpose();
    this.scale = 1 / this.scale;
    this.rotation.applyTo(this.translation, this.translation).scale(-this.scale);
    return this;
  }

  apply(p: Vec3d, out: Vec3d = new Vec3d()): Vec3d {
    return this.rotation.applyTo(p, out).scale(this.scale).add(this.translation);
  }
}
