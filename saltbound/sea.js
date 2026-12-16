// Scene units are metres. Forward is -Z. Navigation shares the swell and the shoreline radii.
const T = THREE,
  { sin, cos, PI, atan2, hypot, abs, min, max } = Math,
  $ = (id) => document.getElementById(id);
const islands = [
  { name: "Gull Cay", x: 0, z: -105, r: 24, angle: 0.9 },
  { name: "Ember Watch", x: 162, z: -172, r: 29, angle: 3.7 },
  { name: "Widow’s Rest", x: -144, z: -201, r: 31, angle: 4.9 },
  { name: "Crown Keep", x: 36, z: -334, r: 34, angle: 2.5 },
];
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(53, 1, 0.1, 1100);
const renderer = new T.WebGLRenderer({
  antialias: true,
  powerPreference: "high-performance",
});
document.body.prepend(renderer.domElement);
renderer.outputEncoding = T.sRGBEncoding;
renderer.setClearColor(0x000000, 0);
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
const mirror = new T.PerspectiveCamera(),
  reflection = new T.WebGLRenderTarget(1, 1);
let quality = 1;
const compact = matchMedia("(pointer:coarse)").matches;
function size() {
  const scale = min(
    1.5,
    devicePixelRatio,
    Math.sqrt((compact ? 930000 : 2200000) / (innerWidth * innerHeight)),
  );
  renderer.setPixelRatio(scale * quality);
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  reflection.setSize(
    Math.ceil(innerWidth * 0.4 * quality),
    Math.ceil(innerHeight * 0.4 * quality),
  );
}
size();
addEventListener("resize", size);
scene.fog = new T.FogExp2(0xe6b893, 0.0048);
scene.add(new T.HemisphereLight(0xabbfda, 0x51392e, 0.82));
const sun = new T.DirectionalLight(0xffd594, 1.44);
sun.position.set(-42, 43, -81);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(compact ? 1024 : 2048);
Object.assign(sun.shadow.camera, {
  near: 1,
  far: 175,
  left: -42,
  right: 42,
  top: 42,
  bottom: -42,
});
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.normalBias = 0.045;
sun.shadow.bias = -0.00035;
scene.add(sun, sun.target);
const fill = new T.DirectionalLight(0xffc297, 0.34);
fill.position.set(26, 14, 30);
scene.add(fill);
const loader = new T.TextureLoader();
function texture(name, repeat = 1) {
  const map = loader.load("art/" + name + ".webp");
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.repeat.setScalar(repeat);
  map.anisotropy = 4;
  map.encoding = T.sRGBEncoding;
  return map;
}
const skyMap = loader.load("art/sky.webp");
skyMap.wrapS = T.RepeatWrapping;
const clock = { value: 0 },
  lightDir = { value: new T.Vector3(-0.51, 0.166, -1).normalize() };
const atmosphere = `
 uniform sampler2D panorama;
 uniform vec3 lightDir;
 uniform float time;
 varying vec3 w;
 vec3 skyColor(vec3 d){
   float h=clamp(d.y,0.,.999);
   float angle=atan(d.x,-d.z)-atan(lightDir.x,-lightDir.z);
   vec2 uv=vec2(.646+angle*.159155,.5+asin(h)*.31831);
   vec3 raw=texture2D(panorama,uv).rgb;
   float s=max(0.,dot(d,lightDir));
   float haze=pow(1.-h,9.);
   vec3 col=mix(vec3(.015,.079,.126),vec3(.92,.72,.6),smoothstep(.28,1.02,raw.r));
   col+=vec3(-.12,.03,.11)*smoothstep(.15,.8,h);
   col+=vec3(.16,.044,-.04)*haze;
   col+=vec3(.92,.34,.086)*(.36*pow(s,6.)+.46*pow(s,70.)+.8*pow(s,480.));
   return col+vec3(1.,.96,.7)*smoothstep(.99912,.99925,s);
 }`;
// Three ridgelines, sampled by longitude to avoid a repeating seam at the horizon.
const horizon = `
 float ridge(vec2 p,float s){
    return .046+.018*sin(p.x*14.+s)+.026*cos(p.y*17.+s)+.013*cos(p.x*37.+p.y*28.+s)+.007*sin(96.*p.y+s)+.0035*sin(197.*p.x+173.*p.y)+.0017*cos(623.*p.x-321.*p.y);
 }
 vec3 coast(vec3 d){
  vec3 col=skyColor(d);
  if(d.y>.14)return col;
  vec2 p=normalize(d.xz);
  float s=pow(max(dot(d,lightDir),0.),4.);
  vec3 tint=mix(vec3(.09,.135,.186),vec3(.53,.325,.245),s);
  vec3 mist=mix(vec3(.65,.55,.54),vec3(.99,.73,.48),s);
  for(int i=0;i<3;i++){
    float layer=float(i);
    float edge=ridge(p,layer*35.7)+.014-.028*layer;
    float band=1.-smoothstep(edge-.002,edge+.002,d.y);
    float haze=.35+.48*pow(1.-clamp(d.y*8.,0.,1.),2.);
    col=mix(col,mix(tint,mist,haze-.085*layer),band*(.48+layer*.21));
  }
  return col;
 }
`;
const sky = new T.Mesh(
  new T.SphereGeometry(850, 48, 28),
  new T.ShaderMaterial({
    uniforms: { time: clock, lightDir, panorama: { value: skyMap } },
    side: T.BackSide,
    depthWrite: false,
    vertexShader:
      "varying vec3 w;void main(){w=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(w,1.);}",
    fragmentShader:
      atmosphere +
      horizon +
      "void main(){gl_FragColor=vec4(coast(normalize(w)),1.);}",
  }),
);
sky.renderOrder = -2;
scene.add(sky);
// Parallel wave trains define both the geometry and its analytic surface normal.
const waveTrains = [
  [0.29, 0.21, 0.34, 1.37],
  [-0.16, 0.42, 0.215, -1.2],
  [0.84, 0.48, 0.085, 2.06],
  [0.11, -0.12, 0.32, 0.8],
];
function swell(x, z, t) {
  let y = 0;
  for (const [a, b, h, s] of waveTrains) y += h * sin(a * x + b * z + s * t);
  return y;
}
const waveSource = waveTrains
  .map(
    ([x, z, h, f]) =>
      "wave(vec2(" + x + "," + z + ")," + h + "," + f + ",p,time,y,grad);",
  )
  .join("\n");
// Repeatable, filtered noise for short ripples and bubbly foam.
function turbulence() {
  const n = 256,
    data = new Uint8Array(n * n * 4);
  let state = 23;
  for (let j = 0; j < data.length; j++) {
    state = (state * 16807) % 2147483647;
    data[j] = state % 256;
  }
  const tex = new T.DataTexture(data, n, n);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.magFilter = T.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
const mirrorVP = new T.Matrix4(),
  keel = new T.Vector4(),
  wind = new T.Vector2();
const water = new T.Mesh(
  new T.PlaneGeometry(2, 2, compact ? 164 : 222, compact ? 164 : 222).rotateX(
    -PI / 2,
  ),
  new T.ShaderMaterial({
    uniforms: {
      time: clock,
      lightDir,
      panorama: { value: skyMap },
      seaNoise: { value: turbulence() },
      reflected: { value: reflection.texture },
      reflectionsOn: { value: 1 },
      mirrorVP: { value: mirrorVP },
      keel: { value: keel },
      wind: { value: wind },
      shores: { value: islands.map((i) => new T.Vector3(i.x, i.z, i.r)) },
    },
    side: T.DoubleSide,
    vertexShader: `
 uniform float time;
 varying vec3 w;
 varying vec2 slope;
 void wave(vec2 k,float h,float f,vec2 p,float t,inout float y,inout vec2 grad){
 float a=dot(k,p)+t*f;
 y+=h*sin(a);grad+=k*h*cos(a);
 }
 void main(){
 vec2 q=position.xz;
 vec2 p=cameraPosition.xz+q*(32.+94.*length(q)+540.*dot(q,q));
 vec2 grad=vec2(0.);float y=0.;
 ${waveSource}
 slope=grad;w=vec3(p.x,y,p.y);
 gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
 }`,
    fragmentShader:
      atmosphere +
      `
 uniform vec3 shores[4];
 uniform sampler2D seaNoise,reflected;
 uniform float reflectionsOn;
 uniform mat4 mirrorVP;
 uniform vec4 keel;
 uniform vec2 wind;
 varying vec2 slope;
 void main(){
 vec2 p=w.xz;
 vec3 v=normalize(cameraPosition-w);
 float dist=length(cameraPosition-w);
 vec4 a=texture2D(seaNoise,p*vec2(.006,.017)+time*.003);
 vec4 b=texture2D(seaNoise,p*vec2(.037,.025)-time*.004);
 vec4 c=texture2D(seaNoise,p*.11+vec2(time*.013,0.));
 vec2 nudge=(a.xy-.5)*.08+(b.yz-.5)*.11+(c.zw-.5)*.054;
 vec3 n=normalize(vec3(-slope.x+nudge.x,1.,-slope.y+nudge.y));
 vec3 r=reflect(-v,n);
 float edge=1000.;
 for(int i=0;i<4;i++)edge=min(edge,length(p-shores[i].xy)-shores[i].z);
 float shallows=1.-smoothstep(.0,22.,edge);
 float fres=pow(1.-clamp(dot(n,v),0.,1.),3.);
 float spec=max(dot(r,lightDir),0.);
 float glow=max(dot(-v,lightDir),0.);
 vec3 col=mix(vec3(.006,.075,.118),vec3(.005,.38,.413),smoothstep(-1.,1.,w.y+.34*n.z));
 col=mix(col,vec3(.046,.675,.62),shallows*.87);
 vec3 env=skyColor(normalize(vec3(r.x,abs(r.y),r.z)));
 vec4 coord=mirrorVP*vec4(w.x,0.,w.z,1.);
 vec2 uv=coord.xy/coord.w*.5+.5;
 vec4 objects=texture2D(reflected,clamp(uv+n.xz*vec2(.071,.168),.002,.998));
 objects.a*=reflectionsOn;
 vec3 reflectColor=mix(env,sqrt(max(objects.rgb,vec3(.0))),objects.a);
 col=mix(col,reflectColor,.115+.62*fres);
 col+=vec3(1.,.63,.24)*(.085*pow(glow,9.)+(.35*pow(spec,62.)+1.9*pow(spec,630.))*(1.-objects.a));
 vec2 offset=p-keel.xy;
 float back=dot(offset,keel.zw),side=abs(dot(offset,vec2(keel.w,-keel.z)));
 float hull=length(vec2(back*.38,side));
 col*=mix(.35,1.,smoothstep(1.8,4.7,hull));
 float froth=a.w*.44+b.x*.34+c.x*.22;
 float surf=1.-smoothstep(-.5,1.3,edge+w.y*2.+sin(p.x*.44+p.y*.29)*.75);
 float wakeWidth=max(0.,back*.27+1.75);
 float path=abs(side-wakeWidth+froth*1.6-.8);
 float wake=(1.-smoothstep(.12,1.65,path))+.38*(1.-smoothstep(.2,wakeWidth+.5,side));
 wake*=wind.x*smoothstep(-5.,-.4,back)*(1.-smoothstep(3.,30.,back));
 float foam=max(surf,max(wake,.6*smoothstep(.52,.96,w.y)));
 col=mix(col,vec3(.74,.93,.91),smoothstep(.32,.95,foam*.86+froth-.4)*min(1.,foam*3.));
 col=mix(col,vec3(.69,.54,.49),smoothstep(66.,440.,dist));
 gl_FragColor=vec4(col,1.);
 }`,
  }),
);
water.frustumCulled = false;
scene.add(water);
// Project a reduced-resolution reflection of nearby geometry onto the moving water.
const look = new T.Vector3();
let frames = 0,
  frameWindow = 0,
  lowPower = false;
// Lower pixel cost on slower displays without changing the CSS or controls.
function adaptResolution(dt) {
  if (document.hidden || mode === "map" || mode === "pause") {
    frames = 0;
    frameWindow = 0;
    return;
  }
  frameWindow += dt;
  frames++;
  if (frameWindow < 3 && (frames < 7 || frameWindow < 0.72)) return;
  const fps = frames / frameWindow,
    previous = quality;
  if (fps < 12) {
    quality = 0.6;
    lowPower = true;
  } else if (fps < 28) quality = max(0.65, quality - 0.175);
  else if (fps > 53) {
    quality = min(1, quality + 0.175);
    if (quality >= 1) lowPower = false;
  }
  if (Math.abs(previous - quality) > 0.01) size();
  frames = 0;
  frameWindow = 0;
}
function drawSea() {
  sky.position.copy(camera.position);
  water.material.uniforms.reflectionsOn.value = lowPower ? 0 : 1;
  if (lowPower) {
    renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, camera);
    return;
  }
  camera.getWorldDirection(look);
  mirror.position.copy(camera.position);
  mirror.position.y *= -1;
  look.y *= -1;
  mirror.lookAt(look.add(mirror.position));
  mirror.projectionMatrix.copy(camera.projectionMatrix);
  mirror.updateMatrixWorld();
  mirrorVP.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse);
  sky.visible = water.visible = false;
  renderer.setRenderTarget(reflection);
  renderer.shadowMap.needsUpdate = true;
  renderer.render(scene, mirror);
  renderer.setRenderTarget(null);
  sky.visible = water.visible = true;
  renderer.shadowMap.needsUpdate = false;
  renderer.render(scene, camera);
}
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
    if (!sets.has(m.material))
      sets.set(m.material, { position: [], normal: [], uv: [] });
    const attrs = sets.get(m.material);
    for (const key of Object.keys(attrs)) {
      const source = g.attributes[key];
      if (source) {
        for (const f of source.array) attrs[key].push(f);
      } else if (key === "uv")
        for (let i = 0; i < g.attributes.position.count; i++)
          attrs.uv.push(0, 0);
    }
    g.dispose();
  });
  root.clear();
  for (const [material, attrs] of sets) {
    const g = new T.BufferGeometry();
    for (const [key, array] of Object.entries(attrs))
      g.setAttribute(
        key,
        new T.Float32BufferAttribute(array, key === "uv" ? 2 : 3),
      );
    const part = shape(root, g, material, 0, 0, 0);
    part.receiveShadow = true;
    part.castShadow = !material.isMeshBasicMaterial;
  }
}
const wood = 0x532f21,
  ink = 0x121824,
  red = 0x8d1225,
  cream = 0xffe2ae;
const gold = new T.MeshStandardMaterial({
  color: 0xf1b45e,
  metalness: 0.4,
  roughness: 0.4,
  emissive: 0x351807,
  side: T.DoubleSide,
});
const timber = new T.MeshStandardMaterial({
  color: 0xdba282,
  map: texture("oak_wood_planks", 2),
  side: T.DoubleSide,
});
const glow = new T.MeshBasicMaterial({ color: 0xffce78, side: T.DoubleSide });
function canvasMap(width, height, draw) {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  draw(c.getContext("2d"), width, height);
  const map = new T.CanvasTexture(c);
  map.encoding = T.sRGBEncoding;
  map.anisotropy = 4;
  return map;
}
const flare = canvasMap(128, 128, (ctx) => {
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [p, a] of [
    [0, 1],
    [0.14, 0.53],
    [0.5, 0.12],
    [1, 0],
  ])
    g.addColorStop(p, "rgba(255,255,255," + a + ")");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
});
function ember(parent, x, y, z, width, color = 0xff8725, strength = 0.76) {
  const sprite = put(
    parent,
    new T.Sprite(
      new T.SpriteMaterial({
        map: flare,
        color,
        opacity: strength,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    ),
    x,
    y,
    z,
  );
  sprite.scale.setScalar(width);
  return sprite;
}
