// World coordinates are metres. The camera and ships share the same swell field.
const T = THREE,
  { sin, cos, PI, atan2, hypot, abs, min, max } = Math;
const $ = (id) => document.getElementById(id);
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(54, 1, 0.08, 1050);
const renderer = new T.WebGLRenderer({
  antialias: true,
  powerPreference: "high-performance",
});
document.body.prepend(renderer.domElement);
function size() {
  renderer.setPixelRatio(min(1.55, devicePixelRatio));
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
size();
addEventListener("resize", size);
scene.fog = new T.FogExp2(0xffdfbc, 0.0041);
scene.add(new T.HemisphereLight(0xfff2da, 0x8099ae, 0.85));
const sun = new T.DirectionalLight(0xffd392, 1.07);
sun.position.set(-38, 45, -33);
scene.add(sun);
const islands = [
  { name: "Gull Cay", x: 0, z: -105, r: 24, angle: 0.9 },
  { name: "Ember Watch", x: 162, z: -172, r: 29, angle: 3.7 },
  { name: "Widow’s Rest", x: -144, z: -201, r: 31, angle: 4.9 },
  { name: "Crown Keep", x: 36, z: -334, r: 34, angle: 2.5 },
];
const swell = (x, z, t) =>
  0.34 * sin(x * 0.28 + z * 0.2 + t * 1.5) +
  0.22 * sin(z * 0.46 - t * 1.3) +
  0.102 * cos(x * 0.85 + z * 0.42 + t * 2);
const clock = { value: 0 },
  lightDir = { value: new T.Vector3(-0.51, 0.29, -1).normalize() };
const atmosphere = `
 uniform vec3 lightDir;
 uniform float time;
 varying vec3 w;
 float hash(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.54);}
 float noise(vec2 p){
 vec2 f=fract(p),i=floor(p);
 f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
 }
 vec3 sky(vec3 d){
 float h=max(0.,d.y);
 float a=max(0.,dot(d,lightDir));
 vec3 col=mix(vec3(1.,.76,.56),vec3(.12,.51,.70),smoothstep(0.,.55,h));
 col=mix(col,vec3(.04,.25,.49),smoothstep(.45,1.,h));
 vec2 p=d.xz/(.06+h)*1.7+vec2(time*.009,0.);
 float n=noise(p)*.56+noise(p*2.3)*.25+noise(p*5.3)*.13+noise(p*11.)*.06;
 col=mix(col,mix(vec3(.94,.65,.57),vec3(1.,.94,.81),smoothstep(.52,.74,n)),smoothstep(.49,.62,n)*smoothstep(.01,.13,h)*.88);
 return col+vec3(1.,.63,.27)*(.34*pow(a,8.)+.58*pow(a,96.)+1.8*smoothstep(.9978,.9982,a));
 }`;
const uniforms = {
  time: clock,
  lightDir,
  shores: { value: islands.map((i) => new T.Vector3(i.x, i.z, i.r)) },
};
const sky = new T.Mesh(
  new T.SphereGeometry(800, 32, 16),
  new T.ShaderMaterial({
    uniforms,
    side: T.BackSide,
    depthWrite: false,
    vertexShader:
      "varying vec3 w;void main(){w=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(w,1.);}",
    fragmentShader:
      atmosphere + "void main(){gl_FragColor=vec4(sky(normalize(w)),1.);}",
  }),
);
sky.renderOrder = -2;
scene.add(sky);
const water = new T.Mesh(
  new T.PlaneGeometry(1000, 1000, 170, 170).rotateX(-PI / 2),
  new T.ShaderMaterial({
    uniforms,
    side: T.DoubleSide,
    vertexShader: `uniform float time; varying vec3 w;void main(){
 vec2 q=position.xz/500.;
 w=vec3(q.x,0.,q.y)*(60.+440.*length(q))+vec3(cameraPosition.x,0.,cameraPosition.z);
 w.y=.34*sin(w.x*.28+w.z*.2+time*1.5)+.22*sin(w.z*.46-time*1.3)+.102*cos(w.x*.85+w.z*.42+time*2.);
 gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
 }`,
    fragmentShader:
      atmosphere +
      `
 uniform vec3 shores[4];
 void main(){
 vec2 p=w.xz;
 vec3 v=normalize(cameraPosition-w);
 float D=distance(cameraPosition,w);
 float a=cos(p.x*.28+p.y*.2+time*1.5),b=sin(p.x*.85+p.y*.42+time*2.);
 vec2 chop=vec2(noise(p*1.9+time),noise(p*2.3-time))-.5;
 vec3 n=normalize(vec3(-.095*a+.087*b,1.,-.068*a-.101*cos(p.y*.46-time*1.3)+.043*b)+vec3(chop.x,0.,chop.y)*.19);
 float shore=1000.;
 for(int i=0;i<4;i++)shore=min(shore,distance(p,shores[i].xy)-shores[i].z);
 float shallows=1.-smoothstep(-1.,18.,shore);
 vec3 deep=mix(vec3(.005,.16,.26),vec3(.01,.51,.60),clamp(.38+w.y*.72+n.z,.0,1.));
 vec3 c=mix(deep,vec3(.06,.78,.72),shallows*.89);
 vec3 r=reflect(-v,n);
 float fres=pow(1.-max(0.,dot(n,v)),3.);
 c=mix(c,mix(vec3(.98,.74,.56),vec3(.16,.60,.85),smoothstep(.0,.65,r.y)),fres*.72);
 c+=vec3(1.,.78,.42)*pow(max(dot(r,lightDir),0.),195.)*1.65;
 float foam=1.-smoothstep(-.7,.5,shore+w.y*3.+chop.x*2.);
 c=mix(c,vec3(.85,1.,.97),max(foam,smoothstep(.5,.78,w.y+chop.x*.18))*.8);
 c=mix(c,vec3(.98,.81,.67),smoothstep(65.,450.,D)*.97);
 gl_FragColor=vec4(c,1.);
 }`,
  }),
);
water.frustumCulled = false;
scene.add(water);
let seed = 122;
function rand() {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
}
const cube = new T.BoxGeometry(),
  rock = new T.DodecahedronGeometry(1),
  ball = new T.SphereGeometry(1, 12, 10),
  pole = new T.CylinderGeometry(1, 1, 1, 10);
const paints = new Map();
function paint(c) {
  if (c.isMaterial) return c;
  if (!paints.has(c))
    paints.set(
      c,
      new T.MeshStandardMaterial({
        color: c,
        flatShading: true,
        side: T.DoubleSide,
      }),
    );
  return paints.get(c);
}
function put(parent, o, x = 0, y = 0, z = 0) {
  parent.add(o);
  o.position.set(x, y, z);
  return o;
}
const group = (parent, ...p) => put(parent, new T.Group(), ...p);
function shape(parent, g, c, x, y, z, a = 1, b = 1, d = 1) {
  const o = put(parent, new T.Mesh(g, paint(c)), x, y, z);
  o.scale.set(a, b, d);
  return o;
}
function beam(parent, c, a, b, r) {
  const u = new T.Vector3(...a),
    v = new T.Vector3(...b);
  const m = shape(
    parent,
    pole,
    c,
    ...u.clone().lerp(v, 0.5).toArray(),
    r,
    u.distanceTo(v),
    r,
  );
  m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v.sub(u).normalize());
  return m;
}
function surface(parent, c, pts, faces) {
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pts.flat(), 3));
  g.setIndex(faces);
  g.computeVertexNormals();
  return shape(parent, g, c, 0, 0, 0);
}
// Merge static sculpture by material, keeping animated groups independent.
function batch(root) {
  root.updateWorldMatrix(true, true);
  const inv = root.matrixWorld.clone().invert(),
    sets = new Map();
  root.traverse((m) => {
    if (!m.isMesh) return;
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    g.applyMatrix4(new T.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    if (!sets.has(m.material)) sets.set(m.material, []);
    const list = sets.get(m.material);
    for (const f of g.attributes.position.array) list.push(f);
    g.dispose();
  });
  root.clear();
  for (const [material, vertices] of sets) {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
    g.computeVertexNormals();
    shape(root, g, material, 0, 0, 0);
  }
}
const gold = 0xf5ac35,
  wood = 0x643428,
  ink = 0x182037,
  red = 0xad1931,
  cream = 0xffe9af;
const glow = new T.MeshBasicMaterial({ color: 0xffdf68, side: T.DoubleSide });
function chest(parent) {
  const o = group(parent);
  shape(o, cube, wood, 0, 0.45, 0, 1.65, 0.88, 1);
  shape(o, pole, red, 0, 0.86, 0, 0.53, 1.62, 0.53).rotation.z = PI / 2;
  for (let x of [-0.64, 0.64])
    shape(o, cube, gold, x, 0.67, 0, 0.13, 1.32, 1.08);
  shape(o, cube, glow, 0, 0.72, 0.55, 0.32, 0.32, 0.1);
  return o;
}
function palm(root, x, y, z) {
  const o = group(root, x, y, z);
  o.rotation.y = rand() * 6.28;
  o.scale.setScalar(0.58 + rand() * 0.64);
  for (let j = 0; j < 7; j++)
    beam(
      o,
      j % 2 ? wood : 0x935538,
      [j * j * 0.035, j, 0],
      [(j + 1) ** 2 * 0.035, j + 1.1, 0],
      0.32 - j * 0.023,
    );
  for (let i = 0; i < 10; i++) {
    const c = [0x387746, 0x5d9b35, 0x206146][i % 3];
    const leaf = surface(
      o,
      c,
      [
        [0, 0, 0],
        [2, 1, 0],
        [2, 0.53, 0.84],
        [2, 0.53, -0.84],
        [4, 0.15, 0.55],
        [4, 0.15, -0.55],
        [4, 0.48, 0],
        [5.6, -1.2, 0],
      ],
      [0, 1, 2, 0, 3, 1, 2, 1, 4, 3, 5, 1, 1, 6, 4, 1, 5, 6, 4, 6, 7, 6, 5, 7],
    );
    leaf.position.set(1.7, 7, 0);
    leaf.rotation.y = i * 2.4;
    leaf.rotation.z = rand() * 0.58 - 0.15;
  }
}
function land(i, k) {
  const root = group(scene, i.x, 0, i.z);
  shape(
    root,
    new T.CylinderGeometry(i.r - 4, i.r + 4, 5, 56),
    0xf4c170,
    0,
    -0.5,
    0,
  );
  shape(
    root,
    new T.CylinderGeometry(1, 1, 1, 52),
    0x72a035,
    0,
    1.85,
    0,
    i.r * 0.64,
    0.55,
    i.r * 0.64,
  );
  for (let j = 0; j < 25; j++) {
    let a = rand() * 6.28,
      d = i.r * (0.4 + rand() * 0.35);
    if (abs(sin((a - i.angle) / 2)) < 0.22) continue;
    let x = sin(a) * d,
      z = cos(a) * d;
    if (j % 2) palm(root, x, 2, z);
    else
      shape(
        root,
        rock,
        0x645665,
        x,
        1.86,
        z,
        1 + rand() * 2,
        1 + rand() * 3,
        2,
      );
  }
  const tower = group(root, 0, 2, 0);
  for (let j = 0; j < 6; j++) {
    const a = (j * PI) / 3;
    shape(
      tower,
      rock,
      0x584957,
      4 * sin(a),
      1,
      4 * cos(a),
      3,
      3 + rand() * 4,
      3,
    );
  }
  if (k === 1 || k === 3) {
    shape(tower, pole, 0xb38360, 0, 8, 0, 3.4, 15, 3.4);
    shape(tower, pole, ink, 0, 15, 0, 4, 0.7, 4);
    shape(tower, pole, glow, 0, 17, 0, 2, 3, 2);
    shape(tower, new T.ConeGeometry(3.3, 4, 8), red, 0, 20, 0);
  } else {
    for (let s of [-1, 1]) shape(tower, rock, 0x544655, 4 * s, 6, 0, 2.7, 8, 3);
    shape(tower, rock, 0x625461, 0, 13, 0, 7, 2, 3);
  }
  // Keep the chase camera clear of tall scenery by fading nearby occluders.
  batch(root);
  i.land = root;
  for (const m of root.children) {
    m.material = m.material.clone();
    m.material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <clipping_planes_fragment>",
        "#include <clipping_planes_fragment>\nif(gl_FragCoord.w>0.244)discard;",
      );
    };
  }

  i.tx = i.x + sin(i.angle) * i.r * 0.61;
  i.tz = i.z + cos(i.angle) * i.r * 0.61;
  i.box = chest(scene);
  i.box.position.set(i.tx, 2.2, i.tz);
  i.beacon = group(scene, i.tx, 2, i.tz);
  shape(
    i.beacon,
    pole,
    new T.MeshBasicMaterial({
      color: 0xffcc59,
      transparent: true,
      opacity: 0.21,
      depthWrite: false,
    }),
    0,
    12,
    0,
    0.63,
    24,
    0.63,
  );
  shape(i.beacon, new T.OctahedronGeometry(1), glow, 0, 4, 0, 0.5, 1, 0.5);
}
islands.forEach(land);
function vessel(ghost = false) {
  const ship = group(scene),
    trim = ghost ? 0x56ffce : gold,
    cloth = ghost ? 0x195e66 : red;
  const sections = [
    [-6, 0.04, 2.55],
    [-4, 1.53, 1.88],
    [-2, 2, 1.7],
    [1.8, 2.03, 1.7],
    [3.6, 1.92, 2.12],
    [5, 1.65, 2.43],
  ];
  for (let j = 1; j < sections.length; j++) {
    let [z, r, h] = sections[j - 1],
      [Z, R, H] = sections[j];
    for (let s of [-1, 1]) {
      const a = s * r,
        b = s * R;
      surface(
        ship,
        wood,
        [
          [a, h, z],
          [b, H, Z],
          [a * 0.58, -0.97, z],
          [b * 0.58, -0.97, Z],
        ],
        [0, 1, 2, 2, 1, 3],
      );
      for (let t of [0, 0.22, 0.44, 0.66])
        beam(
          ship,
          t === 0 ? trim : ink,
          [a * (1 - t * 0.42), h - (h + 0.97) * t, z],
          [b * (1 - t * 0.42), H - (H + 0.97) * t, Z],
          t === 0 ? 0.092 : 0.048,
        );
      beam(ship, wood, [a, h + 0.43, z], [b, H + 0.43, Z], 0.065);
      beam(ship, ink, [a, h, z], [a, h + 0.45, z], 0.077);
    }
    surface(
      ship,
      0xbb7845,
      [
        [-r, h, z],
        [r, h, z],
        [-R, H, Z],
        [R, H, Z],
      ],
      [0, 1, 2, 2, 1, 3],
    );
  }
  shape(ship, cube, wood, 0, 1.12, 4.94, 3.25, 2.6, 0.22);
  for (let y of [0.57, 1.78, 2.41])
    shape(ship, cube, trim, 0, y, 5.1, 3.32, 0.1, 0.1);
  for (let x of [-1.2, -0.6, 0, 0.6, 1.2])
    shape(ship, cube, glow, x, 1.24, 5.085, 0.38, 0.67, 0.09);
  beam(ship, wood, [0, 1.8, -4], [0, 3.55, -8], 0.13);
  for (let s of [-1, 1]) {
    beam(ship, ink, [0, 12, 0], [s * 1.95, 2, 2], 0.032);
    beam(ship, ink, [0, 10, 0], [s * 1.92, 2, -2], 0.034);
    shape(ship, pole, ink, s * 1.43, 2.9, 4.65, 0.09, 1.32, 0.09);
    shape(ship, rock, glow, s * 1.43, 3.56, 4.65, 0.21, 0.32, 0.21);
  }
  beam(ship, ink, [0, 3.55, -8], [0, 11, 0], 0.032);
  surface(
    ship,
    cream,
    [
      [0, 3.55, -7.9],
      [0, 10, -0.5],
      [0, 4, -1],
    ],
    [0, 1, 2],
  );
  shape(ship, pole, wood, 0, 7, 0, 0.165, 11.5, 0.165);
  function sail(base, h, w, c) {
    beam(ship, wood, [-w - 0.32, base + h, 0], [w + 0.32, base + h, 0], 0.103);
    for (let j = 0; j < 9; j++) {
      const strip = (t) => {
        let r = w * (1 + 0.13 * sin(t * PI)),
          y = base + h * t,
          z = -0.92 * sin(PI * t);
        return [
          [-r, y, z],
          [r, y, z],
        ];
      };
      surface(
        ship,
        j === 0 || j === 8 ? trim : c,
        [...strip(j / 9), ...strip((j + 1) / 9)],
        [0, 1, 2, 2, 1, 3],
      );
    }
  }
  sail(3.35, 4.85, 3.18, cloth);
  sail(8.45, 2.95, 2.25, cream);
  // Compass rose sewn on the mainsail
  for (let i = 0; i < 8; i++) {
    let a = (PI * i) / 4,
      r = i % 2 ? 0.82 : 1.52;
    surface(
      ship,
      cream,
      [
        [-0.24 * cos(a), 5.78 + 0.24 * sin(a), -0.77],
        [0.24 * cos(a), 5.78 - 0.24 * sin(a), -0.77],
        [sin(a) * r, 5.78 + cos(a) * r, -0.41],
      ],
      [0, 1, 2],
    );
  }
  shape(ship, rock, trim, 0, 5.78, -0.64, 0.34, 0.34, 0.16);
  surface(
    ship,
    ink,
    [
      [0, 12.7, 0],
      [0, 11.61, 0],
      [2.65, 12.19, 0.22],
    ],
    [0, 1, 2],
  );
  shape(ship, pole, trim, 0, 11.6, 0, 0.62, 0.4, 0.62);
  batch(ship);
  if (ghost)
    ship.traverse((o) => {
      if (o.isMesh)
        o.material = new T.MeshBasicMaterial({
          color: 0x59f4d5,
          transparent: true,
          opacity: 0.25,
          depthWrite: false,
        });
    });
  return ship;
}
const ship = vessel(),
  ghosts = [vessel(true), vessel(true)];
const captain = group(scene);
shape(captain, rock, red, 0, 1, 0, 0.43, 0.59, 0.34);
shape(captain, ball, 0xb97545, 0, 1.69, 0, 0.32, 0.35, 0.32);
shape(captain, pole, ink, 0, 1.9, 0, 0.63, 0.1, 0.54);
shape(captain, rock, ink, 0, 2, 0, 0.48, 0.3, 0.42);
shape(captain, pole, gold, 0, 1.94, 0, 0.5, 0.09, 0.42);
shape(captain, pole, wood, 0, 0.91, 0, 0.45, 0.14, 0.34);
const boots = [];
for (let s of [-1, 1]) {
  boots.push(shape(captain, pole, ink, s * 0.18, 0.36, 0, 0.16, 0.7, 0.16));
  beam(captain, red, [s * 0.29, 1.32, 0], [s * 0.55, 0.86, 0], 0.14);
  shape(captain, ball, 0xb97545, s * 0.57, 0.8, 0, 0.16, 0.19, 0.16);
}
const shadow = shape(
  scene,
  new T.CircleGeometry(0.56, 30),
  new T.MeshBasicMaterial({
    color: 0x352315,
    transparent: true,
    opacity: 0.36,
  }),
  0,
  0,
  0,
);
shadow.rotation.x = -PI / 2;
const foamGeo = new T.BufferGeometry(),
  foamPos = new Float32Array(450);
foamGeo.setAttribute("position", new T.BufferAttribute(foamPos, 3));
const wake = new T.Points(
  foamGeo,
  new T.PointsMaterial({
    color: 0xecffff,
    transparent: true,
    opacity: 0.68,
    size: 0.19,
  }),
);
scene.add(wake);
wake.frustumCulled = false;
const ring = shape(
  scene,
  new T.RingGeometry(0.96, 1, 90),
  new T.MeshBasicMaterial({
    color: 0x83fff2,
    side: T.DoubleSide,
    transparent: true,
  }),
  0,
  0,
  0,
);
ring.rotation.x = -PI / 2;
