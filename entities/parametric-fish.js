// All dimensions are fractions of head-to-peduncle length. Fins use swept
// chords in body coordinates; paired fins use opposite lateral rotations.
const SardineShape = {
  key: 'sardine',
  projectedArea: [0.025, 0.18],
  sections: [
    [0, 0.012, 0.01, 0],
    [0.07, 0.05, 0.025, 0.003],
    [0.18, 0.085, 0.04, 0.006],
    [0.32, 0.1, 0.047, 0.008],
    [0.46, 0.096, 0.045, 0.007],
    [0.6, 0.076, 0.036, 0.004],
    [0.73, 0.053, 0.025, 0.002],
    [0.85, 0.026, 0.014, 0],
    [0.94, 0.016, 0.009, 0],
    [1, 0.014, 0.008, 0]
  ],
  colors: {
    back: [86, 143, 145],
    side: [174, 191, 195],
    belly: [231, 237, 239],
    fin: [116, 154, 162],
    eye: [33, 48, 56],
    gill: [119, 151, 158]
  },
  fins: [
    // attachment (x,y,z), longitudinal chord, radial height, sweep, local X rotation, flutter
    ['dorsal', [0.39, 0.091, 0], 0.14, 0.073, 0.55, 0, 0.008],
    ['anal', [0.73, -0.041, 0], 0.12, 0.044, 0.63, Math.PI, 0.006],
    ...[-1, 1].flatMap((k) => [
      ['pectoral', [0.21, -0.014, k * 0.038], 0.11, 0.11, 0.78, k * 1.94, 0.026],
      ['pelvic', [0.48, -0.078, k * 0.017], 0.07, 0.055, 0.68, k * 2.7, 0.015]
    ]),
    ...[-1, 1].map((k) => ['tail', [0.97, 0, 0], 0.16, 0.14, 1.12, k > 0 ? 0 : Math.PI, 0.014])
  ],
  eye: { x: 0.126, y: 0.021, z: 0.036, rx: 0.023, ry: 0.024 },
  operculum: [
    [0.201, 0.055, 0.033],
    [0.226, 0.008, 0.045],
    [0.193, -0.044, 0.038]
  ],
  pivot: 0.54,
  length: 1.244,
  tailSweep: 0.095,
  amplitude: 0.085,
  exponent: 2.45,
  wave: 5.1,
  frequency: 2.1
};

// Material on a section covers the strip from the preceding ring. Bending
// the ring positions makes the pale bands continuous around both flanks.
const ClownfishShape = {
  key: 'clownfish',
  sections: [
    [0, 0.033, 0.025, -0.008],
    [0.07, 0.104, 0.057, 0.001],
    [0.16, 0.16, 0.083, 0.014],
    [0.205, 0.182, 0.092, 0.021],
    [0.226, 0.189, 0.095, 0.023, 'rim'],
    [0.31, 0.205, 0.103, 0.025, 'band'],
    [0.33, 0.208, 0.104, 0.026, 'rim'],
    [0.45, 0.211, 0.101, 0.023],
    [0.478, 0.207, 0.099, 0.022, 'rim'],
    [0.576, 0.194, 0.09, 0.018, 'band'],
    [0.6, 0.187, 0.086, 0.016, 'rim'],
    [0.73, 0.131, 0.061, 0.005],
    [0.837, 0.079, 0.038, -0.004],
    [0.86, 0.068, 0.033, -0.005, 'rim'],
    [0.927, 0.051, 0.027, -0.006, 'band'],
    [0.95, 0.048, 0.025, -0.006, 'rim'],
    [1, 0.049, 0.023, -0.006]
  ],
  bandCurve(s, dorsal) {
    if (s > 0.4 && s < 0.7) return -0.044 * (1 - dorsal * dorsal);
    return s > 0.18 && s < 0.34 ? 0.025 * dorsal : 0;
  },
  colors: {
    back: [215, 100, 36],
    side: [241, 141, 56],
    belly: [255, 177, 91],
    band: [250, 245, 227],
    rim: [67, 45, 38],
    fin: [242, 133, 42],
    finRim: [76, 49, 37],
    eye: [43, 34, 31],
    gill: [147, 76, 42]
  },
  fins: [],
  fans: [
    {
      name: 'tail',
      root: [0.962, -0.006, 0],
      flutter: 0.04,
      outline: [
        [0.056, 0.041, 0],
        [0.155, 0.111, 0],
        [0.216, 0.1, 0],
        [0.25, 0.046, 0],
        [0.253, -0.042, 0],
        [0.22, -0.102, 0],
        [0.16, -0.11, 0],
        [0.051, -0.038, 0]
      ]
    },
    {
      name: 'dorsal',
      root: [0.51, 0.164, 0],
      flutter: 0.009,
      outline: [
        [-0.24, 0.028, 0],
        [-0.18, 0.108, 0],
        [-0.13, 0.085, 0],
        [-0.08, 0.116, 0],
        [-0.02, 0.086, 0],
        [0.052, 0.102, 0],
        [0.16, 0.079, 0],
        [0.23, 0.027, 0],
        [0.26, -0.052, 0]
      ]
    },
    {
      name: 'anal',
      root: [0.66, -0.109, 0],
      flutter: 0.014,
      outline: [
        [-0.09, -0.045, 0],
        [-0.008, -0.104, 0],
        [0.096, -0.084, 0],
        [0.16, -0.009, 0],
        [0.14, 0.034, 0]
      ]
    },
    ...[-1, 1].flatMap((k) => [
      {
        name: 'pectoral',
        root: [0.31, -0.018, k * 0.1],
        flutter: 0.11,
        outline: [
          [0.025, 0.006, k * 0.043],
          [0.1, 0.008, k * 0.102],
          [0.159, -0.035, k * 0.124],
          [0.132, -0.095, k * 0.095],
          [0.066, -0.083, k * 0.043]
        ]
      },
      {
        name: 'pelvic',
        root: [0.38, -0.153, k * 0.045],
        flutter: 0.037,
        outline: [
          [0.014, -0.055, k * 0.014],
          [0.069, -0.105, k * 0.033],
          [0.092, -0.084, k * 0.027],
          [0.076, -0.02, k * 0.01]
        ]
      }
    ])
  ],
  eye: { x: 0.129, y: 0.044, z: 0.081, rx: 0.031, ry: 0.033 },
  operculum: [
    [0.181, 0.079, 0.085],
    [0.205, 0.009, 0.094],
    [0.177, -0.059, 0.08]
  ],
  pivot: 0.53,
  length: 1.215,
  amplitude: 0.066,
  exponent: 2.25,
  wave: 4.35,
  frequency: 2.55,
  projectedArea: [0.068, 0.31]
};

// Median fins are specified as swept outlines in the local sagittal plane.
function medianFin(name, root, points, flutter, material = 'fin') {
  return { name, root: [...root,0], outline: points.map(([x,y])=>[x,y,0]),
    flutter, material, axis: name === 'tail' ? 'lateral' : 'vertical' };
}

function pairedFins(name, root, offsets, flutter, material = 'fin') {
  return [-1, 1].map(side => ({
    name, material, flutter,
    root: [root[0], root[1], side * root[2]],
    outline: offsets.map(([x,y,z]) => [x,y,side*z])
  }));
}

class ParametricFish {
  constructor(shape, lod) {
    this.shape = shape;
    this.lod = lod;
    this.vertices = [];
    this.faces = [];
    this.dorsal = [];
    const sides = [16, 12, 8, 6, 4][lod],
      stride = [1, 1, shape.overviewStride ?? 1, 2, 3][lod];
    const add = (x, y, z, hinge = -1, flutter = 0, axis = 0) => {
      this.vertices.push([x, y, z, hinge, flutter, axis]);
      return this.vertices.length - 1;
    };
    const tri = (a, b, c, material) => this.faces.push([a, b, c, material]);
    let first, last;
    const sections = shape.sections.filter((section, i) =>
      shape.bandCurve ? lod < 2 || section[4] !== 'rim' : i % stride === 0 || i === shape.sections.length - 1
    );
    for (const [s, h, w, y, band] of sections) {
      const ring = Array.from({ length: sides }, (_, i) => {
        const a = (i * 2 * Math.PI) / sides;
        const offset = shape.bandCurve?.(s, Math.cos(a)) ?? 0;
        const index = add(s + offset, y + h * Math.cos(a), w * Math.sin(a));
        this.dorsal[index] = Math.cos(a);
        return index;
      });
      if (last)
        for (let i = 0; i < sides; i++) {
          const j = (i + 1) % sides,
            dorsal = Math.cos(((i + 0.5) * 2 * Math.PI) / sides);
          const material = band || (dorsal > 0.55 ? 'back' : dorsal < -0.6 ? 'belly' : 'side');
          tri(last[i], last[j], ring[i], material);
          tri(last[j], ring[j], ring[i], material);
        }
      first ??= ring;
      last = ring;
    }
    for (let i = 1; i < sides - 1; i++) {
      tri(first[0], first[i + 1], first[i], 'side');
      tri(last[0], last[i], last[i + 1], 'side');
    }
    const bodyFaces = this.faces.length;
    this.bodyFaceCount = bodyFaces;
    this.bodyVertexCount = this.vertices.length;
    for (const [name, [x, y, z], length, height, sweep, angle, flutter] of shape.fins) {
      if (lod >= 3 && !['tail', 'dorsal'].includes(name)) continue;
      const a = add(x, y, z),
        b = add(x + length, y, z);
      const tip = add(
        x + length * sweep + (name === 'tail' ? shape.tailSweep : 0),
        y + height * Math.cos(angle),
        z + height * Math.sin(angle),
        x,
        flutter
      );
      tri(a, b, tip, 'fin');
    }
    for (const { root, outline, flutter, name, material = 'fin', axis, silhouette, strokeDirection, halfThickness, cap } of shape.fans ?? []) {
      if (lod >= 3 && !silhouette && name !== 'tail' && name !== 'dorsal') continue;
      const [x, y, z] = root,
        hub = add(x, y, z);
      // A foil's signed distance from its longitudinal hinge is static.
      // Rotate that lever in the transverse plane when animating the mesh.
      const rimVertex = (dx,dy,dz) => {
        const vertex=add(x+dx,y+dy,z+dz,x,flutter,axis==='lateral' ? 1 : 0);
        if (strokeDirection) this.vertices[vertex][6]=strokeDirection*Math.max(0,dy*strokeDirection);
        return vertex;
      };
      if (cap) {
        // Clip each triangle in fin-local coordinates so the dark marking
        // stays at the anatomical tip at every resolution and view angle.
        const distance = p => p[0]*cap[0]+p[1]*cap[1]+p[2]*cap[2]-cap[3];
        const rim = outline.map(p => ({point:p, index:rimVertex(...p), d:distance(p)}));
        const center = {point:[0,0,0], index:hub, d:-cap[3]};
        for (let i=1; i<rim.length; i++) {
          const triangle=[center,rim[i-1],rim[i]];
          const base=[], tip=[];
          for (let j=0; j<3; j++) {
            const a=triangle[j], b=triangle[(j+1)%3];
            (a.d>0 ? tip : base).push(a.index);
            if ((a.d>0)!==(b.d>0)) {
              const t=a.d/(a.d-b.d);
              const k=rimVertex(...a.point.map((v,n)=>v+t*(b.point[n]-v)));
              tip.push(k); base.push(k);
            }
          }
          for (const [poly,ink] of [[base,material],[tip,'cap']])
            for(let j=2;j<poly.length;j++) tri(poly[0],poly[j-1],poly[j],ink);
        }
        continue;
      }
      if (halfThickness) {
        // Join both skins at a common perimeter. The intermediate ridge gives
        // a powered foil real thickness when the camera looks along its chord.
        const rim = outline.map(point=>rimVertex(...point));
        for (const side of [-1,1]) {
          const ridge = outline.map(([dx,dy,dz])=>rimVertex(.74*dx,.74*dy,.74*dz+side*halfThickness));
          const face = (a,b,c,ink)=>side>0 ? tri(a,b,c,ink) : tri(a,c,b,ink);
          for (let i=0; i<rim.length; i++) {
            const j=(i+1)%rim.length;
            face(hub,ridge[i],ridge[j],material);
            const edge = lod<2 ? 'finRim' : material;
            face(ridge[i],rim[i],rim[j],edge);
            face(ridge[i],rim[j],ridge[j],edge);
          }
        }
        continue;
      }
      let inner, outer;
      for (let i = 0; i < outline.length; i++) {
        if (lod >= 2 && i % 2 && i < outline.length - 1 && !silhouette && !(name === 'tail' && shape.keepTailOutline)) continue;
        const [dx, dy, dz] = outline[i];
        const nextOuter = rimVertex(dx,dy,dz);
        if (lod < 2) {
          const nextInner = rimVertex(.82*dx,.82*dy,.82*dz);
          if (inner !== undefined) {
            tri(hub, inner, nextInner, material);
            tri(inner, outer, nextOuter, 'finRim');
            tri(inner, nextOuter, nextInner, 'finRim');
          }
          inner = nextInner;
        } else if (outer !== undefined) {
          tri(hub, outer, nextOuter, material);
        }
        outer = nextOuter;
      }
    }
    if (shape.filament) {
      const tail = shape.fans.find(fin => fin.name === 'tail');
      let previous;
      for (const [x,r] of shape.filament) {
        // Middle caudal rays share the membrane's hinge and lateral beat.
        const ring = [[r,0],[0,r],[-r,0],[0,-r]].map(([y,z]) =>
          add(x,y,z,Math.min(x,tail.root[0]),tail.flutter,1));
        if (previous) {
          for (let i=0; i<4; i++) {
            const j=(i+1)%4;
            tri(previous[i],previous[j],ring[i],'filament');
            tri(previous[j],ring[j],ring[i],'filament');
          }
        } else {
          tri(ring[0],ring[2],ring[1],'filament');
          tri(ring[0],ring[3],ring[2],'filament');
        }
        previous=ring;
      }
      tri(previous[0],previous[1],previous[2],'filament');
      tri(previous[0],previous[2],previous[3],'filament');
    }
    if (lod <= 2)
      for (const side of [-1, 1]) {
        // Project small facial structures onto the actual triangulated flank at
        // this LOD. A plane at the eye centre cuts through a tapered snout.
        const skin = (x, y, z, lift) => {
          if (!shape.conformDetails) return z;
          let nearest = 0;
          for (let i = 0; i < bodyFaces; i++) {
            const [ai, bi, ci] = this.faces[i];
            const a = this.vertices[ai], b = this.vertices[bi], c = this.vertices[ci];
            const ux = b[0]-a[0], uy = b[1]-a[1], vx = c[0]-a[0], vy = c[1]-a[1];
            const det = ux*vy-uy*vx;
            if (Math.abs(det)<1e-12) continue;
            const u = ((x-a[0])*vy-(y-a[1])*vx)/det;
            const v = (ux*(y-a[1])-uy*(x-a[0]))/det;
            if (u>=-1e-8 && v>=-1e-8 && u+v<=1+1e-8)
              nearest = Math.max(nearest,a[2]+u*(b[2]-a[2])+v*(c[2]-a[2]));
          }
          return nearest + lift;
        };
        const disc = (x, y, z, rx, ry, material, lift) => {
          const center = add(x, y, skin(x,y,z,lift+.002) * side),
            rim = [];
          for (let i = 0; i < 8; i++) {
            const a = (i * Math.PI) / 4;
            const px = x + rx*Math.cos(a), py = y + ry*Math.sin(a);
            rim.push(add(px, py, skin(px,py,z,lift) * side));
          }
          for (let i = 0; i < 8; i++) tri(center, rim[i], rim[(i + 1) % 8], material);
        };
        if (shape.eye) {
          const { x, y, z, rx, ry } = shape.eye;
          if (shape.colors.iris && lod < 2) disc(x,y,z,rx*1.32,ry*1.32,'iris',.0015);
          disc(x, y, z, rx, ry, 'eye',.006);
        }
        if ((shape.operculum || shape.gillArcs) && shape.conformDetails) {
          if (lod >= 2) continue;
          // Narrow tapered ribbon following the opercular arc on either cheek.
          for (const [a,b,c] of shape.gillArcs ?? [shape.operculum]) {
            let prev;
            for (let j=0; j<=8; j++) {
              const t=j/8, u=1-t;
              const x=u*u*a[0]+2*u*t*b[0]+t*t*c[0], y=u*u*a[1]+2*u*t*b[1]+t*t*c[1];
              const width=.0015+.009*Math.sin(Math.PI*t);
              const pair=[x-width,x].map(px => add(px,y,skin(px,y,0,.0025)*side));
              if (prev) {
                tri(prev[0],prev[1],pair[0],'gill');
                tri(prev[1],pair[1],pair[0],'gill');
              }
              prev=pair;
            }
          }
        } else if (shape.operculum) {
          tri(...shape.operculum.map(([x,y,z]) => add(x,y,z*side)), 'gill');
        }
      }
    if (shape.morphVertex) {
      const morphTips = new Map();
      shape.addDetails?.({sections,lod,add,tri,morphTips});
      this.morphDelta = new Float32Array(this.vertices.length*3);
      this.vertices.forEach(([x,y,z],i) => {
        const [mx,my,mz] = morphTips.get(i) ?? shape.morphVertex(x,y,z);
        this.morphDelta.set([mx-x,my-y,mz-z],3*i);
      });
    }
  }
  // Partition complete faces, including fins and spines. After deformation
  // each patch's box encloses its triangle interiors as well as its vertices.
  groundPatches() {
    if (this.patches) return this.patches;
    const bins=new Map();
    for (const [a,b,c] of this.faces) {
      const p=this.vertices[a], q=this.vertices[b], r=this.vertices[c];
      const along=Math.floor((p[0]+q[0]+r[0])*4);
      const side=Math.sign(Math.trunc((p[2]+q[2]+r[2])/.18));
      const key=along*3+side;
      if (!bins.has(key)) bins.set(key,new Set());
      const indices=bins.get(key);
      indices.add(a); indices.add(b); indices.add(c);
    }
    return this.patches=Array.from(bins.values(),indices=>Uint32Array.from(indices));
  }
  // Spatial coefficients of the travelling wave and its derivative. Per-frame
  // animation needs only sin/cos of the individual phase, even on curved rings.
  static waveBasis(mesh) {
    const { wave, exponent } = mesh.shape;
    const basis = new Float32Array(4 * mesh.vertices.length);
    for (let i = 0; i < mesh.vertices.length; i++) {
      const s = mesh.vertices[i][0],
        amplitude = s ** exponent,
        slope = s ? (exponent * amplitude) / s : 0;
      const c = Math.cos(wave * s),
        n = Math.sin(wave * s);
      basis.set(
        [amplitude * c, -amplitude * n, slope * c - wave * amplitude * n, -slope * n - wave * amplitude * c],
        4 * i
      );
    }
    return basis;
  }
}

class FishVisualPose {
  constructor(fish, velocityResponse) {
    this.velocityResponse = velocityResponse;
    this.phase = (fish.id ?? fish.smallFishId) * 2.399963;
    this.yaw = (fish.facing ?? Math.cos(fish.direction ?? fish.heading)) >= 0 ? 0 : Math.PI;
    this.pitch = this.roll = this.speed = 0;
    this.velocity = { x: 0, y: 0, z: 0 };
    this.angularVelocity = { yaw: 0, pitch: 0, roll: 0 };
  }
  update(f, view, dt) {
    // Scheduled fish interpolate all three coordinates between AI ticks, as does their camera target.
    const drawX = f.fromX === undefined ? f.x : f.drawX;
    const drawY = f.fromY === undefined ? f.y : f.drawY;
    const {x,y,z} = view.swimWorld(drawX,drawY,f.fromX === undefined ? f.z : f.drawZ);
    const continuous = this.previousView === view && Math.abs(drawX-this.previousSwimX) < view.w/2;
    const heading = f.direction ?? f.heading;
    const rightSpeed=(f.vx ?? Math.cos(heading)*f.speed)/view.scale;
    let vx = continuous
      ? (x - this.previousX) / dt
      : rightSpeed*view.cosY;
    let vz = continuous ? (z - this.previousZ) / dt : -rightSpeed*view.sinY;
    let vy = continuous
      ? (y - this.previousY) / dt
      : (-(f.vy ?? Math.sin(heading) * f.speed) * TankView.waterHeight) / view.h;
    this.previousX = x;
    this.previousSwimX = drawX;
    this.previousY = y;
    this.previousZ = z;
    this.previousView = view;
    // Filter measured world velocity before deriving angles, including on turns.
    if (continuous && this.velocityResponse) {
      const a = 1 - Math.exp(-this.velocityResponse * dt);
      vx = this.velocity.x + a * (vx - this.velocity.x);
      vy = this.velocity.y + a * (vy - this.velocity.y);
      vz = this.velocity.z + a * (vz - this.velocity.z);
    }
    this.velocity.x = vx;
    this.velocity.y = vy;
    this.velocity.z = vz;
    const moving = Math.hypot(vx, vz, vy) > 0.0001;
    const yaw = Math.hypot(vx,vz) > .0001 ? Math.atan2(vz, vx) : this.yaw;
    const blend = 1 - Math.exp(-8 * dt),
      turn = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw)) * blend;
    const previousPitch = this.pitch,
      previousRoll = this.roll;
    this.yaw += turn;
    this.roll += (Math.max(-0.2, Math.min(0.2, (turn / dt) * 0.075)) - this.roll) * blend;
    this.pitch +=
      ((moving ? Math.max(-0.67, Math.min(0.67, Math.atan2(vy, Math.hypot(vx, vz)))) : 0) - this.pitch) * blend;
    this.speed += (Math.min(2.4, f.speed / (f.cruise ?? f.traits.cruise ?? f.constructor.cruise)) - this.speed) * blend;
    this.angularVelocity.yaw = turn / dt;
    this.angularVelocity.pitch = (this.pitch - previousPitch) / dt;
    this.angularVelocity.roll = (this.roll - previousRoll) / dt;
    this.x = x;
    this.y = y;
    this.z = z;
  }
}
