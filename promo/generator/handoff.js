import { bpm, revealBeat } from "./cue.json";
import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
const W = 1920,
  H = 1080,
  PI = Math.PI,
  { sin, cos, exp } = Math,
  lime = "#c1ff52",
  pink = "#ff529b",
  lav = "#ac84ff",
  white = "#fff8ee",
  ink = "#180f30";
const renderer = new T.WebGLRenderer({
  antialias: true,
  alpha: true,
  preserveDrawingBuffer: true,
});
renderer.setSize(W, H);
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(36, 16 / 9, 0.1, 100);
const canvas = (w, h) =>
  Object.assign(document.createElement("canvas"), { width: w, height: h });
const out = canvas(W, H),
  ctx = out.getContext("2d", { alpha: false });
const env = canvas(1024, 512),
  e = env.getContext("2d");
e.fillStyle = "#211738";
e.fillRect(0, 0, 1024, 512);
for (const [x, y, w, h, c] of [
  [0, 0, 1024, 120, "#f3ecff"],
  [0, 380, 1024, 132, "#382862"],
  [64, 100, 135, 215, "white"],
  [260, 80, 42, 310, "#ff76bd"],
  [440, 140, 142, 154, "#fff"],
  [640, 180, 50, 220, "#96afff"],
  [815, 65, 145, 240, "white"],
  [0, 338, 1024, 16, "#b57cff"],
]) {
  e.fillStyle = c;
  e.fillRect(x, y, w, h);
}
function tex(cv) {
  let a = new T.CanvasTexture(cv);
  a.colorSpace = T.SRGBColorSpace;
  a.anisotropy = 4;
  return a;
}
scene.environment = tex(env);
scene.environment.mapping = T.EquirectangularReflectionMapping;
scene.environmentIntensity = 1.08;
function light(c, i, x, y, z) {
  let l = new T.DirectionalLight(c, i);
  l.position.set(x, y, z);
  scene.add(l);
}
light(0xfff6ec, 2.1, -5, 9, 6);
light(0xf485ff, 3, 5, 3, -5);
light(0x978aff, 1, -6, -4, 1);
const paint = (c, m = 0.1, r = 0.29) =>
  new T.MeshStandardMaterial({ color: c, metalness: m, roughness: r });
const flat = (c) => new T.MeshBasicMaterial({ color: c });
const steel = paint("#e6e4ff", 0.96, 0.145),
  black = paint("#19162a", 0.38, 0.32),
  rubber = paint("#221a36", 0, 0.58),
  acid = paint(lime, 0.17, 0.19),
  berry = paint(pink, 0.23, 0.24),
  violet = paint("#7443df", 0.35, 0.27);
function add(p, o, x = 0, y = 0, z = 0) {
  p.add(o);
  o.position.set(x, y, z);
  return o;
}
const group = (p, ...v) => add(p, new T.Group(), ...v);
const mesh = (p, g, m, ...v) => add(p, new T.Mesh(g, m), ...v);
const box = (p, w, h, d, r, m, ...v) =>
  mesh(p, new RoundedBoxGeometry(w, h, d, 4, r), m, ...v);
const sphere = (p, r, m, ...v) =>
  mesh(p, new T.SphereGeometry(r, 64, 40), m, ...v);
const cyl = (p, r, s, h, m, ...v) =>
  mesh(p, new T.CylinderGeometry(r, s, h, 80), m, ...v);
const hoop = (p, r, w, m, ...v) =>
  mesh(p, new T.TorusGeometry(r, w, 12, 96), m, ...v);
function plate(p, r, h, m, ...v) {
  let a = cyl(p, r, r, h, m, ...v);
  a.rotation.x = PI / 2;
  return a;
}
function panel(p, w, h, map, ...v) {
  return mesh(
    p,
    new T.PlaneGeometry(w, h),
    new T.MeshBasicMaterial({ map, transparent: true }),
    ...v,
  );
}
const smooth = (v) => {
  v = Math.min(1, Math.max(0, v));
  return v * v * (3 - 2 * v);
};
const pop = (v) => 1 - exp(-v * 9) * cos(v * 10);
const dark = flat(ink),
  lit = flat(lime),
  hot = flat(pink);
const beatbox = group(scene),
  cones = [];
function speaker(p, x, y, z, s, rot) {
  const a = group(p, x, y, z);
  a.scale.setScalar(s);
  a.rotation.z = rot;
  box(a, 6, 6, 2.65, 0.55, violet);
  box(a, 5.81, 5.81, 0.42, 0.36, black, 0, 0, 1.23);
  plate(a, 2.69, 0.19, steel, 0, 0, 1.48);
  plate(a, 2.61, 0.22, black, 0, 0, 1.53);
  hoop(a, 2.47, 0.052, lit, 0, 0, 1.69);
  hoop(a, 2.13, 0.25, rubber, 0, 0, 1.68);
  const b = group(a, 0, 0, 1.64);
  cones.push(b);
  const cone = mesh(
    b,
    new T.CylinderGeometry(1.98, 0.77, 0.64, 96, 1, true),
    paint("#413256", 0.43, 0.33),
    0,
    0,
    -0.2,
  );
  cone.material.side = T.DoubleSide;
  cone.rotation.x = PI / 2;
  for (let i = 0; i < 9; i++)
    hoop(b, 1 + i * 0.105, 0.022, black, 0, 0, -0.4 + i * 0.056);
  sphere(b, 0.95, acid).scale.z = 0.63;
  hoop(b, 0.92, 0.046, steel);
  for (let x of [-2.4, 2.4])
    for (let y of [-2.4, 2.4]) {
      plate(a, 0.094, 0.05, steel, x, y, 1.45);
      box(a, 0.112, 0.024, 0.02, 0.01, black, x, y, 1.48).rotation.z = 0.6;
    }
  return a;
}
speaker(beatbox, 0, 0, 0, 1, 0.095);
speaker(beatbox, 2.15, 3.64, -2.8, 0.62, -0.23);
speaker(beatbox, -2, -3.25, -2.6, 0.63, 0.32);
const mic = group(scene);
const grid = canvas(1024, 512),
  g = grid.getContext("2d");
g.fillStyle = "#171222";
g.fillRect(0, 0, 1024, 512);
for (let j = 0; j < 32; j++)
  for (let i = 0; i < 65; i++) {
    let x = 16 * i + 8 * (j % 2),
      y = j * 16;
    g.fillStyle = "#d7cfea";
    g.beginPath();
    g.arc(x, y, 7, 0, PI * 2);
    g.fill();
    g.fillStyle = "#110c1d";
    g.beginPath();
    g.arc(x, y + 1, 4, 0, PI * 2);
    g.fill();
  }
const grille = paint("#fff", 0.86, 0.32);
grille.map = tex(grid);
grille.bumpMap = grille.map;
grille.bumpScale = 0.018;
sphere(mic, 1.64, grille, 0, 2, 0);
for (let i of [-1, 0, 1])
  hoop(
    mic,
    1.63,
    i === 0 ? 0.1 : 0.034,
    i === 0 ? steel : black,
    0,
    2 + i * 0.118,
    0,
  ).rotation.x = PI / 2;
cyl(mic, 1.18, 0.91, 0.46, steel, 0, 0.66, 0);
cyl(mic, 0.947, 0.65, 4.86, berry, 0, -1.98, 0);
for (let [y, r, m, h] of [
  [0.38, 0.98, black, 0.25],
  [0.18, 0.954, acid, 0.11],
  [-4.29, 0.69, steel, 0.31],
  [-4.53, 0.5, black, 0.23],
])
  cyl(mic, r, r, h, m, 0, y, 0);
box(mic, 0.54, 1.38, 0.19, 0.09, black, 0, -1.03, 0.854).rotation.x = 0.06;
box(mic, 0.33, 0.49, 0.16, 0.07, steel, 0, -0.94, 0.97);
plate(mic, 0.084, 0.1, lit, 0, -0.57, 0.975);
const cord = new T.CatmullRomCurve3(
  [
    [0, -4.5, 0],
    [0.15, -5.6, 0],
    [1.6, -6, 0],
    [4, -4, 0],
    [3, -3, -0.2],
    [2.8, -4.6, 0],
    [7, -5.7, -1],
    [9, -10, -1],
    [10, -17, -1],
  ].map((q) => new T.Vector3(...q)),
);
mesh(mic, new T.TubeGeometry(cord, 100, 0.11, 12, false), black);
const buddy = group(scene);
sphere(buddy, 1, acid);
for (let i of [-1, 1]) {
  sphere(buddy, 0.105, black, i * 0.31, 0.12, 0.95).scale.set(1, 1.95, 0.65);
  box(buddy, 0.31, 0.83, 0.69, 0.145, black, i * 1.03, 0.02, 0);
  box(buddy, 0.22, 0.69, 0.56, 0.105, berry, i * 1.21, 0.02, 0);
}
mesh(buddy, new T.TorusGeometry(1.105, 0.095, 12, 60, PI), black, 0, 0.075, 0);
mesh(
  buddy,
  new T.TorusGeometry(0.22, 0.042, 10, 32, PI * 0.83),
  black,
  0,
  -0.116,
  0.977,
).rotation.z = PI * 1.085;
const keys = group(scene),
  pads = [];
for (let i = 0; i < 3; i++) {
  const a = group(keys, (i - 1.5) * 4.04, 0, 0);
  box(a, 3.94, 3.88, 1.13, 0.34, black, 0, 0, -0.34);
  const b = group(a);
  box(b, 3.67, 3.62, 0.98, 0.3, steel);
  const surface = canvas(640, 640),
    m = tex(surface);
  panel(b, 3.55, 3.5, m, 0, 0, 0.501);
  pads.push({ a, b, surface, m });
}
const device = group(scene);
function shell(w, h, r, d, z, mat) {
  const shape = new T.Shape();
  const x = w / 2 - r,
    y = h / 2 - r;
  shape.moveTo(-x, -h / 2);
  shape.lineTo(x, -h / 2);
  shape.absarc(x, -y, r, -PI / 2, 0, false);
  shape.lineTo(w / 2, y);
  shape.absarc(x, y, r, 0, PI / 2, false);
  shape.lineTo(-x, h / 2);
  shape.absarc(-x, y, r, PI / 2, PI, false);
  shape.lineTo(-w / 2, -y);
  shape.absarc(-x, -y, r, PI, PI * 1.5, false);
  mesh(
    device,
    new T.ExtrudeGeometry(shape, {
      depth: d,
      bevelThickness: 0.034,
      bevelSize: 0.035,
      bevelSegments: 4,
      curveSegments: 12,
    }),
    mat,
    0,
    0,
    z,
  );
}
shell(4.49, 9.46, 0.65, 0.4, -0.22, steel);
shell(4.41, 9.38, 0.61, 0.055, 0.188, black);
// Rear housing, raised camera island and glass lenses.
const alloy = paint("#ac92ea", 0.48, 0.25);
shell(4.4, 9.36, 0.61, 0.05, -0.276, alloy);
const rear = group(device, 0, 0, -0.32);
rear.rotation.y = PI;
box(rear, 1.43, 2.75, 0.22, 0.108, alloy, -1.19, 2.93, 0.09);
for (const h of [2.32, 3.54]) {
  plate(rear, 0.594, 0.24, steel, -1.19, h, 0.24);
  plate(rear, 0.538, 0.24, black, -1.19, h, 0.28);
  plate(rear, 0.323, 0.02, paint("#12102f", 0.72, 0.13), -1.19, h, 0.41);
  hoop(rear, 0.351, 0.023, paint("#575081"), -1.19, h, 0.42);
  plate(rear, 0.096, 0.02, flat("#858fc4"), -1.28, h + 0.09, 0.428);
}
plate(rear, 0.25, 0.08, steel, 0.015, 2.92, 0.02);
plate(rear, 0.195, 0.09, flat("#fff2da"), 0.015, 2.92, 0.028);
const monitor = canvas(1179, 2556),
  display = tex(monitor);
display.generateMipmaps = false;
display.minFilter = T.LinearFilter;
panel(device, 4.26, 9.23, display, 0, 0, 0.289);
for (let i = 0; i < 3; i++)
  box(device, 0.095, 0.58, 0.18, 0.044, steel, -2.27, 2.61 - i * 0.86, 0);
box(device, 0.095, 0.8, 0.18, 0.044, steel, 2.27, 1.56, 0);
function text(s, x, y, size, col = white, max = 1750, style = 0, c = ctx) {
  c.save();
  c.translate(x, y);

  c.textAlign = "center";
  c.textBaseline = "middle";
  c.font =
    style === 0
      ? "500 " + size + 'px "Avenir Next"'
      : style === 2
        ? "700 " + size + 'px "PingFang SC"'
        : "600 " + size + 'px "Avenir Next"';
  c.fillStyle = col;
  c.fillText(s, 0, 0, max);
  c.restore();
}
const screenImage = async (url) => {
  let i = new Image();
  i.src = url;
  await i.decode();
  return i;
};
let qr, icon;
window.assets = async (q, l) => {
  qr = await screenImage(q);
  icon = await screenImage(l);
};
// A shallow upholstered booth below the wall lights.
const booth = group(scene),
  leather = paint("#40183e", 0.08, 0.56);
for (let i = -8; i <= 8; i++) {
  const seat = box(
    booth,
    1.73,
    2.5,
    0.88,
    0.29,
    leather,
    i * 1.725,
    -4.78,
    -3.16,
  );
  seat.rotation.x = -0.12;
}
box(booth, 31, 0.085, 0.1, 0.035, flat("#ff7bac"), 0, -3.6, -3.15);
box(booth, 31, 0.65, 3.4, 0.27, leather, 0, -5.91, -1.55);
const sign = canvas(W, H),
  sc = sign.getContext("2d");
function room() {
  const halo = sc.createRadialGradient(462, 184, 0, 462, 184, 460);
  halo.addColorStop(0, "#e449a453");
  halo.addColorStop(1, "#8a267500");
  sc.fillStyle = halo;
  sc.fillRect(0, 0, W, H);
  for (let x = 0; x < W; x += 94) {
    sc.fillStyle = "rgba(7,4,20,.19)";
    sc.fillRect(x, 0, 4, 1080);
    sc.fillStyle = "rgba(182,114,231,.09)";
    sc.fillRect(x + 4, 0, 2, 1080);
  }
  sc.save();
  sc.translate(467, 183);
  sc.lineWidth = 5;
  sc.lineJoin = "round";
  sc.lineCap = "round";
  for (let spread of [46, 19, 5]) {
    sc.strokeStyle = spread === 5 ? "#ffe4f1" : "#ff389b";
    sc.shadowBlur = spread;
    sc.shadowColor = "#ff2893";
    sc.beginPath();
    sc.roundRect(-178, -78, 356, 156, 43);
    sc.stroke();
    sc.font = '500 104px "Avenir Next"';
    sc.textAlign = "center";
    sc.textBaseline = "middle";
    sc.strokeText("K T V", 0, 6, 267);
  }
  sc.restore();
  for (let y of [794, 806]) {
    sc.shadowColor = "#ff2fb3";
    sc.shadowBlur = 28;
    sc.fillStyle = "#ff75b8";
    sc.fillRect(0, y, W, 4);
  }
}
room();
const oldScreen = canvas(1179, 2298);
const smile = buddy.children.at(-1);
const puzzledFace = group(buddy);
sphere(puzzledFace, 0.119, black, 0.045, -0.205, 0.975).scale.set(
  0.9,
  1.21,
  0.52,
);
for (const side of [-1, 1]) {
  const brow = sphere(
    puzzledFace,
    0.046,
    black,
    side * 0.302,
    side === 1 ? 0.504 : 0.389,
    side === 1 ? 0.82 : 0.879,
  );
  brow.scale.set(3.15, 1, 0.97);
  brow.rotation.z = side === 1 ? 0.27 : -0.32;
  brow.rotation.y = side * 0.35;
}
const mouth = group(buddy, 0, -0.224, 0.973);
sphere(mouth, 0.224, black).scale.z = 0.32;
sphere(mouth, 0.13, berry, 0, -0.105, 0.049).scale.set(1, 0.48, 0.23);
const hands = group(scene);
const mitten = paint("#fff7eb", 0.04, 0.38);
const right = group(scene);
sphere(right, 0.44, mitten, -0.12, 0, -0.12).scale.set(0.94, 1.33, 1);
for (let i = -1; i <= 1; i++)
  sphere(right, 0.205, mitten, 0.09, i * 0.3, 0.16).scale.set(1.49, 0.95, 1);
const left = group(mic, 0, -1.35, 0);
sphere(left, 1.18, mitten, 0, 0, -0.38);
for (let i = -1; i <= 1; i++)
  sphere(left, 0.4, mitten, -0.52, i * 0.58, 0.76).scale.set(1.85, 1, 1);
sphere(left, 0.47, mitten, 0.63, 0.34, 0.73).scale.set(1, 1.55, 1);
const arms = [0, 1].map(() => mesh(hands, new T.BufferGeometry(), acid));
function connect(i, origin, grip) {
  const a = arms[i],
    mid = origin.clone().lerp(grip, 0.55);
  mid.y -= 0.92;
  mid.z -= 0.55;
  a.geometry.dispose();
  a.geometry = new T.TubeGeometry(
    new T.QuadraticBezierCurve3(origin, mid, grip),
    24,
    0.166,
    12,
    false,
  );
}
window.draw = async (n, src, tapPoint) => {
  // Hold the speaker shot for six beats. Recover two beats before the lyric demo.
  const elapsed = n / 30,
    clock =
      elapsed < 2.72
        ? elapsed
        : elapsed < 9
          ? elapsed - 1
          : elapsed < 10.5
            ? 8 + ((elapsed - 9) * 4) / 3
            : elapsed < 14
              ? 10 + ((elapsed - 10.5) * 8) / 7
              : elapsed,
    bridge = clock >= 8 && clock < 10,
    t = clock < 8 ? clock : bridge ? 8 : clock - 2,
    beat = (t + 4) * 2,
    // Both the key press and its label follow the same downbeat as the score.
    phraseBeat = ((elapsed + 4) * bpm) / 60 - revealBeat,
    waiting = phraseBeat < 0,
    j = waiting
      ? 0
      : t < 5.5
        ? Math.min(2, Math.floor(phraseBeat))
        : Math.floor(beat) % 4,
    u = beat % 1,
    kick = exp(-8 * (1 - cos(2 * PI * u))),
    intro = elapsed < 2.72,
    second = false,
    show = t >= 8,
    count = false,
    ending = t >= 19.66,
    keysOn = !(intro || second || show || count || ending);
  const bg = ctx.createRadialGradient(
    show
      ? 1400 - 440 * smooth((t - 19.65) / 1.65)
      : 1050 + 520 * cos(0.8 * elapsed),
    480,
    40,
    960,
    540,
    1280,
  );
  bg.addColorStop(0, keysOn ? "#633fc0" : "#6f3197");
  bg.addColorStop(0.62, "#29134d");
  bg.addColorStop(1, "#0e081f");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const curtain = smooth((t + 1.23) / 1.23);
  if (t < 0) {
    ctx.save();
    ctx.globalAlpha = 1 - curtain;
    ctx.fillStyle = "rgba(9,6,32,.57)";
    ctx.fillRect(0, 0, W, H);
    const pool = ctx.createRadialGradient(612, 770, 0, 612, 770, 570);
    pool.addColorStop(0, "rgba(241,186,255,.38)");
    pool.addColorStop(1, "rgba(188,139,255,0)");
    ctx.fillStyle = pool;
    ctx.beginPath();
    ctx.moveTo(484, -30);
    ctx.lineTo(712, -30);
    ctx.lineTo(1130, 882);
    ctx.lineTo(85, 882);
    ctx.closePath();
    ctx.fill();
    ctx.save();
    ctx.translate(610, 878);
    ctx.scale(1, 0.17);
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 560);
    glow.addColorStop(0, "rgba(255,209,253,.48)");
    glow.addColorStop(1, "rgba(196,143,255,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(-600, -600, 1200, 1200);
    ctx.restore();
    ctx.restore();
  }
  booth.visible = t < -0.05;
  booth.position.y = -4.3 * curtain;
  if (t < 0) {
    ctx.save();
    ctx.globalAlpha = 1 - curtain;
    ctx.drawImage(sign, 0, 0);
    ctx.restore();
  }
  camera.position.set(0, 0, 16.62);
  // Frame the performance as a single unit opposite the brand and QR.
  const close = smooth((t - 19.85) / 1.47);
  camera.setViewOffset(
    W,
    H,
    -8 * close,
    45 * close,
    W - 165 * close,
    H - 93 * close,
  );
  if (keysOn) {
    const local = t - 6;
    camera.position.x = 0.58 * sin((local * PI) / 2) * smooth((t - 1.72) / 0.5);
    camera.position.y = 0.28 * cos((local * PI) / 2) * smooth((t - 1.72) / 0.5);
    camera.position.z +=
      0.45 * cos((local * PI) / 2) * smooth((t - 1.72) / 0.5);
    camera.lookAt(0, 0, 0);
  } else {
    camera.rotation.set(0, 0, 0);
    if (second) camera.position.z += 1.45 * (t - 5);
    if (intro)
      camera.position.z +=
        t < 0
          ? 1.45 * (1 - smooth((t + 4) / 3.8))
          : 0.24 * sin(t * 3) * (1 - smooth((t - 2.34) / 0.38));
  }
  mic.visible = t < 0 || ending;
  beatbox.visible = intro && t > -1.24;
  device.visible = show;
  const titleKeys = clock >= 8 && clock < 10.95;
  keys.visible = keysOn || titleKeys;
  buddy.visible = keysOn || intro || count || ending;
  // One diffuse wave per beat, anchored behind the main speaker.
  if (intro && t > -0.55) {
    ctx.save();
    ctx.translate(485, 535);
    const intensity =
      smooth((t + 0.55) / 0.55) * (1 - smooth((t - 2.25) / 0.4));
    for (const offset of [0, 0.5]) {
      const phase = (t + 1 + offset) % 1;
      const radius = 286 + 245 * phase;
      const light = ctx.createRadialGradient(
        0,
        0,
        radius - 46,
        0,
        0,
        radius + 46,
      );
      light.addColorStop(0, "rgba(183,125,255,0)");
      light.addColorStop(0.5, "rgba(183,125,255,.22)");
      light.addColorStop(1, "rgba(183,125,255,0)");
      ctx.globalAlpha = intensity * sin(PI * phase) ** 2;
      ctx.fillStyle = light;
      ctx.fillRect(-600, -600, 1200, 1200);
    }
    ctx.restore();
  }
  function face(x, y, z, s, rot) {
    buddy.position.set(x, y, z);
    buddy.scale.set(s * (1 + kick * 0.018), s * (1 - kick * 0.028), s);
    buddy.rotation.set(-0.09, 0.14 * sin(t * 4), rot);
  }
  if (intro) {
    let open = 1 - smooth(t / 1.45),
      exit = smooth((t - 2.37) / 0.35);
    beatbox.position.set(
      -4.98 + open * 0.58 - exit * 10.6 - 17 * (1 - curtain),
      0.12 + sin(t * 2) * 0.21,
      open * 1.7 - 1.1 - exit * 1.4 - (1 - curtain) * 5,
    );
    beatbox.rotation.set(
      -0.13 + 0.13 * sin(t * 2),
      0.33 * cos(t * 1.4),
      0.1 * sin(t * 1.6) + open * 0.26 - exit * 0.08,
    );
    cones.forEach((a) => (a.position.z = 1.61 + 0.42 * kick));
    const arrive = smooth((t + 3.58) / 1.42);
    const hop = sin(PI * arrive) ** 2;
    const lean = smooth((t + 2.24) / 0.58) * (1 - smooth((t + 1.6) / 0.64));
    const turn = smooth((t + 1.52) / 1.52);
    const height =
      (-0.37 + 1.04 * hop + 0.21 * lean) * (1 - turn) +
      turn * (-2.42 + 0.48 * sin(t * 4));
    face(
      -11.8 + 6.41 * arrive + lean * 0.54 + 4.06 * turn,
      height,
      1.84 + 2.85 * turn,
      1.37 - 0.51 * turn,
      -0.18 * lean - 0.25 * turn,
    );
    buddy.rotation.y =
      0.46 * arrive - 0.86 * turn + 0.42 * smooth((t + 0.1) / 0.75);
    mic.scale.setScalar(0.71);
    mic.position.set(
      -1.98 + 0.36 * lean,
      -1.4 - 8.4 * smooth((t + 1.55) / 1.04),
      1.14,
    );
    mic.rotation.set(0.07, -0.24, 0.31 + 0.09 * lean - 0.66 * curtain);
  }
  const enter = smooth((t - 19.66) / 1.16),
    spin = smooth((t - 19.85) / 1.47);
  const glance = smooth((t - 20.35) / 0.68) * (1 - smooth((t - 21.22) / 0.52)),
    sway = sin(PI * 2 * t);
  const sing = smooth((t - 20.33) / 0.38) * (1 - smooth((t - 24.68) / 0.55));
  hands.visible = right.visible = left.visible = ending;
  smile.visible = sing < 0.1;
  mouth.visible = !smile.visible;
  if (ending) {
    const lift = (1 - enter) * 7.8;
    const nod = 0.11 * sway + 0.028 * cos(4 * PI * t);
    face(
      1.53 + 0.08 * sway,
      0.62 + nod - lift,
      1.02,
      1.62,
      -0.105 + 0.052 * sway,
    );
    buddy.rotation.y = 0.105 + 0.13 * glance + 0.025 * sway;
    buddy.rotation.x = 0.04 + 0.095 * glance;
    mouth.scale.set(
      0.97 + 0.15 * cos(beat * PI),
      (0.55 + 0.47 * (0.5 + 0.5 * sin(beat * PI * 2 - 1.2))) * sing,
      1,
    );
    mic.scale.setScalar(0.466);
    mic.position.set(-0.41 + 0.13 * sway, -1.35 - lift + nod * 0.68, 2.15);
    mic.rotation.set(0.09, -0.2, -0.43 + 0.075 * sway);
  }
  if (keysOn) {
    const age = t - 1.72,
      change = [6].reduce((sum, v) => sum + smooth((t - v + 0.42) / 0.42), 0);
    const flip = change % 1,
      back = Math.round(change) % 2 === 1;
    keys.position.set(0, -0.94, -0.8);
    keys.rotation.set(-0.13, 0.09 * sin(t * 1.33), 0.018 * sin(t * 3));
    keys.updateMatrixWorld();
    pads.forEach(({ a, b, surface, m }, i) => {
      const lag = 1 - smooth((age - i * 0.035) / 0.31);
      const idx = i + (back ? 3 : 0);
      const reveal = smooth((phraseBeat - i + 0.16) / 0.26);
      const active = !waiting && i === Math.min(j, 2);
      a.position.set((i - 1) * 4.64, -lag * 8, 0);
      a.scale.setScalar(1.08);
      a.rotation.set(
        -lag * 0.74,
        (i === 0 ? -1 : 1) * sin(flip * PI) * 1.53,
        0,
      );
      b.position.z = 0.29 - (active && j < 3 ? 0.34 * kick : 0);
      const id = [idx, active, reveal].join();
      if (m.name !== id) {
        m.name = id;
        const c = surface.getContext("2d");
        c.clearRect(0, 0, 640, 640);
        c.fillStyle = active ? lime : white;
        c.beginPath();
        c.roundRect(0, 0, 640, 640, 58);
        c.fill();
        c.globalAlpha = reveal;
        text(
          ["jú", "huā", "cán", "mǎn", "dì", "shāng"][idx],
          320,
          140 + 45 * (1 - reveal),
          134,
          ink,
          540,
          1,
          c,
        );
        c.globalAlpha = 1;
        text(
          "菊花残满地伤"[idx],
          320,
          312 + 88 * reveal,
          348 - 42 * reveal,
          ink,
          520,
          2,
          c,
        );
        m.needsUpdate = true;
      }
    });
    const glide = smooth(u);
    const xx = (j < 2 ? j + glide - 1 : j === 2 ? 1 : 1 - 2 * glide) * 4.64;
    const pos = keys.localToWorld(
      new T.Vector3(
        xx,
        2.78 - 0.15 * kick + (j === 2 ? 0.16 : 0.84) * sin(PI * u) ** 2,
        1.03,
      ),
    );
    face(
      pos.x,
      pos.y,
      pos.z,
      0.69 * (1 - smooth((t - 7.53) / 0.47)),
      0.12 * cos(PI * beat),
    );
  }
  // One continuous leap across the speaker-to-lyric scene change.
  if (elapsed >= 2.34 && elapsed < 3) {
    const progress = (elapsed - 2.34) / 0.66;
    const jump = smooth(progress);
    face(
      -1.33 - 3.31 * jump,
      -2.19 + 4.19 * jump + 1.45 * sin(PI * progress) ** 2,
      4.69 - 4.86 * jump,
      0.86 - 0.17 * jump,
      -0.25 + 0.37 * jump,
    );
    buddy.rotation.y = 0.02 + 0.12 * jump;
  }
  // Pause on the unfamiliar character. Lean forward, reconsider, then land on cue.
  if (keysOn && waiting && elapsed >= 3) {
    const age = elapsed - 3;
    const look = smooth(age / 0.46) * (1 - smooth((age - 1.04) / 0.37));
    const crouch = sin(PI * smooth((age - 0.96) / 0.28)) ** 2;
    const hop = sin(PI * smooth((age - 1.21) / 0.29)) ** 2;
    const spot = keys.localToWorld(
      new T.Vector3(
        -4.64 + 0.24 * look,
        2.63 + 0.1 * look - 0.095 * crouch + 0.34 * hop,
        1.03,
      ),
    );
    face(spot.x, spot.y, spot.z, 0.69, 0.12 - 0.05 * look);
    buddy.rotation.y = 0.14 + 0.28 * look;
    buddy.scale.set(0.69 + 0.045 * crouch, 0.69 - 0.08 * crouch, 0.69);
  }
  if (titleKeys) {
    const age = clock - 8,
      turn = smooth(age / 0.8),
      fade = smooth((age - 1.66) / 0.45);
    keys.position.set(-4.35 * turn, -0.14 - 0.8 * (1 - turn), -0.8);
    keys.rotation.set(-0.13 * (1 - turn), 0, 0);
    pads.forEach(({ a, b, surface, m }, i) => {
      a.visible = true;
      a.position.set((i - 1) * (4.64 - 1.89 * turn), 0.51 * turn, 0);
      a.rotation.set(0, (i === 0 ? -1 : 1) * PI * 0.48 * sin(PI * turn), 0);
      // The three title keys converge on the search field, then become typed pinyin.
      const fly = smooth((age - (1.97 - 0.14 * i)) / 0.92);
      a.position.x += (9.95 - 2.61 * i) * fly;
      a.position.y += (i === 0 ? 0.53 : 1.0) * fly + 1.65 * sin(PI * fly);
      a.position.z += 2.25 * fly;
      a.scale.setScalar((1.08 - 0.42 * turn) * (1 - fly));
      b.position.z = 0.29;
      const c = surface.getContext("2d");
      c.clearRect(0, 0, 640, 640);
      c.fillStyle = turn < 0.5 ? white : lime;
      c.beginPath();
      c.roundRect(0, 0, 640, 640, 58);
      c.fill();
      text(
        (turn < 0.5 ? ["mǎn", "dì", "shāng"] : ["jú", "huā", "tái"])[i],
        320,
        140,
        128,
        ink,
        540,
        1,
        c,
      );
      text(
        (turn < 0.5 ? "满地伤" : "菊花台")[i],
        320,
        400,
        306,
        ink,
        520,
        2,
        c,
      );
      m.needsUpdate = true;
    });
  }
  if (show) {
    const c = monitor.getContext("2d"),
      img = await screenImage(src);
    c.setTransform(1.5, 0, 0, 1.5, 0, 0);
    c.clearRect(0, 0, 786, 1704);
    c.save();
    c.beginPath();
    c.roundRect(0, 0, 786, 1704, 103);
    c.clip();
    c.fillStyle = "#100c19";
    c.fillRect(0, 0, 786, 1704);
    if (t < 12) oldScreen.getContext("2d").drawImage(img, 0, 0, 1179, 2298);
    const reveal = smooth((t - 12) / 0.47);
    if (t >= 12 && reveal < 1) {
      c.drawImage(oldScreen, 0, 114 - reveal * 300, 786, 1532);
      c.globalAlpha = reveal;
    }
    c.drawImage(img, 0, 114 + (t >= 12 ? 1 - reveal : 0) * 220, 786, 1532);
    c.globalAlpha = 1;
    function rect(x, y, w, h, r, col) {
      c.fillStyle = col;
      c.beginPath();
      c.roundRect(x, y, w, h, r);
      c.fill();
    }
    rect(272, 22, 242, 69, 35, "#030305");
    rect(466, 44, 24, 24, 12, "#141728");
    text("9:41", 146, 57, 33, white, 175, 1, c);
    for (let i = 0; i < 4; i++)
      rect(580 + i * 10, 59 - i * 6, 7, 8 + i * 6, 3, white);
    rect(646, 43, 49, 24, 6, white);
    rect(699, 49, 5, 12, 2, white);
    rect(266, 1679, 254, 8, 4, white);
    const dt = t - (t < 12 ? 11.65 : 13.25);
    if (dt > -0.22 && dt < 0.38) {
      c.globalAlpha = Math.min(1, (dt + 0.22) * 6, 1 - dt / 0.38);
      c.strokeStyle = lime;
      c.lineWidth = 7;
      c.beginPath();
      c.arc(
        t < 12 ? 203 : tapPoint.x,
        t < 12 ? 490 : tapPoint.y,
        34 + 78 * smooth(dt / 0.38),
        0,
        2 * PI,
      );
      c.stroke();
    }
    c.restore();
    display.needsUpdate = true;
    // Dolly into the query, follow the selected row and settle over the active lyric.
    const push = smooth((t - 8.11) / 1.12),
      tap = smooth((t - 11.38) / 0.5);
    const down = smooth((t - 11.84) / 0.94),
      focus = smooth((t - 12.48) / 0.77);
    const follow = smooth((t - 13.25) / 0.66),
      easeBack = smooth((t - 19.5) / 1.43);
    const scale =
      1 +
      push * 0.88 +
      0.12 * smooth((t - 9.18) / 2) +
      0.13 * tap -
      0.32 * down +
      0.27 * focus -
      0.11 * follow -
      0.93 * easeBack;
    // Spin the same front-facing handset toward the singer, then let it settle.
    const settle = Math.max(0, t - 21.32);
    const recoil = sin(13 * settle) * exp(-5.7 * settle);
    const present = scale * (1 - spin) + 0.301 * spin;
    device.rotation.set(
      0.105 * spin,
      -3.17 * spin - 0.09 * recoil + 0.04 * sway * spin,
      0.11 * spin + 0.16 * sin(PI * spin) + 0.028 * sway * spin,
      "YXZ",
    );
    device.scale.set(present, present, 1 - 0.699 * spin);
    const target = -4.36 * push + 0.65 * tap;
    const y =
      target * (1 - down) +
      down * (0.19 + 1.22 * focus - 1.36 * follow) * (1 - easeBack);
    const arc = sin(PI * spin);
    device.position.set(
      4.53 -
        0.23 * push +
        0.08 * follow -
        (1.35 + 0.39 * glance) * spin +
        0.6 * arc +
        0.05 * sway * spin,
      y + 0.71 * arc + spin * (0.13 + 0.08 * sway - 0.27 * recoil),
      4.15 * spin,
    );
    if (ending) {
      const catchUp = smooth((t - 20.36) / 0.94);
      const contact = device.localToWorld(new T.Vector3(-2.26, -2.04, -0.26));
      right.position
        .set(3, -1.33 - (1 - enter) * 7, 1.85)
        .lerp(contact, catchUp);
      right.rotation.set(0.04, -0.35 * catchUp, -0.14);
      right.scale.setScalar(0.84 * enter);
      right.scale.x *= -1;
      for (const [i, grip] of [left, right].entries()) {
        const origin = buddy.localToWorld(
          new T.Vector3(i ? 0.66 : -0.63, -0.47, -0.16),
        );
        const tip = grip.getWorldPosition(new T.Vector3());
        if (i) tip.x += 0.1;
        connect(i, origin, tip);
        arms[i].visible = enter > 0.05;
      }
    }
  }
  if (bridge) device.position.y -= 11 * (1 - smooth((clock - 8.08) / 0.75));
  const puzzled =
    smooth((elapsed - 2.66) / 0.29) * (1 - smooth((elapsed - 4.13) / 0.35));
  puzzledFace.visible = puzzled > 0.02;
  if (puzzledFace.visible) {
    buddy.rotation.z += puzzled * (0.25 + 0.07 * sin(PI * elapsed * 2));
    buddy.rotation.x += puzzled * 0.18;
    buddy.scale.multiplyScalar(1 + 0.11 * puzzled);
    smile.visible = puzzled < 0.42;
    puzzledFace.visible = !smile.visible;
  }
  renderer.render(scene, camera);
  ctx.save();

  ctx.drawImage(renderer.domElement, 0, 0);
  ctx.restore();
  if (puzzled > 0) {
    const anchor = buddy.position.clone().project(camera);
    ctx.save();
    ctx.translate(
      ((1 + anchor.x) * W) / 2 + 115,
      ((1 - anchor.y) * H) / 2 - 23,
    );
    ctx.rotate(0.18 + 0.085 * sin(PI * elapsed * 2));
    ctx.scale(puzzled, puzzled);
    ctx.lineJoin = "round";
    ctx.font = '900 95px "Avenir Next"';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.strokeStyle = ink;
    ctx.lineWidth = 17;
    ctx.strokeText("?", 0, 5);
    ctx.strokeStyle = white;
    ctx.lineWidth = 13;
    ctx.strokeText("?", 0, 0);
    ctx.fillStyle = "#ca2470";
    ctx.fillText("?", 0, 0);
    ctx.restore();
  }
  function headline(a, b, x, y, w, age, size = 178) {
    let offset = 1 - smooth(age / (intro ? 0.54 : 0.36)),
      delay = 1 - smooth((age - 0.16) / (intro ? 0.54 : 0.36));
    ctx.save();
    ctx.globalAlpha = (1 - offset) * (intro ? 1 - smooth((t - 2.42) / 0.3) : 1);
    text(a, x, y + offset * 48, size, white, w);
    ctx.globalAlpha = (1 - delay) * (intro ? 1 - smooth((t - 2.42) / 0.3) : 1);
    text(b, x, y + size * 0.99 + delay * 48, size, lime, w);
    ctx.restore();
  }
  if (t < 0) {
    ctx.save();
    ctx.globalAlpha =
      smooth((t + 3.25) / 0.62) * (1 - smooth((t + 0.92) / 0.86));

    text(
      "Your song",
      1412,
      448 + 22 * (1 - smooth((t + 3.25) / 0.62)),
      112,
      white,
      790,
    );
    ctx.restore();
    ctx.save();
    ctx.globalAlpha =
      smooth((t + 2.87) / 0.56) * (1 - smooth((t + 0.92) / 0.86));
    text(
      "comes on.",
      1412,
      577 + 22 * (1 - smooth((t + 2.87) / 0.56)),
      112,
      lime,
      790,
    );
    ctx.restore();
  } else if (intro)
    headline("You know", "the beat.", 1412, 452, 790, t + 0.12, 126);
  if (keysOn || (intro && elapsed >= 2.48)) {
    const title =
      elapsed < 4.5
        ? "But not the Chinese words?"
        : t < 5
          ? "Now you can!"
          : "Sing with pinyin.";
    ctx.save();
    ctx.globalAlpha =
      smooth((elapsed - 2.48) / 0.23) * smooth(Math.abs(t - 5) / 0.13);
    ctx.globalAlpha *=
      (1 - smooth((t - 7.68) / 0.32)) * smooth(Math.abs(elapsed - 4.5) / 0.13);
    text(title, 960, 120, 90, white, 1480);
    ctx.restore();
    ctx.save();
    ctx.globalAlpha =
      smooth((t - 4) / 0.3) *
      smooth(Math.abs(t - 6) / 0.21) *
      (1 - smooth((t - 7.77) / 0.23));
    if (t >= 4)
      text(
        Math.floor(t / 2) % 2 === 0
          ? "Chrysanthemums fade."
          : "Sorrow covers the ground.",
        960,
        932,
        58,
        lime,
        1360,
      );
    ctx.restore();
  }
  if (bridge) {
    ctx.save();
    ctx.globalAlpha =
      smooth((clock - 8.25) / 0.38) * (1 - smooth((clock - 9.68) / 0.32));

    text("Jay Chou", 515, 765, 72, white, 850);
    ctx.restore();
  } else if (show) {
    const step = t < 12 ? 0 : t < 13.68 ? 1 : 2;
    const [first, second, caption] = [
      ["Find your", "favourite song.", "Type the title in pinyin."],
      ["Tap a line", "to sync.", "Choose the line you hear."],
      ["Lyrics scroll", "automatically.", "Just keep singing."],
    ][step];
    const appear = smooth((t - [8.62, 12, 13.68][step]) / 0.38);
    const leave = smooth((t - [11.68, 13.38, 19.52][step]) / 0.32);
    ctx.save();
    ctx.globalAlpha = appear * (1 - leave);
    text(first, 490, 450, 105, white, 845);
    text(second, 490, 554, 105, lime, 845);
    text(caption, 490, 663, 50, white, 847);
    ctx.restore();
  }
  if (ending) {
    const brand = smooth((t - 20.15) / 0.69);
    ctx.save();
    ctx.globalAlpha = brand;
    ctx.translate(534, 343 + 46 * (1 - brand));
    text("Pinyin K", 0, -120, 144, lime, 634, 1);
    text("You know the beat.", 0, 12, 58, white, 664, 1);
    text("Now sing the words.", 0, 86, 60, white, 689, 1);
    ctx.globalAlpha = smooth((t - 21.32) / 0.51);
    ctx.drawImage(qr, -163, 181, 326, 326);
    text("pinyink.itsjin.com", 0, 560, 54, lime, 630, 1);
    ctx.restore();
    for (let i = 0; i < 3; i++) {
      const phase = (t - 20.4 - i * 0.63) / 1.53;
      if (phase > 0 && phase < 1) {
        ctx.save();
        ctx.globalAlpha = sin(PI * phase);
        text(
          i === 1 ? "♫" : "♪",
          1005 + 62 * sin(phase * 4 + i),
          399 - 320 * phase,
          73,
          lime,
          95,
          1,
        );
        ctx.restore();
      }
    }
  }
  if (!ending) {
    ctx.save();
    ctx.beginPath();
    ctx.globalAlpha = 1 - smooth((t - 19.2) / 0.46);
    ctx.roundRect(60, 54, 86, 86, 22);
    ctx.clip();
    ctx.drawImage(icon, 60, 54, 86, 86);
    ctx.restore();
  }
  return out.toDataURL("image/jpeg", 0.948).split(",")[1];
};
