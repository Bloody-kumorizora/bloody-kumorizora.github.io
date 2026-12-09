// 3D-машина на сайтах автосервисов: покрутить, поменять цвет и покрытие кузова, диски, суппорты, тонировку,
// открыть двери, включить фары. Модель и подход — как у DopAvto (dopavto-kabinet/site/car.js), но без услуг автозвука:
// только «примерочная». Грузится из boot.js, когда раздел подходит к экрану. three.js 0.160 лежит рядом, в /a/car/.
// Сгенерировано не руками: исходник — tools/car3d/car3d.js, в site/a/car/ копирует tools/build.py.
import * as THREE from "./three.module.js";
import { GLTFLoader } from "./GLTFLoader.js";
import { DRACOLoader } from "./DRACOLoader.js";
import { OrbitControls } from "./OrbitControls.js";
import { Reflector } from "./Reflector.js";

// два места: отдельный раздел #garage (старые сайты) или первый экран #svBox, где машина ещё и показывает зоны услуг
const root = document.getElementById("garage") || document.getElementById("svBox");
const HERO = root.id === "svBox";
const box = document.getElementById("gStage");
const loading = document.getElementById("gLoading");
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const BASE = new URL(".", import.meta.url).href;
const MODEL_URL = BASE + "car.glb?v=1";
const MODEL_BYTES = 2063088;

function fail(msg) {
  console.warn("3D недоступно:", msg);
  root.classList.add("g-off");
  if (HERO) { box.remove(); return; }   // на первом экране остаётся нарисованная машина
  loading.querySelector("span").textContent = "На этом устройстве 3D не открылась. Цвет и диски можно обсудить по телефону.";
  loading.querySelector("s")?.remove(); loading.querySelector("b")?.remove();
}

let renderer;
try { renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" }); }
catch (e) { fail(e); throw e; }
const SMALL = Math.min(innerWidth, innerHeight) < 700;
const PHONE = SMALL || matchMedia("(pointer: coarse)").matches;
let pixelRatio = Math.min(devicePixelRatio, PHONE ? 1.5 : 2);
renderer.setPixelRatio(pixelRatio);
// фон сцены = фон «колодца» в разделе: цвет --iron темы, затемнённый как в garage.css (color-mix 68% с чёрным)
const IRON = (getComputedStyle(root).getPropertyValue("--iron").trim().match(/^#([0-9a-f]{6})$/i) || [, "23282e"])[1];
const RGB = [0, 2, 4].map((i) => Math.round(parseInt(IRON.slice(i, i + 2), 16) * 0.68));
const BG = "#" + RGB.map((v) => v.toString(16).padStart(2, "0")).join("");
const bgA = (a) => `rgba(${RGB.join(",")},${a})`;
renderer.setClearColor(BG);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const EXPOSURE = 1.18;
renderer.toneMappingExposure = EXPOSURE;
renderer.shadowMap.enabled = !PHONE;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;
box.appendChild(renderer.domElement);
renderer.domElement.setAttribute("role", "img");
renderer.domElement.setAttribute("aria-label", "3D-модель машины. Тяните, чтобы покрутить");
renderer.domElement.style.touchAction = "pan-y";

const scene = new THREE.Scene();
scene.background = new THREE.Color(BG);
// студийная стена: у пола светлее (на неё падает свет), к потолку уходит в темноту. Пол вдали растворяется в том же тоне,
// поэтому линии горизонта нет — машина стоит как на бесшовном фоне фотостудии
const WALL = new THREE.Color(BG).lerp(new THREE.Color("#8fa2b6"), 0.16);
scene.fog = new THREE.Fog(WALL, 7, 15);
const dome = new THREE.Mesh(new THREE.SphereGeometry(22, 48, 24), new THREE.ShaderMaterial({
  uniforms: { uWall: { value: WALL }, uTop: { value: new THREE.Color(BG).multiplyScalar(0.55) } },
  vertexShader: "varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: `uniform vec3 uWall; uniform vec3 uTop; varying vec3 vP;
    void main() { float h = clamp(normalize(vP).y, 0.0, 1.0); gl_FragColor = vec4(mix(uWall, uTop, pow(smoothstep(0.0, 0.55, h), 0.7)), 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  side: THREE.BackSide, depthWrite: false, fog: false,
}));
dome.renderOrder = -2; scene.add(dome);

// студия: широкий софтбокс сверху и длинные световые полосы по бокам — они кладут на кузов те самые
// вытянутые блики, по которым читается форма машины; тёплый и холодный контровой свет обводят силуэт
let pmrem = new THREE.PMREMGenerator(renderer);
function studio() {
  const s = new THREE.Scene(); s.background = new THREE.Color("#0a0d12");
  const panel = (w, h, pos, k, tint = "#ffffff") => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(...pos); m.lookAt(0, 0, 0); s.add(m);
  };
  panel(9, 3, [0, 7, 0], 6);                                                  // верхний софтбокс
  panel(16, 0.5, [0, 1.6, 6.5], 7); panel(16, 0.5, [0, 1.6, -6.5], 7);        // длинные полосы вдоль бортов
  panel(16, 0.25, [0, 3.4, 6], 4); panel(16, 0.25, [0, 3.4, -6], 4);          // вторая линия, выше: блик по плечу кузова
  panel(3, 5, [8, 2.5, 3], 2.4, "#d8e6ff"); panel(3, 5, [-8, 2.5, -3], 2.4, "#ffe9cf");
  panel(7, 1.4, [0, 1.2, 9], 1.2, "#cfe0ff"); panel(7, 1.4, [0, 1.2, -9], 1.0, "#ffe7c7");
  const wall = new THREE.Mesh(new THREE.SphereGeometry(14, 32, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color("#2a3440").multiplyScalar(0.55), side: THREE.BackSide }));
  wall.scale.y = 0.5; s.add(wall);   // тёмно-серая студия вместо чёрной: отражения в лаке не проваливаются в черноту
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshBasicMaterial({ color: "#1a222c" }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -1; s.add(floor);
  return pmrem.fromScene(s, 0.03).texture;
}
scene.environment = studio();
renderer.domElement.addEventListener("webglcontextrestored", () => {
  const old = scene.environment; pmrem.dispose(); pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = studio(); old?.dispose(); renderer.shadowMap.needsUpdate = true; invalidate();
});
let dirty = 2;
const invalidate = () => { dirty = 2; };

const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 60);
const VIEWS = {
  front: { pos: [4.6, 1.45, -4.2], target: [0.2, 0.5, 0] },
  side: { pos: [0.2, 1.15, -7.4], target: [0.2, 0.55, 0] },
  rear: { pos: [-4.7, 1.6, -3.9], target: [0.2, 0.5, 0] },
  wheel: null,   // считается по модели: переднее колесо со стороны камеры
};
let view = "front";
camera.position.set(...VIEWS.front.pos);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(...VIEWS.front.target);
controls.enableDamping = true; controls.dampingFactor = 0.08;
controls.enablePan = false; controls.zoomSpeed = 0.8;
controls.minDistance = 2.2; controls.maxDistance = 12;
controls.minPolarAngle = 0.35; controls.maxPolarAngle = 1.47;
// подиум: пока посетитель не взялся за машину сам, она медленно поворачивается, как на выставке
controls.autoRotateSpeed = -0.45;

const hemi = new THREE.HemisphereLight("#d6e0ee", "#0b0f14", 0.35); scene.add(hemi);
const key = new THREE.DirectionalLight("#fff3e3", 1.6); key.position.set(2.5, 8, -2);
key.castShadow = true; key.shadow.mapSize.setScalar(2048);
Object.assign(key.shadow.camera, { left: -3.5, right: 3.5, top: 3.5, bottom: -3.5, near: 1, far: 20 });
key.shadow.bias = -0.0003; key.shadow.normalBias = 0.02; key.shadow.radius = 5;
scene.add(key);
// контровой свет сзади-сверху: светлая кромка по крыше и плечам отделяет тёмную машину от тёмного фона
const rim = new THREE.DirectionalLight("#cfe0ff", 1.1); rim.position.set(-5, 4, 4); scene.add(rim);
const rim2 = new THREE.DirectionalLight("#ffe2c2", 0.7); rim2.position.set(5, 3, 5); scene.add(rim2);

const radial = (stops) => {
  const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d");
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128); stops.forEach(([o, col]) => gr.addColorStop(o, col));
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
};
let mirror = null;
if (!SMALL) {   // глянцевый пол шоурума — только на компьютере
  mirror = new Reflector(new THREE.PlaneGeometry(40, 40), { clipBias: 0.003, textureWidth: 1024, textureHeight: 1024, color: new THREE.Color("#7d8894") });
  mirror.rotation.x = -Math.PI / 2; mirror.position.y = -0.001; scene.add(mirror);
}
const FL = new THREE.Color(BG).lerp(WALL, 0.45).convertLinearToSRGB();
const flA = (a) => `rgba(${[FL.r, FL.g, FL.b].map((v) => Math.round(v * 255)).join(",")},${a})`;
const floorTop = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshBasicMaterial({
  // вдали пол светлеет к тону стены: без тёмной полосы между отражениями у машины и фоном
  map: radial([[0, flA(.74)], [.18, flA(.86)], [.42, flA(1)], [1, flA(1)]]),
  transparent: true, depthWrite: false }));
floorTop.rotation.x = -Math.PI / 2; floorTop.position.y = 0.0005; floorTop.renderOrder = -1; scene.add(floorTop);
const pool = new THREE.Mesh(new THREE.PlaneGeometry(12, 8), new THREE.MeshBasicMaterial({ map: radial([[0, "rgba(130,160,195,.34)"], [.55, "rgba(60,80,105,.14)"], [1, "rgba(0,0,0,0)"]]), transparent: true, depthWrite: false }));
pool.rotation.x = -Math.PI / 2; pool.position.y = 0.001; scene.add(pool);
const ao = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 2.7), new THREE.MeshBasicMaterial({ map: radial([[0, "rgba(0,0,0,.75)"], [.6, "rgba(0,0,0,.35)"], [1, "rgba(0,0,0,0)"]]), transparent: true, depthWrite: false }));
ao.rotation.x = -Math.PI / 2; ao.position.set(0.24, 0.002, 0); scene.add(ao);
const shadow = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.ShadowMaterial({ opacity: 0.45 }));
shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.003; shadow.receiveShadow = true; shadow.visible = !PHONE; scene.add(shadow);

// ---------- машина
const car = new THREE.Group(); scene.add(car);
let model = null;
const N = {};
const paintMats = new Set(), rimMats = new Set(), rimAccentMats = new Set(), brakeMats = new Set(), headMats = new Set(), tintMats = new Set();
const pivots = {};
let wheels = [];
const WHEEL_R = 0.38, INTRO_DIST = 5.5;
const intro = { on: false, wait: false, t: 0, dur: 3.2, pitch: 0, pitchV: 0 };
const qSpin = new THREE.Quaternion();
let arrived = false;

function partName(o) { let n = o; while (n && n !== model) { if (n.name && !/^Mesh|^node/.test(n.name)) return n.name; n = n.parent; } return ""; }
function wheelAxis(g, axleWorld) {
  let tire = null; g.traverse((o) => { if (!tire && o.isMesh && /Tire/i.test(o.material?.name || "")) tire = o; });
  if (!tire) g.traverse((o) => { if (!tire && o.isMesh) tire = o; });
  tire.geometry.computeBoundingBox(); const sz = tire.geometry.boundingBox.getSize(new THREE.Vector3());
  const local = sz.x <= sz.y && sz.x <= sz.z ? new THREE.Vector3(1, 0, 0) : sz.y <= sz.z ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1);
  const q = new THREE.Quaternion(); for (let o = tire; o && o !== g; o = o.parent) q.premultiply(o.quaternion);
  const axis = local.applyQuaternion(q).normalize();
  if (axis.clone().applyQuaternion(g.getWorldQuaternion(new THREE.Quaternion())).dot(axleWorld) < 0) axis.negate();
  return axis;
}
function straightenFrontWheels(axleWorld) {   // в исходной модели руль вывернут — ставим колёса ровно
  for (const n of ["WheelFrontL", "WheelFrontR"]) {
    const g = N[n]; if (!g) continue;
    const ax = wheelAxis(g, axleWorld).applyQuaternion(g.getWorldQuaternion(new THREE.Quaternion())); ax.y = 0; ax.normalize();
    const target = axleWorld.clone(); target.y = 0; target.normalize();
    const newWorld = new THREE.Quaternion().setFromUnitVectors(ax, target).multiply(g.getWorldQuaternion(new THREE.Quaternion()));
    g.quaternion.copy(g.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(newWorld)); g.updateMatrixWorld(true);
  }
}
function rollWheels(dist) {
  const a = dist / WHEEL_R;
  for (const w of wheels) { qSpin.setFromAxisAngle(w.axis, a); for (const c of w.spin) { c.position.applyQuaternion(qSpin); c.quaternion.premultiply(qSpin); } }
}
async function paintVariant(gltf, variant) {   // KHR_materials_variants: 2 — графит
  const parser = gltf.parser, jobs = [];
  gltf.scene.traverse((o) => {
    const ext = o.isMesh && o.userData.gltfExtensions?.KHR_materials_variants; if (!ext) return;
    const map = ext.mappings.find((m) => m.variants.includes(variant)); if (!map) return;
    jobs.push(parser.getDependency("material", map.material).then((mat) => { o.material = mat; parser.assignFinalMaterial(o); }));
  });
  await Promise.all(jobs);
}
function dress(m) {
  if (m.userData.dressed) return; m.userData.dressed = true;
  const n = m.name || "";
  if (/^Paint 2/.test(n)) { m.color.set("#121417"); m.metalness = 0.2; m.roughness = 0.22; if ("clearcoat" in m) { m.clearcoat = 1; m.clearcoatRoughness = 0.03; } }
  if (n === "Mirror") { m.metalness = 1; m.roughness = 0.02; m.envMapIntensity = 2; }
  if (n === "Glass") { m.roughness = 0; m.metalness = 0; m.envMapIntensity = 2.2; m.color.set("#1a2026"); m.transmission = 0; m.transparent = true; if ("clearcoat" in m) { m.clearcoat = 1; m.clearcoatRoughness = 0; } }
  if (n === "Tiretread" || n === "Tireside") { m.color.set(n === "Tiretread" ? "#111214" : "#16171a"); m.roughness = 0.88; m.metalness = 0; m.envMapIntensity = 0.6; }
  if (n === "Disc") { m.color.set("#8d9298"); m.metalness = 1; m.roughness = 0.38; }
  if (n === "Hardware") { m.color.set("#b9bec4"); m.metalness = 1; m.roughness = 0.25; }
  if (/^Interior 3/.test(n)) { m.color.set("#5a3a26"); m.roughness = 0.6; m.metalness = 0; }
  if (n === "Brakelight") { m.color.set("#2a0003"); m.emissive.set("#ff0a12"); m.emissiveIntensity = 2.4; m.roughness = 0.08; m.metalness = 0; }
  if (n === "Signallight") { m.color.set("#1a0d00"); m.emissive.set("#ff8a00"); m.emissiveIntensity = 1.6; m.roughness = 0.08; }
  if (n === "Headlight") { m.color.set("#0a0c10"); m.emissive.set("#dfeeff"); m.emissiveIntensity = 1.2; m.roughness = 0.06; }
  // на телефоне двусторонние прозрачные детали — в один проход, иначе кадр вдвое дороже
  if (PHONE && m.side === THREE.DoubleSide) m.forceSinglePass = true;
  if (m.transmission > 0) { m.transmission = 0; m.transparent = true; }
  m.needsUpdate = true;
}
function makeDoors() {
  if (N.BodyDoorLColor1) pivots.doorL = N.BodyDoorLColor1;
  if (N.BodyDoorRColor1) pivots.doorR = N.BodyDoorRColor1;
  for (const [k, side] of [["doorL", 1], ["doorR", -1]]) {   // двери «ламбо»: вверх у передней петли и чуть наружу
    const d = pivots[k]; if (!d) continue;
    const toParent = d.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
    Object.assign(d.userData, { restQ: d.quaternion.clone(), side,
      axisX: new THREE.Vector3(1, 0, 0).applyQuaternion(toParent).normalize(),
      axisZ: new THREE.Vector3(0, 0, 1).applyQuaternion(toParent).normalize() });
  }
}

// ---------- лучи фар
const fx = new THREE.Group(); scene.add(fx);
const beamMat = (color, strength) => new THREE.ShaderMaterial({
  uniforms: { uColor: { value: new THREE.Color(color) }, uStrength: { value: strength } },
  vertexShader: `varying float vT; varying vec3 vN; varying vec3 vV; varying float vY;
    void main() { vT = uv.y; vec4 wp = modelMatrix * vec4(position, 1.0); vY = wp.y;
      vec4 mv = viewMatrix * wp; vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `uniform vec3 uColor; uniform float uStrength; varying float vT; varying vec3 vN; varying vec3 vV; varying float vY;
    void main() {
      float along = pow(vT, 1.8) * smoothstep(1.0, 0.94, vT);
      float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.6);
      float floorFade = smoothstep(0.0, 0.22, vY);
      gl_FragColor = vec4(uColor * uStrength * along * edge * floorFade, 1.0);
    }`,
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
});
const beams = [];
function buildBeams() {
  // фары: общий габарит передних светящихся деталей; лучи — у левого и правого края
  const bb = new THREE.Box3();
  model.traverse((o) => { if (o.isMesh && o.material?.name === "Headlight") { const b = new THREE.Box3().setFromObject(o); if (b.max.x > 0.8) bb.union(b); } });
  if (bb.isEmpty()) return;
  const w = bb.max.z - bb.min.z, cy = (bb.min.y + bb.max.y) / 2, fx0 = bb.max.x - 0.05;
  const sides = [[new THREE.Vector3(fx0, cy, bb.min.z + w * 0.12)], [new THREE.Vector3(fx0, cy, bb.max.z - w * 0.12)]];
  for (const s of sides) {
    if (!s.length) continue;
    const c = s.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(s.length);
    const local = c;   // мир, машина стоит в нуле; группа fx ездит вместе с машиной (см. draw)
    const dir = new THREE.Vector3(1, -0.09, 0).normalize(), len = 3.6, radius = 0.8;
    const g = new THREE.CylinderGeometry(0.03, radius, len, 48, 6, true); g.translate(0, -len / 2, 0);
    const m = new THREE.Mesh(g, beamMat("#fff1cf", 0.3));
    m.position.copy(local); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
    m.visible = false; fx.add(m); beams.push(m);
    const hit = Math.min(len, local.y / Math.max(0.05, -dir.y));
    const spot = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: radial([[0, "rgba(255,240,205,.5)"], [.5, "rgba(255,232,190,.16)"], [1, "rgba(0,0,0,0)"]]), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    spot.position.set(local.x + hit * 0.75, 0.004, local.z); spot.rotation.x = -Math.PI / 2;
    spot.scale.set(hit * 1.2, radius * 1.3, 1); spot.visible = false; fx.add(spot); beams.push(spot);
  }
}

// ---------- зоны услуг (первый экран): камера подлетает к месту работы, там светится метка
const KEY = getComputedStyle(root).getPropertyValue("--key-hi").trim() || "#7fd4c1";
const marker = new THREE.Group(); marker.visible = false; fx.add(marker);
const glowTex = radial([[0, "rgba(255,255,255,1)"], [.22, "rgba(255,255,255,.55)"], [.5, "rgba(255,255,255,.12)"], [1, "rgba(255,255,255,0)"]]);
const ringTex = (() => {
  const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d");
  g.strokeStyle = "#fff"; g.lineWidth = 10; g.beginPath(); g.arc(128, 128, 110, 0, Math.PI * 2); g.stroke();
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; return tx;
})();
const spriteMat = (map) => new THREE.SpriteMaterial({ map, color: new THREE.Color(KEY), transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
const glow = new THREE.Sprite(spriteMat(glowTex)); glow.scale.setScalar(0.55); marker.add(glow);
const core = new THREE.Sprite(spriteMat(glowTex)); core.material.color.set("#ffffff"); core.scale.setScalar(0.12); marker.add(core);
const ring = new THREE.Sprite(spriteMat(ringTex)); marker.add(ring);
marker.renderOrder = 10; marker.traverse((o) => (o.renderOrder = 10));
// где зона на машине: доли габарита. x: 0 — зад, 1 — нос; y: 0 — пол, 1 — крыша; z: 0 — ближний к камере борт.
// cam — откуда смотреть, смещение от метки в метрах
const ZONES = {
  engine: { at: [0.77, 0.62, 0.5], cam: [3.1, 2.2, -2.7] },
  ac: { at: [0.98, 0.36, 0.5], cam: [3.4, 1.0, -1.9] },
  oil: { at: [0.76, 0.2, 0.5], cam: [2.9, 0.75, -3.0] },
  diag: { at: [0.6, 0.6, 0.5], cam: [2.4, 1.7, -3.0] },
  gear: { at: [0.815, 0.33, 0.3], cam: [2.2, 1.7, -3.1] },
  exhaust: { at: [0.05, 0.22, 0.5], cam: [-3.2, 1.0, -2.2] },
  elec: { at: [0.96, 0.48, 0.18], cam: [3.1, 0.9, -2.7] },
  glass: { at: [0.66, 0.74, 0.5], cam: [3.3, 1.9, -2.5] },
  body: { at: [0.5, 0.52, 0.0], cam: [0.9, 0.9, -4.4] },
  tire: { wheel: true, cam: [1.2, 0.35, -2.3] },
  susp: { wheel: true, up: 0.3, cam: [1.6, 0.9, -3.1] },
};
const zone = { name: null, t: 0 };
let carBox = null, frontWheel = null;
function zonePoint(z) {
  const d = ZONES[z]; if (!d || !carBox) return null;
  if (d.wheel) return frontWheel ? frontWheel.clone().add(new THREE.Vector3(0, d.up || 0, 0)) : null;
  const s = carBox.getSize(new THREE.Vector3());
  return new THREE.Vector3(carBox.min.x + d.at[0] * s.x, carBox.min.y + d.at[1] * s.y, carBox.min.z + d.at[2] * s.z);
}
// ---------- узлы под кузовом: кузов становится полупрозрачным, внутри светится то, с чем работает сервис.
// В модели нет мотора и коробки — узлы собраны из простых тел по габаритам машины, как в DopAvto «узлы услуг».
let units = new THREE.Group(); units.visible = false;    // в группе машины, но в мировых осях (см. загрузку)
const unitParts = {};                                     // зона → список групп
const UNIT_OF = { engine: ["engine"], diag: ["engine", "elec"], oil: ["oil", "engine"], gear: ["gear"], susp: ["susp"], elec: ["elec"], exhaust: ["exhaust"], ac: ["ac"] };
const unitMats = [];
const steel = (color, rough = 0.32, metal = 0.9) => {
  const m = new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: rough, envMapIntensity: 0.9, transparent: true, opacity: 0, emissive: new THREE.Color(KEY), emissiveIntensity: 0 });
  return m;
};
// настоящие модели узлов (Sketchfab, CC BY 4.0, авторы — в подписи под машиной): мотор, коробка, генератор, амортизатор.
// Если какая-то не загрузилась, на её месте остаётся узел из простых тел.
function adoptPart(scene) {
  const seen = new Map();
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const out = mats.map((m) => {
      if (seen.has(m)) return seen.get(m);
      const n = m.clone(); n.transparent = true; n.opacity = 0; n.envMapIntensity = 0.9;
      n.emissive = new THREE.Color(KEY); n.emissiveIntensity = 0; n.side = THREE.FrontSide;
      seen.set(m, n); return n;
    });
    o.material = Array.isArray(o.material) ? out : out[0];
  });
  return scene;
}
// копия модели, повёрнутая (rot) и уменьшенная так, чтобы её наибольший размер был size, с центром в at
function fitPart(src, at, size, rot) {
  const o = src.clone(true); if (rot) o.rotation.set(...rot); o.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(o), sz = bb.getSize(new THREE.Vector3());
  o.position.sub(bb.getCenter(new THREE.Vector3()));
  const w = new THREE.Group(); w.add(o); w.scale.setScalar(size / Math.max(sz.x, sz.y, sz.z)); w.position.copy(at);
  return w;
}
// узлы собираются в группу U (по зонам — в parts); возвращает их материалы: им draw() меняет прозрачность и подсветку
function buildUnits(real = {}, U = units, parts = unitParts) {
  const s = carBox.getSize(new THREE.Vector3()), b = carBox.min;
  const P = (x, y, z) => new THREE.Vector3(b.x + x * s.x, b.y + y * s.y, b.z + z * s.z);
  const M = { block: steel("#5f666e", 0.42), dark: steel("#2b3036", 0.5, 0.6), cover: steel("#a3342c", 0.3, 0.5), bright: steel("#aeb4ba", 0.22),
    copper: steel("#b8743f", 0.35), red: steel("#c0392b", 0.4, 0.2), black: steel("#15181b", 0.55, 0.2), spring: steel("#d9b13b", 0.3, 0.8) };
  const add = (zoneKey, ...objs) => { const g = new THREE.Group(); g.userData.zone = zoneKey; objs.forEach((o) => g.add(o)); U.add(g); (parts[zoneKey] ||= []).push(g); return g; };
  const mesh = (geo, mat, pos, rot) => { const m = new THREE.Mesh(geo, mat); m.position.copy(pos); if (rot) m.rotation.set(...rot); return m; };
  const tube = (pts, r, mat) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, r, 10, false), mat);

  // мотор: блок, клапанная крышка, катушки, впуск, шкив с ремнём
  const e = P(0.78, 0.4, 0.5);
  if (real.engine) add("engine", fitPart(real.engine, e.clone().add(new THREE.Vector3(0, 0.04, 0)), PART_FIT.engine.size, PART_FIT.engine.rot)).userData.real = true;
  else { const eng = [mesh(new THREE.BoxGeometry(0.42, 0.26, 0.52), M.block, e),
    mesh(new THREE.BoxGeometry(0.36, 0.07, 0.46), M.cover, e.clone().add(new THREE.Vector3(-0.02, 0.165, 0)))];
  for (let i = 0; i < 4; i++) {
    const z = -0.165 + i * 0.11;
    eng.push(mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.07, 16), M.black, e.clone().add(new THREE.Vector3(-0.02, 0.23, z))));
    eng.push(tube([e.clone().add(new THREE.Vector3(-0.19, 0.08, z)), e.clone().add(new THREE.Vector3(-0.3, 0.2, z * 0.7)), e.clone().add(new THREE.Vector3(-0.27, 0.3, 0))], 0.022, M.bright));
  }
  const pul = e.clone().add(new THREE.Vector3(0.06, -0.02, 0.29));
  eng.push(mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.035, 32), M.bright, pul, [Math.PI / 2, 0, 0]));
  eng.push(mesh(new THREE.TorusGeometry(0.11, 0.012, 8, 40), M.black, pul, [0, 0, 0]));
  add("engine", ...eng); }

  // коробка передач: колокол сцепления и картер сбоку от мотора, приводы к передним колёсам
  // коробка — на ближнем к зрителю борту, иначе её заслоняет мотор
  const g0 = e.clone().add(new THREE.Vector3(-0.02, -0.06, -0.36)), gc = g0.clone().add(new THREE.Vector3(0, -0.02, -0.17));
  // настоящая коробка — за мотором по центру машины: у колеса её закрывает шина (колёса сквозь кузов не просвечивают)
  const gReal = e.clone().add(new THREE.Vector3(-0.56, -0.06, 0));
  const gear = real.gearbox ? [fitPart(real.gearbox, gReal, PART_FIT.gearbox.size, PART_FIT.gearbox.rot)] : [mesh(new THREE.CylinderGeometry(0.2, 0.15, 0.14, 40), M.block, g0, [Math.PI / 2, 0, 0]),
    mesh(new THREE.BoxGeometry(0.3, 0.22, 0.2), M.block, gc),
    mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.08, 20), M.bright, gc.clone().add(new THREE.Vector3(0.05, 0.14, 0))),
    mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.2, 10), M.bright, gc.clone().add(new THREE.Vector3(-0.08, 0.2, 0)), [0, 0, 0.5])];
  if (!real.gearbox) for (let i = 0; i < 4; i++) gear.push(mesh(new THREE.BoxGeometry(0.31, 0.012, 0.012), M.dark, gc.clone().add(new THREE.Vector3(0, -0.07 + i * 0.045, -0.104))));
  const fws = wheels.slice(0, 2).map((w) => w.g.getWorldPosition(new THREE.Vector3()));
  if (!real.gearbox) for (const w of fws) gear.push(tube([g0.clone().add(new THREE.Vector3(0, -0.06, w.z < g0.z ? -0.08 : 0.26)), new THREE.Vector3(w.x, w.y, (w.z + g0.z) / 2), new THREE.Vector3(w.x, w.y, w.z + (w.z < 0 ? 0.1 : -0.1))], 0.025, M.bright));
  add("gear", ...gear).userData.real = !!real.gearbox;
  if (real.gearbox) { ZONES.gear.at = [(gReal.x - b.x) / s.x, (gReal.y + 0.06 - b.y) / s.y, (gReal.z - b.z) / s.z]; ZONES.gear.cam = [0.5, 1.25, -1.95]; }

  // подвеска: у каждого колеса амортизатор, пружина и рычаг
  for (const w of wheels) {
    const c = w.g.getWorldPosition(new THREE.Vector3()), inward = c.z < 0 ? 1 : -1, top = c.y + 0.42;
    const base = new THREE.Vector3(c.x, c.y + 0.02, c.z + inward * 0.2);
    const helix = []; for (let i = 0; i <= 90; i++) { const t = i / 90, a = t * Math.PI * 2 * 6; helix.push(new THREE.Vector3(c.x + Math.cos(a) * 0.06, base.y + 0.1 + t * (top - base.y - 0.16), base.z + Math.sin(a) * 0.06)); }
    const strut = real.coilover ? [fitPart(real.coilover, new THREE.Vector3(c.x, (top + base.y) / 2, base.z), (top - base.y) * 1.1, PART_FIT.coilover.rot)]
      : [tube(helix, 0.011, M.spring), mesh(new THREE.CylinderGeometry(0.028, 0.028, top - base.y, 16), M.bright, new THREE.Vector3(c.x, (top + base.y) / 2, base.z))];
    add("susp", ...strut,
      mesh(new THREE.BoxGeometry(0.12, 0.03, 0.38), M.dark, new THREE.Vector3(c.x, c.y - 0.05, c.z + inward * 0.3))).userData.real = !!real.coilover;
  }

  // электрика: аккумулятор, генератор, стартер и провода
  // аккумулятор — рядом с мотором, под капотом: у самого носа он торчал сквозь бампер
  const bt = e.clone().add(new THREE.Vector3(0.06, 0.04, -0.5));
  ZONES.elec.at = [(bt.x - b.x) / s.x, (bt.y + 0.14 - b.y) / s.y, (bt.z - b.z) / s.z];
  const alt = e.clone().add(new THREE.Vector3(0.12, 0.05, 0.32)), st = g0.clone().add(new THREE.Vector3(0.12, -0.12, 0.05));
  add("elec", mesh(new THREE.BoxGeometry(0.24, 0.17, 0.16), M.black, bt),
    mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.03, 12), M.red, bt.clone().add(new THREE.Vector3(0.07, 0.1, 0.04))),
    mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.03, 12), M.dark, bt.clone().add(new THREE.Vector3(-0.07, 0.1, 0.04))),
    real.alternator ? fitPart(real.alternator, alt, PART_FIT.alternator.size, PART_FIT.alternator.rot) : mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.1, 24), M.bright, alt, [Math.PI / 2, 0, 0]),
    mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.16, 20), M.block, st, [0, 0, Math.PI / 2]),
    tube([bt.clone().add(new THREE.Vector3(0.07, 0.12, 0.04)), bt.clone().add(new THREE.Vector3(0.02, 0.2, 0.15)), alt.clone().add(new THREE.Vector3(0, 0.08, 0))], 0.009, M.red),
    tube([bt.clone().add(new THREE.Vector3(0.07, 0.12, 0.04)), bt.clone().add(new THREE.Vector3(-0.1, 0.0, 0.2)), st.clone().add(new THREE.Vector3(0, 0.05, 0))], 0.009, M.copper));

  // масло: поддон под мотором и фильтр
  add("oil", mesh(new THREE.BoxGeometry(0.36, 0.08, 0.44), M.dark, e.clone().add(new THREE.Vector3(0, -0.18, 0))),
    mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.11, 24), M.copper, e.clone().add(new THREE.Vector3(0.12, -0.1, -0.29)), [Math.PI / 2, 0, 0]));

  // выхлоп: от мотора под днищем назад, глушитель у заднего бампера
  const ex = [e.clone().add(new THREE.Vector3(-0.2, -0.1, -0.12)), P(0.66, 0.08, 0.45), P(0.4, 0.07, 0.5), P(0.14, 0.08, 0.5), P(0.03, 0.1, 0.38)];
  add("exhaust", tube(ex, 0.03, M.bright), mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.42, 28), M.block, P(0.12, 0.1, 0.48), [0, 0, Math.PI / 2]));

  // кондиционер: радиатор-конденсатор перед мотором, компрессор и трубки
  const cd = P(0.96, 0.34, 0.5);
  const fins = mesh(new THREE.BoxGeometry(0.03, 0.26, 0.9), M.block, cd);
  const comp = e.clone().add(new THREE.Vector3(0.14, -0.1, -0.18));
  add("ac", fins, mesh(new THREE.BoxGeometry(0.035, 0.28, 0.06), M.dark, cd.clone().add(new THREE.Vector3(0, 0, 0.47))),
    mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.12, 24), M.bright, comp, [Math.PI / 2, 0, 0]),
    tube([cd.clone().add(new THREE.Vector3(-0.02, 0.1, 0.3)), comp.clone().add(new THREE.Vector3(0.05, 0.12, 0.1)), comp.clone().add(new THREE.Vector3(0, 0.06, 0))], 0.012, M.bright));

  // узлы крупнее натуральной величины: на первом экране их должно быть хорошо видно сквозь кузов
  const GROW = { engine: 1.15, gear: 1.25, elec: 1.25, oil: 1.15, ac: 1.2, susp: 1.15, exhaust: 1 };
  for (const g of U.children) {
    const k = GROW[g.userData.zone] || 1; if (k === 1 || g.userData.real) continue;   // настоящие модели уже нужного размера
    const c = new THREE.Box3().setFromObject(g).getCenter(new THREE.Vector3());
    for (const o of g.children) { o.position.sub(c).multiplyScalar(k).add(c); o.scale.multiplyScalar(k); }
  }
  const mats = new Set();
  U.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.renderOrder = 2; o.userData.unit = true; [].concat(o.material).forEach((m) => mats.add(m)); } });
  return [...mats];
}
// кузов на время показа узлов: все детали, кроме колёс и тормозов
const shellMats = new Set();
function collectShell() {
  const wheelSet = new Set(); for (const w of wheels) w.g.traverse((o) => wheelSet.add(o));
  model.traverse((o) => {
    if (!o.isMesh || wheelSet.has(o) || /^(Brake|Disc|Rim1|Rim2|Tiretread|Tireside)$/.test(o.material?.name || "")) return;
    const m = o.material; if (shellMats.has(m)) return;
    m.userData.op = m.transparent ? m.opacity : 1; m.userData.tr = m.transparent; m.userData.dw = m.depthWrite;
    shellMats.add(m);
  });
}
function applyXray(x) {
  shellMats.forEach((m) => {
    const op = THREE.MathUtils.lerp(m.userData.op, Math.min(m.userData.op, 0.1), x);
    const t = m.userData.tr || op < 0.999;
    if (m.transparent !== t) { m.transparent = t; m.needsUpdate = true; }
    m.opacity = op; m.depthWrite = x > 0.5 ? false : m.userData.dw;
  });
}
const wantUnits = (z) => !!(state.xray && UNIT_OF[z] && UNIT_OF[z].some((k) => unitParts[k]));

function setZone(z, user) {
  zone.name = z; zone.t = 0;
  if (!model) return;
  const p = zonePoint(z);
  marker.visible = !!p; if (p) marker.position.copy(p);
  goal.xray = wantUnits(z) ? 1 : 0;
  units.children.forEach((g) => (g.visible = !!UNIT_OF[z]?.includes(g.userData.zone)));
  goal.lights = state.lights ? 1 : 0;   // луч фар проходил сквозь аккумулятор — у электрики фары только по кнопке
  if (user && !z) {   // выбор услуги сняли: общий вид, машина снова медленно поворачивается
    root.classList.remove("g-touched");
    goView("front", true);
    return;
  }
  if (user && p) {
    root.classList.add("g-touched");
    view = "zone"; spinWheels = (z === "tire" || z === "susp") && !reduce;
    const c = ZONES[z].cam, pos = p.clone().add(new THREE.Vector3(...c));
    camGoal = { ...fit({ pos: pos.toArray(), target: p.toArray() }), slow: false };
    if (reduce) { camera.position.copy(camGoal.pos); controls.target.copy(camGoal.target); camGoal = null; }
  }
  invalidate();
}

// ---------- варианты (значения кнопок в разметке → материалы)
const FINISH = {
  gloss: { metalness: 0.15, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.03, env: 1.25 },
  metal: { metalness: 0.7, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.04, env: 1.45 },
  matte: { metalness: 0.05, roughness: 0.55, clearcoat: 0, clearcoatRoughness: 0.5, env: 0.65 },
};
const RIMS = {
  silver: { color: "#d9dde1", metalness: 1, roughness: 0.2, acc: "#0b0c0e" },
  graphite: { color: "#3c4147", metalness: 0.85, roughness: 0.3, acc: "#0b0c0e" },
  black: { color: "#111214", metalness: 0.5, roughness: 0.16, acc: "#1d1f22" },
  bronze: { color: "#8c6a3f", metalness: 1, roughness: 0.32, acc: "#2a2118" },
};
const TINT = { none: { color: "#3a4650", opacity: 0.32 }, light: { color: "#1c242b", opacity: 0.62 }, dark: { color: "#06080a", opacity: 0.9 } };
const state = { color: null, finish: "metal", rims: "silver", calipers: null, tint: "none", doors: false, lights: false, xray: true };
const anim = { doors: 0, lights: 0, xray: 0 }, goal = { doors: 0, lights: 0, xray: 0 };
const fade = { from: new THREE.Color(), to: new THREE.Color(), t: 1 };

function applyFinish() {
  const f = FINISH[state.finish];
  paintMats.forEach((m) => { m.metalness = f.metalness; m.roughness = f.roughness; m.envMapIntensity = f.env; if ("clearcoat" in m) { m.clearcoat = f.clearcoat; m.clearcoatRoughness = f.clearcoatRoughness; } });
}
function applyRims() {
  const r = RIMS[state.rims];
  rimMats.forEach((m) => { m.color.set(r.color); m.metalness = r.metalness; m.roughness = r.roughness; });
  rimAccentMats.forEach((m) => m.color.set(r.acc));
}
function applyCalipers() { brakeMats.forEach((m) => m.color.set(state.calipers)); }
function applyTint() { const t = TINT[state.tint]; tintMats.forEach((m) => { m.color.set(t.color); m.opacity = t.opacity; m.userData.op = t.opacity; }); }
function set(name, value) {
  if (!(name in state)) return;
  state[name] = value;
  if (!model) return;
  if (name === "color") { fade.from.copy([...paintMats][0]?.color || fade.to); fade.to.set(value); fade.t = reduce ? 1 : 0; if (reduce) paintMats.forEach((m) => m.color.copy(fade.to)); }
  if (name === "finish") applyFinish();
  if (name === "rims") applyRims();
  if (name === "calipers") applyCalipers();
  if (name === "tint") applyTint();
  if (name === "doors") goal.doors = value ? 1 : 0;
  if (name === "lights") goal.lights = value ? 1 : 0;
  if (name === "xray") goal.xray = wantUnits(zone.name) ? 1 : 0;
  renderer.shadowMap.needsUpdate = true; invalidate();
}

// ---------- загрузка
const loader = new GLTFLoader();
const draco = new DRACOLoader(); draco.setDecoderPath(BASE + "draco/"); draco.preload(); loader.setDRACOLoader(draco);
// поворот и наибольший размер (в метрах сцены) для каждой модели узла
const PART_FIT = { engine: { size: 0.62, rot: [0, Math.PI / 2, 0] }, gearbox: { size: 0.8, rot: [0, 0, 0] }, alternator: { size: 0.17, rot: [0, 0, 0] }, coilover: { rot: [0, 0, 0] } };
// Модели узлов (~1,2 МБ) грузим после машины: она появляется сразу, сначала с узлами из простых тел.
// Новые узлы собираем в отдельной группе и готовим шейдеры заранее (compileAsync), потом подменяем —
// без паузы и без мигания. Не загрузилась какая-то модель — остаётся простой узел.
function loadParts() {
  Promise.all(Object.keys(PART_FIT).map((n) => loader.loadAsync(BASE + "parts/" + n + ".glb?v=3")
    .then((g) => [n, adoptPart(g.scene)], () => [n, null])))
    .then(Object.fromEntries)
    .then(async (real) => {
      if (!Object.values(real).some(Boolean)) return;
      const U = new THREE.Group(), parts = {}, mats = buildUnits(real, U, parts);
      U.rotation.y = -Math.PI / 2;
      try { if (renderer.compileAsync) await renderer.compileAsync(U, camera, scene); } catch (e) { /* соберётся при первом показе */ }
      const old = units, oldMats = new Set(unitMats);
      U.visible = old.visible;
      U.children.forEach((g) => (g.visible = !!UNIT_OF[zone.name]?.includes(g.userData.zone)));
      mats.forEach((m) => { m.opacity = anim.xray; m.emissiveIntensity = 0; });
      car.remove(old); car.add(U); units = U;
      for (const k in unitParts) delete unitParts[k];
      Object.assign(unitParts, parts);
      unitMats.length = 0; unitMats.push(...mats);
      old.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
      oldMats.forEach((m) => { if (!mats.includes(m)) m.dispose(); });
    })
    .catch((e) => console.warn(e));
}
loader.load(MODEL_URL, async (gltf) => {
  model = gltf.scene; car.add(model);
  model.traverse((o) => { if (o.name) N[o.name] = o; });
  await paintVariant(gltf, 2);
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true;
    dress(o.material);
    const m = o.material, n = m.name || "";
    if (/^Paint 1/.test(n)) paintMats.add(m);
    if (n === "Rim2") rimMats.add(m);
    if (n === "Rim1") rimAccentMats.add(m);
    if (n === "Brake") brakeMats.add(m);
    if (n === "Headlight") headMats.add(m);
    if (n === "Glass") o.castShadow = false;
  });
  model.traverse((o) => { if (/^License/i.test(o.name)) o.visible = false; });   // на номере знак Khronos — не показываем
  // тонировка: только задние стёкла (задние боковые и заднее). Лобовое и передние боковые по правилам не тонируют
  model.traverse((o) => {
    if (!o.isMesh || o.material?.name !== "Glass" || /Windshield|DoorLWindow|DoorRWindow/i.test(partName(o))) return;
    if (!o.material.userData.tint) { o.material = o.material.clone(); o.material.userData.tint = true; }
    tintMats.add(o.material);
  });
  makeDoors();
  car.rotation.y = Math.PI / 2; car.updateMatrixWorld(true);   // носом в +X
  const axleWorld = new THREE.Vector3(1, 0, 0).applyQuaternion(model.getWorldQuaternion(new THREE.Quaternion())).normalize();
  straightenFrontWheels(axleWorld);
  wheels = ["WheelFrontL", "WheelFrontR", "WheelRearL", "WheelRearR"].map((n) => N[n]).filter(Boolean)
    .map((g) => ({ g, axis: wheelAxis(g, axleWorld), spin: g.children.filter((c) => !/BrakePad/i.test(c.name)) }));
  const fw = wheels.slice(0, 2).map((w) => w.g.getWorldPosition(new THREE.Vector3())).sort((a, b) => a.z - b.z)[0];
  if (fw) VIEWS.wheel = { pos: [fw.x + 1.2, fw.y + 0.35, fw.z - 2.3], target: [fw.x, fw.y, fw.z] };
  buildBeams();
  carBox = new THREE.Box3().setFromObject(model);
  if (fw) frontWheel = fw.clone();
  if (HERO) {
    unitMats.push(...buildUnits()); units.rotation.y = -Math.PI / 2; car.add(units);   // в группе машины едут при въезде и качаются вместе с ней
    for (const el of root.querySelectorAll("[data-toggle]")) state[el.dataset.toggle] = el.getAttribute("aria-pressed") === "true";
  }
  // начальные значения — из отмеченных кнопок
  for (const el of root.querySelectorAll("[data-opt]:checked")) state[el.name.slice(2)] = el.value;
  paintMats.forEach((m) => m.color.set(state.color)); fade.to.set(state.color);
  applyFinish(); applyRims(); applyCalipers(); applyTint();
  if (HERO) collectShell();
  // все варианты шейдеров собираем сейчас, на экране загрузки: иначе первое нажатие — заметная пауза на телефоне
  // и прозрачный кузов с узлами тоже: первое нажатие на услугу без паузы
  beams.forEach((b) => (b.visible = true)); units.visible = true; applyXray(1);
  renderer.compile(scene, camera);
  beams.forEach((b) => (b.visible = false)); units.visible = false; applyXray(0);
  loading.remove();
  root.classList.add("g-ready");
  if (HERO) loadParts();
  if (!reduce) { intro.wait = true; car.position.x = -INTRO_DIST; camera.position.set(3.6, 1.0, -5.4); }
  else arrived = true;
  resize();
  goView(view, !reduce);
  if (zone.name) setZone(zone.name, false);
  if (visible) begin();
}, (p) => {
  const pct = Math.min(99, Math.round(p.loaded / Math.max(p.total || 0, MODEL_BYTES) * 100));
  const bar = loading.querySelector("i"), num = loading.querySelector("b");
  if (bar) bar.style.transform = `scaleX(${pct / 100})`;
  if (num) num.textContent = pct + "%";
}, (e) => fail(e));

// ---------- камера: облёт по дуге к выбранному виду
let camGoal = null, dragging = false, spinWheels = false, xrayShown = 0, arrivedAt = 0;
const sA = new THREE.Spherical(), sB = new THREE.Spherical(), tmpV = new THREE.Vector3();
function fit(v) {   // узкий кадр (телефон) — отъезжаем, чтобы машина целиком влезла по ширине
  const pos = new THREE.Vector3(...v.pos), target = new THREE.Vector3(...v.target);
  const a = camera.aspect || 1.6, k = a < 1.5 ? Math.pow(1.5 / a, 0.6) : 1;
  return { pos: pos.sub(target).multiplyScalar(k).add(target), target };
}
function goView(name, slow = false) {
  const v = VIEWS[name]; if (!v) return;
  view = name; spinWheels = name === "wheel" && !reduce;
  camGoal = { ...fit(v), slow };
  if (reduce) { camera.position.copy(camGoal.pos); controls.target.copy(camGoal.target); camGoal = null; }
  invalidate();
}

// колесо мыши листает страницу, пока по машине не кликнули; Ctrl + колесо приближает всегда
let engaged = false;
renderer.domElement.addEventListener("wheel", (e) => { if (engaged || e.ctrlKey || e.metaKey) { camGoal = null; return; } e.stopImmediatePropagation(); }, { capture: true });
renderer.domElement.addEventListener("pointerdown", () => { engaged = true; root.classList.add("g-touched"); });
renderer.domElement.addEventListener("pointerleave", () => { engaged = false; });
controls.addEventListener("start", () => { camGoal = null; dragging = true; });
controls.addEventListener("end", () => { dragging = false; });
// клик по двери — открыть или закрыть
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(); let down = null;
const want = (zs) => root.dispatchEvent(new CustomEvent("g:want", { detail: zs }));   // stage.js выберет первую услугу, у которой есть кнопка
renderer.domElement.addEventListener("pointerdown", (e) => { down = { x: e.clientX, y: e.clientY }; });
renderer.domElement.addEventListener("pointerup", (e) => {
  if (!down || !model || !arrived || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
  const r = renderer.domElement.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  // сначала узлы под прозрачным кузовом, потом сам кузов
  const hu = units.visible ? ray.intersectObject(units, true).find((x) => x.object.parent.visible) : null;
  if (hu) return want([hu.object.parent.userData.zone]);
  const h = ray.intersectObject(model, true).find((x) => x.object.visible);
  if (!h) return;
  const name = partName(h.object);
  if (/^BodyDoor/.test(name)) return root.dispatchEvent(new CustomEvent("g:toggle", { detail: "doors" }));
  if (!HERO || !carBox) return;
  // куда нажали на машине → какая услуга: колесо, капот и нос, днище и зад, стёкла, бока
  const s = carBox.getSize(new THREE.Vector3()), fxp = (h.point.x - car.position.x - carBox.min.x) / s.x, fyp = (h.point.y - carBox.min.y) / s.y;
  if (/^Wheel/.test(name) || wheels.some((w) => { let o = h.object; while (o) { if (o === w.g) return true; o = o.parent; } return false; })) return want(["susp", "tire", "gear"]);
  if (h.object.material?.name === "Glass") return want(["glass", "body"]);
  if (fxp > 0.68) return want(fyp > 0.32 ? ["engine", "diag", "oil", "ac", "elec"] : ["ac", "oil", "engine", "elec"]);
  if (fxp < 0.2) return want(["exhaust", "body"]);
  if (fyp < 0.3) return want(["gear", "exhaust", "susp", "oil"]);
  want(["body", "diag"]);
});

// связь с кнопками раздела (их ведёт boot.js)
root.addEventListener("g:set", (e) => set(e.detail.name, e.detail.value));
root.addEventListener("g:view", (e) => { root.classList.add("g-touched"); goView(e.detail); });
root.addEventListener("g:zone", (e) => setZone(e.detail.z, e.detail.user));
root.dispatchEvent(new CustomEvent("g:ready"));   // stage.js пришлёт выбранную зону ещё раз: первое событие было до загрузки этого файла

// ---------- кадр
const clock = new THREE.Clock(); let running = false, visible = false;
const ease = (cur, tgt, dt, k = 7) => cur + (tgt - cur) * (1 - Math.exp(-k * dt));
const qA = new THREE.Quaternion(), qB = new THREE.Quaternion();
function draw() {
  const dt = Math.min(clock.getDelta(), 0.05);
  let moving = false;
  for (const k in anim) { const p = anim[k]; anim[k] = ease(anim[k], goal[k], dt, k === "doors" ? 2.6 : 5); if (Math.abs(anim[k] - goal[k]) > 1e-3) moving = true; else anim[k] = goal[k]; if (p !== anim[k]) moving = true; }
  if (intro.on) {
    intro.t += dt; const p = Math.min(intro.t / intro.dur, 1), e = 1 - Math.pow(1 - p, 4);
    const x = -INTRO_DIST * (1 - e), dx = x - car.position.x; car.position.x = x; rollWheels(dx);
    const decel = p < 1 ? 4 * Math.pow(1 - p, 3) * INTRO_DIST / intro.dur / intro.dur : 0;
    intro.pitchV += (-intro.pitch * 60 - intro.pitchV * 9 + decel * 0.42) * dt; intro.pitch += intro.pitchV * dt;
    car.rotation.z = -intro.pitch;
    if (p >= 1 && Math.abs(intro.pitch) < 0.0004 && Math.abs(intro.pitchV) < 0.002) { intro.on = false; car.rotation.z = 0; arrived = true; }
    moving = true;
  }
  if (spinWheels && arrived) { rollWheels(dt * 0.9); moving = true; }
  if (fade.t < 1) {
    fade.t = Math.min(1, fade.t + dt / 0.45);
    const k = 1 - Math.pow(1 - fade.t, 3);
    paintMats.forEach((m) => m.color.copy(fade.from).lerp(fade.to, k)); moving = true;
  }
  if (camGoal) {
    const k = 1 - Math.exp(-(camGoal.slow ? 1.3 : 3.2) * dt);
    sA.setFromVector3(tmpV.subVectors(camera.position, controls.target));
    sB.setFromVector3(tmpV.subVectors(camGoal.pos, camGoal.target));
    let dTh = sB.theta - sA.theta; dTh = Math.atan2(Math.sin(dTh), Math.cos(dTh));
    sA.theta += dTh * k; sA.phi += (sB.phi - sA.phi) * k; sA.radius += (sB.radius - sA.radius) * k;
    controls.target.lerp(camGoal.target, k);
    camera.position.copy(controls.target).add(tmpV.setFromSpherical(sA));
    if (Math.abs(dTh) < 0.002 && Math.abs(sB.phi - sA.phi) < 0.002 && Math.abs(sB.radius - sA.radius) < 0.01 && controls.target.distanceTo(camGoal.target) < 0.01) camGoal = null;
  }
  for (const k of ["doorL", "doorR"]) {
    const d = pivots[k]; if (!d) continue; const u = d.userData, a = anim.doors;
    d.quaternion.copy(u.restQ).premultiply(qA.setFromAxisAngle(u.axisZ, -0.14 * u.side * Math.sin(a * Math.PI / 2))).premultiply(qB.setFromAxisAngle(u.axisX, 1.22 * a));
  }
  fx.position.x = car.position.x;
  // узлы показываем, когда машина встала: сначала посетитель видит её целиком, потом кузов «просвечивает»
  if (arrived && !arrivedAt) arrivedAt = performance.now();
  goal.xray = wantUnits(zone.name) && arrived && (performance.now() - arrivedAt > 1200 || root.classList.contains("g-touched")) ? 1 : 0;
  if (anim.xray > 0 || xrayShown > 0) {
    applyXray(anim.xray); xrayShown = anim.xray;
    units.visible = anim.xray > 0.01;
    const pulse = 0.05 + 0.05 * Math.sin(zone.t * 3);   // лёгкое дыхание подсветки: металл должен читаться как металл
    unitMats.forEach((m) => { m.opacity = anim.xray; m.emissiveIntensity = pulse * anim.xray; });
    if (anim.xray > 0 && anim.xray < 1) renderer.shadowMap.needsUpdate = true;
  }
  if (marker.visible) {
    zone.t += dt; const ph = (zone.t % 1.6) / 1.6;
    ring.scale.setScalar(0.14 + ph * 0.5); ring.material.opacity = 0.9 * (1 - ph);
    // когда узел виден сквозь кузов, метка не должна его засвечивать: остаётся тонкое кольцо
    const quiet = 1 - 0.85 * anim.xray;
    glow.material.opacity = (0.75 + 0.25 * Math.sin(zone.t * 4)) * quiet; core.material.opacity = quiet;
    ring.material.opacity *= 0.6 + 0.4 * quiet; moving = true;
  }
  if (zone.name === "susp" && arrived && !reduce) {   // подвеска: машину покачивает, как на стенде
    const k = zone.t % 2.4; car.rotation.x = 0.022 * Math.sin(k * 7) * Math.exp(-k * 1.6); moving = true;
  } else if (car.rotation.x) car.rotation.x = 0;
  const L = anim.lights;
  headMats.forEach((m) => { m.emissiveIntensity = 1.2 + 6 * L; });
  beams.forEach((b) => { b.visible = L > 0.02; if (b.material.uniforms) b.material.uniforms.uStrength.value = 0.3 * L; else b.material.opacity = L; });
  renderer.toneMappingExposure = THREE.MathUtils.lerp(EXPOSURE, 0.62, L);
  hemi.intensity = THREE.MathUtils.lerp(0.35, 0.12, L); key.intensity = THREE.MathUtils.lerp(1.6, 0.5, L);
  rim.intensity = THREE.MathUtils.lerp(1.1, 0.35, L); rim2.intensity = THREE.MathUtils.lerp(0.7, 0.2, L);
  controls.autoRotate = arrived && !reduce && !camGoal && !dragging && !root.classList.contains("g-touched");
  const camMoved = controls.update();
  if (intro.on || Math.abs(anim.doors - goal.doors) > 1e-3) renderer.shadowMap.needsUpdate = true;
  if (!(dirty > 0 || moving || camGoal || dragging || camMoved || controls.autoRotate)) return;
  if (dirty > 0) dirty--;
  renderer.render(scene, camera);
  placeTag();
  tune();
}
// подпись у метки: название услуги и цена, в HTML поверх 3D (текст ставит stage.js)
const tag = document.getElementById("svTag"), tagV = new THREE.Vector3();
let tagOn = false;
function placeTag() {
  if (!tag) return;
  const show = marker.visible && arrived && !!tag.textContent.trim();
  if (show) {
    marker.getWorldPosition(tagV).project(camera);
    const w = box.clientWidth, h = box.clientHeight, x = (tagV.x * 0.5 + 0.5) * w, y = (-tagV.y * 0.5 + 0.5) * h;
    const inside = tagV.z < 1 && x > 40 && x < w - 40 && y > 30 && y < h - 20;
    tag.style.transform = `translate3d(${Math.round(Math.min(Math.max(x, 90), w - 90))}px, ${Math.round(y)}px, 0)`;
    if (inside !== tagOn) { tagOn = inside; tag.classList.toggle("on", inside); }
  } else if (tagOn) { tagOn = false; tag.classList.remove("on"); }
}
// плавность важнее резкости: если кадры не успевают, снижаем разрешение картинки; запас есть — возвращаем
const PR_MAX = pixelRatio, perf = { last: 0, sum: 0, n: 0 };
function tune() {
  const now = performance.now(), d = now - perf.last; perf.last = now;
  if (d > 100 || document.hidden) return;   // после паузы в отрисовке интервал не показателен
  perf.sum += d; perf.n++;
  if (perf.n < 45) return;
  const avg = perf.sum / perf.n; perf.sum = perf.n = 0;
  const next = avg > 24 ? Math.max(1, pixelRatio - 0.25) : avg < 12 ? Math.min(PR_MAX, pixelRatio + 0.25) : pixelRatio;
  if (next !== pixelRatio) { pixelRatio = next; renderer.setPixelRatio(pixelRatio); resize(); }
}
function frame() { if (!running) return; requestAnimationFrame(frame); if (visible) draw(); }
function begin() {
  if (intro.wait) { intro.wait = false; intro.on = true; intro.t = 0; camGoal = { ...fit(VIEWS[view]), slow: true }; }
  if (!running) { running = true; clock.getDelta(); frame(); }
}
function resize() {
  const w = box.clientWidth, h = box.clientHeight; if (!w || !h) return;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w < 600 ? 33 : 30; camera.updateProjectionMatrix();
  if (mirror) { const pr = renderer.getPixelRatio(); mirror.getRenderTarget().setSize(Math.round(w * pr * 0.6), Math.round(h * pr * 0.6)); }
  if (!camGoal && !dragging && model && VIEWS[view] && !root.classList.contains("g-touched")) { const g = fit(VIEWS[view]); camera.position.copy(g.pos); controls.target.copy(g.target); }
  invalidate();
}
new ResizeObserver(resize).observe(box);
new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) { invalidate(); if (model) begin(); } }, { threshold: 0.15 }).observe(box);
// отладочный доступ — только на локальной машине разработчика, на сайте внутренности сцены не видны
if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) window.__garage = () => ({ units, unitParts, shellMats, pixelRatio, car, intro, zone, marker, fx, beams, anim, N, model, state, camera, controls, renderer, scene, paintMats, tintMats, VIEWS });
