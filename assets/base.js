/* ============================================================
   星河月面基地 · 3D 交互场景
   Three.js r162（本地 vendor）+ 全程序化建模，无外部模型 / 贴图
   · 默认第三人称方块宇航员，V 切换第一人称
   · WASD / 方向键移动，Shift 疾跑，空格跳跃，鼠标 / 触屏拖动环视
   · R 回到着陆区；触屏左下摇杆 + 右下跳跃 / 疾跑
   ============================================================ */

const $ = (sel, root) => (root || document).querySelector(sel);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash2(x, y) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vnoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy), c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
function fbm(x, y) {
  let s = 0, amp = 0.5, f = 1, norm = 0;
  for (let i = 0; i < 4; i++) { s += vnoise(x * f, y * f) * amp; norm += amp; amp *= 0.5; f *= 2.03; }
  return s / norm;
}
const fbmc = (x, y) => fbm(x, y) * 2 - 1;

/* ============================================================ 月面地形（纯函数，几何与行走共用） */
const TERRAIN_SIZE = 300;
const CRATERS = [
  { x: -39, z: -27, r: 12.5, d: 2.6 },
  { x: 37, z: 31, r: 9.5, d: 2.0 },
  { x: 43, z: -22, r: 8.0, d: 1.6 },
  { x: -36, z: 35, r: 9.0, d: 1.9 },
  { x: -4, z: -47, r: 11.0, d: 2.3 },
  { x: 18, z: 47, r: 7.0, d: 1.3 },
  { x: -52, z: 6, r: 7.5, d: 1.5 },
  { x: 54, z: 8, r: 6.5, d: 1.2 },
];
const WALK_RADIUS = 55;

function terrainHeight(x, z) {
  const r = Math.hypot(x, z - 1);
  let h = 0;
  // 基地外缘轻微起伏
  h += sstep(27, 42, r) * (vnoise(x * 0.09 + 11, z * 0.09 - 4) - 0.35) * 1.15;
  // 远处丘陵
  h += sstep(34, 70, r) * (0.5 + vnoise(x * 0.045 + 3, z * 0.045 + 8) * 2.5);
  // 更远的环形山脊剪影
  h += sstep(64, 140, r) * (2.0 + Math.abs(fbmc(x * 0.016 + 5, z * 0.016 + 2)) * 11.0);
  for (let i = 0; i < CRATERS.length; i++) {
    const c = CRATERS[i];
    const q = Math.hypot(x - c.x, z - c.z) / c.r;
    if (q < 1) {
      h += -c.d * (1 - q * q) * 0.92;
    } else if (q < 1.55) {
      h += c.d * 0.34 * Math.sin((q - 1) / 0.55 * Math.PI);
    }
  }
  return h;
}
function padLift(x, z) {
  const d = Math.hypot(x, z - 14);
  return 0.2 * (1 - sstep(6.2, 6.5, d));
}
function walkHeight(x, z) {
  return terrainHeight(x, z) + padLift(x, z);
}

/* 碰撞体（buildBase 会往里追加走廊 / 灯柱） */
const COLLIDERS = { circles: [], boxes: [] };
const TALL = [
  { x: 0, z: -2, r: 4.35, h: 8.2 },
  { x: -13, z: -5, r: 4.1, h: 4.9 },
  { box: [10.2, 17.9, -10.2, -5.8], h: 5.4 },
  { x: 17.5, z: 1.5, r: 2.7, h: 5.2 },
  { x: 9.5, z: -15.5, r: 1.6, h: 12.5 },
];
function blockedTall(x, z) {
  for (let i = 0; i < TALL.length; i++) {
    const c = TALL[i];
    if (c.box) {
      if (x > c.box[0] - 0.3 && x < c.box[1] + 0.3 && z > c.box[2] - 0.3 && z < c.box[3] + 0.3) return c.h;
    } else if (Math.hypot(x - c.x, z - c.z) < c.r + 0.3) return c.h;
  }
  return 0;
}

const LANDMARKS = [
  { no: '01', n: '主控舱', e: 'CORE HUB', p: [0, 9.1, -2], r: 18 },
  { no: '02', n: '生态穹顶', e: 'BIO DOME', p: [-13, 6.4, -5], r: 14 },
  { no: '03', n: '居住舱', e: 'HABITAT', p: [14, 7.2, -8], r: 15 },
  { no: '04', n: '太阳能阵列', e: 'SOLAR ARRAY', p: [-17, 5.0, 7.6], r: 15 },
  { no: '05', n: '通讯阵列', e: 'COMMS ARRAY', p: [9.5, 15.9, -15.5], r: 14 },
  { no: '06', n: '着陆区', e: 'LANDING ZONE', p: [0, 2.7, 14], r: 11 },
  { no: '07', n: '月球车', e: 'ROVER', p: [8, 3.2, 8.2], r: 8 },
];

const QUALITY = {
  high:   { label: '高', dpr: 2,   shadowSize: 2048, shadows: true,  particles: 240, terrainSeg: 200 },
  medium: { label: '中', dpr: 1.5, shadowSize: 1024, shadows: true,  particles: 140, terrainSeg: 160 },
  low:    { label: '低', dpr: 1,   shadowSize: 0,    shadows: false, particles: 70,  terrainSeg: 120 },
};

/* 极简 Toast（复制按钮等不依赖 3D 场景） */
let _toastTimer = 0;
function showToast(msg) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('is-show');
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => el.classList.remove('is-show'), 1800);
}

/* 复制功能 + 顶栏滚动状态（不依赖 3D，失败也能用） */
function bindChrome() {
  function fallbackCopy(text) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }
  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
    } catch (e) {}
    return fallbackCopy(text);
  }
  document.addEventListener('click', async (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('[data-copy]') : null;
    if (!btn) return;
    e.preventDefault();
    const val = btn.getAttribute('data-copy') || '';
    const ok = await copyText(val);
    if (ok) {
      btn.classList.add('is-done');
      const label = btn.querySelector('[data-copy-label]');
      if (label) label.textContent = '已复制';
      showToast('已复制：' + val);
      setTimeout(() => {
        btn.classList.remove('is-done');
        if (label) label.textContent = label.dataset.idle || '复制';
      }, 1600);
    } else {
      showToast('复制失败，请手动选择文本复制');
    }
  });
  // 记住原始按钮文字
  document.querySelectorAll('[data-copy] [data-copy-label]').forEach((el) => { el.dataset.idle = el.textContent; });

  const nav = $('#nav');
  const onScroll = () => {
    if (nav) nav.classList.toggle('is-solid', window.scrollY > 36);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
}

/* ============================================================ 3D 启动 */
async function start3D() {
  const stage = $('#stage');
  const canvas = $('#scene');
  if (!stage || !canvas) return;

  const loaderBar = $('#loader-bar');
  const loaderStep = $('#loader-step');
  const setStep = (pct, text) => {
    if (loaderBar) loaderBar.style.width = pct + '%';
    if (loaderStep) loaderStep.textContent = text;
  };
  const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));

  setStep(8, '正在唤醒渲染引擎…');

  let THREE;
  try {
    THREE = await import('../vendor/three.module.min.js');
  } catch (err) {
    throw new Error('Three.js 引擎加载失败：' + ((err && err.message) || err));
  }
  setStep(18, '引擎就绪 · 校准月面坐标');
  await nextFrame();

  const qp = new URLSearchParams(location.search);
  const STILL = qp.has('still');
  const coarse = window.matchMedia ? window.matchMedia('(pointer: coarse)').matches : false;

  /* ---------- 画质 ---------- */
  const forcedQ = qp.get('q');
  let quality = '';
  try { quality = localStorage.getItem('xh:base:q') || ''; } catch (e) {}
  if (forcedQ && QUALITY[forcedQ]) quality = forcedQ;
  if (!QUALITY[quality]) {
    quality = coarse ? 'medium' : 'high';
    if (navigator.deviceMemory && navigator.deviceMemory <= 2) quality = 'low';
  }
  let q = QUALITY[quality];

  /* ---------- 渲染器 ---------- */
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: quality !== 'low', alpha: false, powerPreference: 'high-performance', stencil: false });
  } catch (err) {
    throw new Error('当前环境无法创建 WebGL 上下文');
  }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = quality === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x0a1528, 0.0050);
  const camera = new THREE.PerspectiveCamera(52, 1, 0.12, 1800);

  setStep(26, '调配月面材质…');
  await nextFrame();

  /* ---------- 程序化贴图 ---------- */
  function canvasTex(w, h, draw, opts) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    draw(g, w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    if (opts && opts.repeat) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(opts.repeat[0], opts.repeat[1]);
    }
    try { t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); } catch (e) {}
    return t;
  }

  const detailTex = canvasTex(256, 256, (g, w, h) => {
    const rnd = mulberry32(99);
    const im = g.createImageData(w, h);
    for (let i = 0; i < im.data.length; i += 4) {
      const n = 200 + Math.floor(rnd() * 55);
      im.data[i] = n; im.data[i + 1] = n; im.data[i + 2] = Math.min(255, n + 4); im.data[i + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    for (let k = 0; k < 140; k++) {
      g.fillStyle = 'rgba(36,44,60,' + (0.1 + rnd() * 0.2).toFixed(2) + ')';
      g.beginPath();
      g.arc(rnd() * w, rnd() * h, 0.6 + rnd() * 2.4, 0, 6.283);
      g.fill();
    }
  }, { repeat: [56, 56] });

  const solarTex = canvasTex(256, 256, (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#0a1f4d'); bg.addColorStop(0.5, '#123a80'); bg.addColorStop(1, '#081737');
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    const cols = 6, rows = 4;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * w / cols + 3, y = r * h / rows + 3, cw = w / cols - 6, ch = h / rows - 6;
        const lg = g.createLinearGradient(x, y, x + cw, y + ch);
        lg.addColorStop(0, '#1c50ac'); lg.addColorStop(1, '#0b2a66');
        g.fillStyle = lg; g.fillRect(x, y, cw, ch);
        g.strokeStyle = 'rgba(160,210,255,.22)'; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, cw - 1, ch - 1);
      }
    }
    g.strokeStyle = 'rgba(170,215,255,.35)'; g.lineWidth = 2;
    for (let c = 1; c < cols; c++) { g.beginPath(); g.moveTo(c * w / cols, 0); g.lineTo(c * w / cols, h); g.stroke(); }
    for (let r = 1; r < rows; r++) { g.beginPath(); g.moveTo(0, r * h / rows); g.lineTo(w, r * h / rows); g.stroke(); }
    g.strokeStyle = 'rgba(200,235,255,.5)'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6);
  });

  const planetTex = canvasTex(1024, 512, (g, w, h) => {
    const rnd = mulberry32(777);
    const base = g.createLinearGradient(0, 0, 0, h);
    base.addColorStop(0, '#183a8c'); base.addColorStop(0.28, '#2a62cc'); base.addColorStop(0.52, '#3a86e8'); base.addColorStop(0.74, '#2350b0'); base.addColorStop(1, '#102a6c');
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 46; i++) {
      const y = rnd() * h, bx = rnd() * w, bw = 90 + rnd() * 260, bh = 4 + rnd() * 18;
      g.save();
      g.globalAlpha = 0.05 + rnd() * 0.16;
      g.fillStyle = rnd() > 0.45 ? '#bfe6ff' : '#0a1f55';
      for (const ox of [0, w, -w]) { g.beginPath(); g.ellipse(bx + ox, y, bw, bh, 0, 0, 6.283); g.fill(); }
      g.restore();
    }
    for (let i = 0; i < 80; i++) {
      const x = rnd() * w, y = h * (0.12 + rnd() * 0.76), rw = 18 + rnd() * 80, rh = 3 + rnd() * 10;
      g.save();
      g.globalAlpha = 0.08 + rnd() * 0.22;
      g.fillStyle = '#eaf6ff';
      g.beginPath(); g.ellipse(x, y, rw, rh, (rnd() - 0.5) * 0.24, 0, 6.283); g.fill();
      g.restore();
    }
    const p1 = g.createLinearGradient(0, 0, 0, h * 0.12);
    p1.addColorStop(0, 'rgba(214,240,255,.42)'); p1.addColorStop(1, 'rgba(214,240,255,0)');
    g.fillStyle = p1; g.fillRect(0, 0, w, h * 0.12);
    const p2 = g.createLinearGradient(0, h * 0.88, 0, h);
    p2.addColorStop(0, 'rgba(214,240,255,0)'); p2.addColorStop(1, 'rgba(214,240,255,.36)');
    g.fillStyle = p2; g.fillRect(0, h * 0.88, w, h * 0.12);
    const sh = g.createRadialGradient(w * 0.36, h * 0.42, 40, w * 0.5, h * 0.5, w * 0.62);
    sh.addColorStop(0, 'rgba(255,255,255,.14)'); sh.addColorStop(0.45, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(2,6,20,.62)');
    g.fillStyle = sh; g.fillRect(0, 0, w, h);
  });
  planetTex.wrapS = THREE.RepeatWrapping;

  const ringTex = canvasTex(512, 512, (g, w, h) => {
    const rnd = mulberry32(4242);
    const cx = 256, cy = 256, inner = 162, outer = 252;
    g.clearRect(0, 0, w, h);
    for (let r = inner; r < outer; r += 1) {
      const t = (r - inner) / (outer - inner);
      const edge = Math.sin(Math.min(1, t * 4) * Math.PI / 2) * Math.sin(Math.min(1, (1 - t) * 3.2) * Math.PI / 2);
      if (rnd() < 0.16) continue;
      const a = (0.1 + rnd() * 0.3) * edge;
      const col = rnd() < 0.6 ? [185, 215, 255] : [255, 226, 190];
      g.strokeStyle = 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',' + a.toFixed(3) + ')';
      g.lineWidth = 1 + rnd() * 2;
      g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
    }
  });

  const flagTex = canvasTex(512, 320, (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#0a1d3a'); bg.addColorStop(1, '#061125');
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.lineCap = 'round';
    g.strokeStyle = '#39b9ee'; g.lineWidth = 46;
    g.beginPath(); g.moveTo(74, 62); g.lineTo(210, 190); g.stroke();
    g.beginPath(); g.moveTo(210, 62); g.lineTo(74, 190); g.stroke();
    g.strokeStyle = '#a8ecff'; g.lineWidth = 11;
    g.beginPath(); g.moveTo(74, 62); g.lineTo(210, 190); g.stroke();
    g.beginPath(); g.moveTo(210, 62); g.lineTo(74, 190); g.stroke();
    g.fillStyle = '#f2f8ff'; g.textBaseline = 'middle';
    g.font = '700 72px "Microsoft YaHei","PingFang SC",sans-serif';
    g.fillText('星河', 250, 124);
    g.fillStyle = '#7fd6ff'; g.font = '600 30px "Segoe UI",Arial,sans-serif';
    g.fillText('NEWWORK', 252, 196);
    g.fillStyle = 'rgba(150,205,255,.7)'; g.font = '500 20px monospace';
    g.fillText('LUNAR BASE · S-07', 38, 274);
    g.strokeStyle = 'rgba(120,195,255,.45)'; g.lineWidth = 6; g.strokeRect(8, 8, w - 16, h - 16);
  });

  const glowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.16, 'rgba(255,255,255,.72)');
    grd.addColorStop(0.42, 'rgba(255,255,255,.22)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();

  /* ---------- 灯光 ---------- */
  const hemi = new THREE.HemisphereLight(0x88aaff, 0x1b2237, 0.85);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xdde8ff, 2.7);
  sun.position.set(-38, 46, 30);
  sun.target.position.set(0, 0, -1);
  sun.castShadow = q.shadows;
  sun.shadow.mapSize.set(q.shadowSize || 1024, q.shadowSize || 1024);
  sun.shadow.camera.near = 4;
  sun.shadow.camera.far = 150;
  sun.shadow.camera.left = -46;
  sun.shadow.camera.right = 46;
  sun.shadow.camera.top = 46;
  sun.shadow.camera.bottom = -46;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.05;
  scene.add(sun, sun.target);

  const padLight = new THREE.PointLight(0x66d5ff, 26, 22, 2);
  padLight.position.set(0, 2.6, 14);
  scene.add(padLight);
  const hubLight = new THREE.PointLight(0xffc98a, 20, 18, 2);
  hubLight.position.set(0, 3.0, 3.6);
  scene.add(hubLight);
  const bioLight = new THREE.PointLight(0x7dffb2, 24, 16, 2);
  bioLight.position.set(-13, 3.2, -5);
  scene.add(bioLight);

  const starMats = [];

  /* ---------- 地形 ---------- */
  setStep(36, '铺设月面地形…');
  await nextFrame();

  function buildTerrain() {
    const seg = q.terrainSeg;
    const geo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const posA = geo.attributes.position;
    const colors = new Float32Array(posA.count * 3);
    const cA = new THREE.Color(0x9ba2b4);
    const cB = new THREE.Color(0xbfc6d6);
    const cDark = new THREE.Color(0x5b6276);
    const cRim = new THREE.Color(0xcdd4e2);
    const col = new THREE.Color();
    for (let i = 0; i < posA.count; i++) {
      const x = posA.getX(i), z = posA.getZ(i);
      const y = terrainHeight(x, z);
      posA.setY(i, y);
      const n1 = fbm(x * 0.07 + 11, z * 0.07 - 4);
      const n2 = fbm(x * 0.31 + 3, z * 0.31 + 7);
      col.copy(cA).lerp(cB, clamp(n1 * 0.8 + n2 * 0.3, 0, 1));
      if (y < -0.25) col.lerp(cDark, clamp((-y - 0.25) / 2.4, 0, 1) * 0.78);
      if (y > 0.9) col.lerp(cRim, clamp((y - 0.9) / 2.6, 0, 1) * 0.4);
      colors[i * 3] = col.r; colors[i * 3 + 1] = col.g; colors[i * 3 + 2] = col.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: detailTex, roughness: 0.96, metalness: 0.0 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    scene.add(mesh);
  }
  buildTerrain();

  /* ---------- 天空 / 星空 / 行星 ---------- */
  function buildSky() {
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      uniforms: {
        uTop: { value: new THREE.Color(0x02040c) },
        uMid: { value: new THREE.Color(0x071226) },
        uHorizon: { value: new THREE.Color(0x16305e) },
        uGlow: { value: new THREE.Color(0x2a5fa8) },
      },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'varying vec3 vDir;',
        'uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uHorizon; uniform vec3 uGlow;',
        'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
        'float noise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);',
        '  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }',
        'void main(){',
        '  vec3 d = normalize(vDir);',
        '  float h = d.y;',
        '  vec3 col = mix(uHorizon, uMid, smoothstep(-0.02, 0.30, h));',
        '  col = mix(col, uTop, smoothstep(0.20, 0.78, h));',
        '  vec2 uv = vec2(atan(d.z, d.x) * 2.2, d.y * 3.0);',
        '  float n = noise(uv * 1.7) * 0.6 + noise(uv * 4.3 + 3.7) * 0.4;',
        '  float band = exp(-pow((d.y * 0.82 + d.x * 0.55) * 2.3, 2.0));',
        '  col += vec3(0.09, 0.14, 0.30) * band * (0.35 + 0.65 * n);',
        '  float side = smoothstep(-0.4, 0.2, dot(normalize(vec3(d.x, 0.0, d.z)), normalize(vec3(-0.35, 0.0, -1.0))));',
        '  float hz = exp(-abs(h) * 9.0);',
        '  col += uGlow * hz * 0.32 * (0.35 + 0.65 * side);',
        '  gl_FragColor = vec4(col, 1.0);',
        '  #include <tonemapping_fragment>',
        '  #include <colorspace_fragment>',
        '}',
      ].join('\n'),
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(860, 32, 18), skyMat);
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    scene.add(sky);

    function starMaterial() {
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uTime: { value: 0 }, uPR: { value: 1 } },
        vertexShader: [
          'attribute vec3 aColor; attribute float aSize; attribute float aPhase;',
          'uniform float uTime; uniform float uPR;',
          'varying vec3 vCol; varying float vTw;',
          'void main(){',
          '  vCol = aColor;',
          '  vTw = 0.78 + 0.22 * sin(uTime * 1.3 + aPhase);',
          '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
          '  gl_PointSize = aSize * uPR;',
          '  gl_Position = projectionMatrix * mv;',
          '}',
        ].join('\n'),
        fragmentShader: [
          'varying vec3 vCol; varying float vTw;',
          'void main(){',
          '  vec2 uv = gl_PointCoord - 0.5;',
          '  float d = length(uv);',
          '  float a = smoothstep(0.5, 0.06, d);',
          '  gl_FragColor = vec4(vCol * vTw, a);',
          '  #include <colorspace_fragment>',
          '}',
        ].join('\n'),
      });
      starMats.push(mat);
      return mat;
    }

    function makeStars(N, fill, mat) {
      const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), size = new Float32Array(N), phase = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        const o = fill(i);
        pos[i * 3] = o.x; pos[i * 3 + 1] = o.y; pos[i * 3 + 2] = o.z;
        col[i * 3] = o.r; col[i * 3 + 1] = o.g; col[i * 3 + 2] = o.b;
        size[i] = o.size; phase[i] = o.phase;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
      geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
      geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
      const pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;
      scene.add(pts);
      return pts;
    }

    // 主星野
    const rnd1 = mulberry32(1337);
    makeStars(3000, () => {
      const u = rnd1() * 2 - 1, th = rnd1() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      const y = u < -0.1 ? -0.1 - (-u - 0.1) * 0.5 : u;
      const R = 620 + rnd1() * 70;
      const t = rnd1();
      let r = 1, g = 1, b = 1;
      if (t < 0.6) { r = 1; g = 1; b = 1; }
      else if (t < 0.8) { r = 0.72; g = 0.84; b = 1; }
      else if (t < 0.93) { r = 1; g = 0.9; b = 0.76; }
      else { r = 0.78; g = 0.78; b = 1; }
      const br = 0.42 + rnd1() * 0.58;
      return {
        x: s * Math.cos(th) * R, y: y * R + 40, z: s * Math.sin(th) * R,
        r: r * br, g: g * br, b: b * br,
        size: rnd1() < 0.06 ? 2.4 + rnd1() * 2.4 : 0.9 + rnd1() * 1.6,
        phase: rnd1() * 6.283,
      };
    }, starMaterial());

    // 银河带
    const rnd2 = mulberry32(2026);
    const nrm = new THREE.Vector3(0.42, 0.72, 0.55).normalize();
    const uA = new THREE.Vector3().crossVectors(nrm, new THREE.Vector3(0, 1, 0)).normalize();
    const vA = new THREE.Vector3().crossVectors(nrm, uA).normalize();
    makeStars(1900, () => {
      const a = rnd2() * Math.PI * 2;
      const g = (rnd2() + rnd2() + rnd2() - 1.5) * 0.17;
      const v = uA.clone().multiplyScalar(Math.cos(a)).addScaledVector(vA, Math.sin(a)).addScaledVector(nrm, g).normalize();
      const R = 640 + rnd2() * 60;
      const br = 0.18 + rnd2() * 0.34;
      return {
        x: v.x * R, y: v.y * R + 40, z: v.z * R,
        r: 0.66 * br + 0.1, g: 0.76 * br + 0.08, b: 1.0 * br + 0.06,
        size: 0.8 + rnd2() * 1.3,
        phase: rnd2() * 6.283,
      };
    }, starMaterial());

    // 行星 + 环
    const planetGroup = new THREE.Group();
    planetGroup.position.set(96, 66, -236);
    planetGroup.scale.setScalar(0.82);
    planetGroup.rotation.set(0.12, 0, -0.30);
    scene.add(planetGroup);

    const halo = addGlow(planetGroup, 0, 0, 0, 0x4f8cff, 190, 0.32);
    halo.material.depthTest = true;
    halo.renderOrder = -3;

    const planetMat = new THREE.MeshBasicMaterial({ map: planetTex, fog: false, toneMapped: false });
    const planetMesh = new THREE.Mesh(new THREE.SphereGeometry(36, 48, 32), planetMat);
    planetMesh.rotation.z = 0.42;
    planetMesh.renderOrder = -2;
    planetGroup.add(planetMesh);

    const ringMat = new THREE.MeshBasicMaterial({ map: ringTex, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, fog: false, toneMapped: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(36 * 2.15 * 162 / 252, 36 * 2.15, 128, 1), ringMat);
    ring.rotation.x = Math.PI / 2 - 0.34;
    ring.renderOrder = -1;
    planetGroup.add(ring);

    // 一颗小卫星
    const moonMesh = new THREE.Mesh(new THREE.SphereGeometry(5.2, 20, 14), new THREE.MeshBasicMaterial({ color: 0x9fb2cc, fog: false, toneMapped: false }));
    moonMesh.position.set(-44, 18, -6);
    planetGroup.add(moonMesh);
  }

  const addGlow = (parent, x, y, z, color, size, opacity) => {
    const mat = new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity: opacity == null ? 0.6 : opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
    const sp = new THREE.Sprite(mat);
    sp.position.set(x, y, z);
    sp.scale.set(size, size, 1);
    parent.add(sp);
    return sp;
  };

  setStep(48, '搭建星河前哨站…');
  await nextFrame();

  /* ---------- 基地建筑 ---------- */
  const anim = { beacons: [], spinners: [], flag: null };

  function buildBase() {
    const root = new THREE.Group();
    scene.add(root);

    const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
    const Y_AXIS = new THREE.Vector3(0, 1, 0);

    function addBox(parent, w, h, d, mat, x, y, z, o) {
      o = o || {};
      const mesh = new THREE.Mesh(UNIT_BOX, mat);
      mesh.scale.set(w, h, d);
      mesh.position.set(x, y, z);
      if (o.rx) mesh.rotation.x = o.rx;
      if (o.ry) mesh.rotation.y = o.ry;
      if (o.rz) mesh.rotation.z = o.rz;
      mesh.castShadow = o.cast !== false;
      mesh.receiveShadow = o.receive !== false;
      parent.add(mesh);
      return mesh;
    }
    function addCyl(parent, rt, rb, h, seg, mat, x, y, z, o) {
      o = o || {};
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 16, 1, !!o.open), mat);
      mesh.position.set(x, y, z);
      if (o.rx) mesh.rotation.x = o.rx;
      if (o.ry) mesh.rotation.y = o.ry;
      if (o.rz) mesh.rotation.z = o.rz;
      mesh.castShadow = o.cast !== false;
      mesh.receiveShadow = o.receive !== false;
      parent.add(mesh);
      return mesh;
    }
    function addSphere(parent, r, mat, x, y, z, o) {
      o = o || {};
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, o.ws || 14, o.hs || 10, 0, Math.PI * 2, 0, o.theta || Math.PI), mat);
      mesh.position.set(x, y, z);
      mesh.castShadow = o.cast !== false;
      mesh.receiveShadow = false;
      parent.add(mesh);
      return mesh;
    }
    function addIco(parent, r, mat, x, y, z, detail) {
      const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(r, detail == null ? 1 : detail), mat);
      mesh.position.set(x, y, z);
      mesh.rotation.set(x * 0.7 + 0.3, y * 1.3 + 0.2, z * 0.5);
      mesh.scale.y = 0.92;
      mesh.castShadow = true;
      parent.add(mesh);
      return mesh;
    }
    function addBeam(parent, ax, ay, az, bx, by, bz, r, mat, o) {
      o = o || {};
      const a = new THREE.Vector3(ax, ay, az), b = new THREE.Vector3(bx, by, bz);
      const dir = b.clone().sub(a);
      const len = dir.length();
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, o.seg || 6), mat);
      mesh.position.copy(a).addScaledVector(dir, 0.5);
      mesh.quaternion.setFromUnitVectors(Y_AXIS, dir.normalize());
      mesh.castShadow = o.cast !== false;
      mesh.receiveShadow = o.receive !== false;
      parent.add(mesh);
      return mesh;
    }

    // 材质
    const hull = new THREE.MeshStandardMaterial({ color: 0xdfe5f0, roughness: 0.48, metalness: 0.22 });
    const hull2 = new THREE.MeshStandardMaterial({ color: 0xb8c3d6, roughness: 0.55, metalness: 0.28 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x252d3f, roughness: 0.58, metalness: 0.42 });
    const darker = new THREE.MeshStandardMaterial({ color: 0x151b29, roughness: 0.7, metalness: 0.35 });
    const orange = new THREE.MeshStandardMaterial({ color: 0xff9a3c, roughness: 0.5, metalness: 0.12, emissive: 0x4a2200, emissiveIntensity: 0.3 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xcc9a3d, roughness: 0.34, metalness: 0.78, emissive: 0x36260a, emissiveIntensity: 0.3, flatShading: true });
    const leafA = new THREE.MeshStandardMaterial({ color: 0x33c273, roughness: 0.7, emissive: 0x0f6a3a, emissiveIntensity: 0.55, flatShading: true });
    const leafB = new THREE.MeshStandardMaterial({ color: 0x6be08e, roughness: 0.65, emissive: 0x167a45, emissiveIntensity: 0.5, flatShading: true });
    const leafC = new THREE.MeshStandardMaterial({ color: 0x1f9f62, roughness: 0.75, emissive: 0x0a4a2a, emissiveIntensity: 0.5, flatShading: true });
    const soil = new THREE.MeshStandardMaterial({ color: 0x2c332c, roughness: 0.95 });
    const trunk = new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.9 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x8fe6e0, roughness: 0.08, metalness: 0.0, transparent: true, opacity: 0.2, emissive: 0x1c8f86, emissiveIntensity: 0.55, depthWrite: false, side: THREE.DoubleSide });
    const glassDark = new THREE.MeshStandardMaterial({ color: 0x081220, roughness: 0.15, metalness: 0.6, emissive: 0x1c4a9a, emissiveIntensity: 0.5 });
    const wheelM = new THREE.MeshStandardMaterial({ color: 0x171c26, roughness: 0.9, metalness: 0.1 });
    const dishMat = new THREE.MeshStandardMaterial({ color: 0xe3e9f3, roughness: 0.5, metalness: 0.25, side: THREE.DoubleSide });
    const solarMat = new THREE.MeshStandardMaterial({ map: solarTex, roughness: 0.3, metalness: 0.55, emissive: 0x0c2c6a, emissiveIntensity: 0.55, emissiveMap: solarTex });

    const glowCyan = new THREE.MeshBasicMaterial({ color: 0x8fe8ff, toneMapped: false });
    const glowCyanDim = new THREE.MeshBasicMaterial({ color: 0x2a9ad6, toneMapped: false });
    const glowWarm = new THREE.MeshBasicMaterial({ color: 0xffd49a, toneMapped: false });
    const glowRedMat = new THREE.MeshBasicMaterial({ color: 0xff5a48, toneMapped: false });
    const glowGreen = new THREE.MeshBasicMaterial({ color: 0xa8ffd0, toneMapped: false });
    const glowPink = new THREE.MeshBasicMaterial({ color: 0xffc2f4, toneMapped: false });
    const markMat = new THREE.MeshBasicMaterial({ color: 0xb9cfe8, toneMapped: false });

    function addBeacon(parent, x, y, z, color, size, speed, baseOp) {
      const sp = addGlow(parent, x, y, z, color, size, baseOp == null ? 0.75 : baseOp);
      anim.beacons.push({ sp, base: baseOp == null ? 0.75 : baseOp, speed: speed || 3.0, phase: anim.beacons.length * 1.7 });
      addSphere(parent, 0.11, new THREE.MeshBasicMaterial({ color, toneMapped: false }), x, y, z, { cast: false, ws: 10, hs: 8 });
      return sp;
    }

    /* ==================== 着陆区 ==================== */
    addCyl(root, 6.55, 6.72, 0.2, 64, dark, 0, 0.1, 14, { cast: false });
    addCyl(root, 5.98, 6.08, 0.06, 64, darker, 0, 0.215, 14, { cast: false });
    for (const [r, tube, mat, y] of [[5.3, 0.055, glowCyan, 0.245], [6.32, 0.04, glowCyanDim, 0.2]]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 8, 72), mat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0, y, 14);
      ring.castShadow = false;
      root.add(ring);
    }
    addBox(root, 0.34, 0.02, 2.4, markMat, -0.95, 0.23, 14, { cast: false, receive: false });
    addBox(root, 0.34, 0.02, 2.4, markMat, 0.95, 0.23, 14, { cast: false, receive: false });
    addBox(root, 2.24, 0.02, 0.34, markMat, 0, 0.23, 14, { cast: false, receive: false });
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4 + Math.PI / 8;
      const px = Math.sin(a) * 6.12, pz = 14 + Math.cos(a) * 6.12;
      addBox(root, 0.26, 0.07, 0.26, glowCyan, px, 0.225, pz, { cast: false, receive: false, ry: a });
      addGlow(root, px, 0.3, pz, 0x6fe3ff, 1.3, 0.42);
    }

    /* ==================== 主控舱 ==================== */
    const hubX = 0, hubZ = -2;
    addCyl(root, 5.0, 5.15, 0.5, 20, dark, hubX, 0.25, hubZ);
    addCyl(root, 4.55, 4.66, 0.3, 20, hull2, hubX, 0.63, hubZ);
    addCyl(root, 4.05, 4.22, 2.65, 12, hull, hubX, 2.105, hubZ);
    // 窗带
    const band = new THREE.Mesh(new THREE.CylinderGeometry(4.14, 4.14, 0.56, 48, 1, true), new THREE.MeshBasicMaterial({ color: 0xf2c286, toneMapped: false }));
    band.position.set(hubX, 2.28, hubZ);
    root.add(band);
    for (let k = 1; k < 12; k++) {
      const a = k * Math.PI / 6;
      addBox(root, 0.16, 2.68, 0.15, dark, hubX + Math.sin(a) * 4.17, 2.105, hubZ + Math.cos(a) * 4.17, { ry: a });
    }
    // 顶部平台 + 穹顶
    addCyl(root, 4.36, 4.36, 0.22, 12, hull2, hubX, 3.5, hubZ);
    const dome = addSphere(root, 3.85, hull, hubX, 3.56, hubZ, { theta: Math.PI / 2, ws: 36, hs: 18 });
    dome.receiveShadow = true;
    const domeRing = new THREE.Mesh(new THREE.TorusGeometry(3.88, 0.055, 8, 56), glowCyan);
    domeRing.rotation.x = Math.PI / 2;
    domeRing.position.set(hubX, 3.63, hubZ);
    domeRing.castShadow = false;
    root.add(domeRing);
    const domeRing2 = new THREE.Mesh(new THREE.TorusGeometry(2.62, 0.045, 8, 44), glowCyanDim);
    domeRing2.rotation.x = Math.PI / 2;
    domeRing2.position.set(hubX, 6.42, hubZ);
    domeRing2.castShadow = false;
    root.add(domeRing2);
    // 顶部桅杆
    addCyl(root, 0.44, 0.5, 0.22, 12, dark, hubX, 7.5, hubZ);
    addCyl(root, 0.07, 0.09, 4.0, 8, dark, hubX, 9.55, hubZ);
    addBox(root, 1.3, 0.07, 0.07, dark, hubX, 10.3, hubZ);
    addBox(root, 0.07, 0.07, 1.0, dark, hubX, 9.5, hubZ);
    const miniDish = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.05, 6, 20), hull2);
    miniDish.position.set(hubX + 0.4, 9.9, hubZ + 0.22);
    miniDish.rotation.set(1.1, 0.4, 0);
    miniDish.castShadow = true;
    root.add(miniDish);
    addBeacon(root, hubX, 11.66, hubZ, 0xff5a48, 3.4, 3.3, 0.9);
    // 旋转扫描臂
    const radar = new THREE.Group();
    radar.position.set(hubX, 3.88, hubZ);
    root.add(radar);
    addBox(radar, 1.7, 0.08, 0.13, hull2, 3.85, 0, 0, { cast: false });
    addBox(radar, 1.7, 0.08, 0.13, hull2, -3.85, 0, 0, { cast: false });
    addBox(radar, 0.22, 0.13, 0.36, glowCyan, 4.72, 0, 0, { cast: false });
    addBox(radar, 0.22, 0.13, 0.36, dark, -4.72, 0, 0, { cast: false });
    anim.spinners.push({ obj: radar, speed: 0.5 });
    // 门廊（+Z）
    addBox(root, 2.3, 2.3, 1.3, hull2, 0, 1.35, 2.55);
    addBox(root, 1.15, 1.85, 0.08, darker, 0, 1.2, 3.2);
    addBox(root, 0.05, 1.94, 0.05, glowCyan, -0.62, 1.2, 3.23, { cast: false });
    addBox(root, 0.05, 1.94, 0.05, glowCyan, 0.62, 1.2, 3.23, { cast: false });
    addBox(root, 1.29, 0.05, 0.05, glowCyan, 0, 2.19, 3.23, { cast: false });
    addBox(root, 2.85, 0.16, 1.5, hull, 0, 2.74, 2.62);
    addBox(root, 1.9, 0.06, 0.14, glowWarm, 0, 2.64, 3.36, { cast: false });
    addGlow(root, 0, 2.62, 3.5, 0xffc27a, 2.4, 0.45);
    addBox(root, 0.2, 0.24, 0.12, glowCyan, -1.04, 2.2, 3.22, { cast: false });
    addBox(root, 0.2, 0.24, 0.12, glowCyan, 1.04, 2.2, 3.22, { cast: false });

    /* ==================== 走廊 ==================== */
    function corridor(x1, z1, x2, z2) {
      const dx = x2 - x1, dz = z2 - z1, len = Math.hypot(dx, dz) + 0.6;
      const g = new THREE.Group();
      g.position.set((x1 + x2) / 2, 0, (z1 + z2) / 2);
      g.rotation.y = -Math.atan2(dz, dx);
      root.add(g);
      addBox(g, len, 0.5, 1.15, dark, 0, 0.25, 0);
      addBox(g, len, 1.0, 1.6, hull2, 0, 1.0, 0);
      addBox(g, len - 0.3, 0.06, 0.36, dark, 0, 1.53, 0);
      addBox(g, len - 0.5, 0.045, 0.16, glowCyan, 0, 1.575, 0, { cast: false, receive: false });
      const n = Math.max(2, Math.round(len / 1.15));
      for (let i = 0; i <= n; i++) {
        const x = -len / 2 + 0.3 + (len - 0.6) * i / n;
        addBox(g, 0.1, 1.02, 1.68, dark, x, 1.02, 0);
      }
      const steps = Math.ceil(len / 0.9);
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        COLLIDERS.circles.push({ x: lerp(x1, x2, t), z: lerp(z1, z2, t), r: 0.92 });
      }
    }
    corridor(-4.1, -2.4, -9.6, -4.9);
    corridor(4.1, -2.5, 10.6, -6.0);

    /* ==================== 生态穹顶 (-13, -5) ==================== */
    const bio = new THREE.Group();
    bio.position.set(-13, 0, -5);
    root.add(bio);
    addCyl(bio, 4.3, 4.42, 0.45, 40, dark, 0, 0.225, 0);
    addCyl(bio, 3.98, 4.05, 0.3, 40, hull2, 0, 0.58, 0);
    addCyl(bio, 3.64, 3.7, 0.2, 36, soil, 0, 0.8, 0, { cast: false });
    const glassDome = new THREE.Mesh(new THREE.SphereGeometry(3.8, 36, 20, 0, Math.PI * 2, 0, Math.PI / 2), glass);
    glassDome.position.y = 0.8;
    glassDome.castShadow = false;
    glassDome.receiveShadow = false;
    glassDome.renderOrder = 3;
    bio.add(glassDome);
    for (let k = 0; k < 8; k++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(3.82, 0.05, 6, 28, Math.PI), hull2);
      rib.position.y = 0.8;
      rib.rotation.y = k * Math.PI / 4;
      rib.castShadow = true;
      bio.add(rib);
    }
    for (const th of [0.62, 1.08]) {
      const rr = 3.82 * Math.cos(th), yy = 0.8 + 3.82 * Math.sin(th);
      const hr = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.045, 6, 40), hull2);
      hr.rotation.x = Math.PI / 2;
      hr.position.y = yy;
      hr.castShadow = false;
      bio.add(hr);
    }
    addCyl(bio, 0.28, 0.34, 0.24, 12, hull2, 0, 4.6, 0);
    // 植物
    addCyl(bio, 0.1, 0.15, 1.7, 8, trunk, -0.8, 1.75, -0.4);
    addIco(bio, 1.05, leafA, -0.8, 2.95, -0.4);
    addIco(bio, 0.68, leafB, -0.2, 2.5, 0.1);
    addCyl(bio, 0.09, 0.13, 1.4, 8, trunk, 1.0, 1.6, -0.6);
    addIco(bio, 0.9, leafB, 1.0, 2.65, -0.6);
    addIco(bio, 0.55, leafC, 1.5, 2.15, -0.1);
    for (const [x, z, r, mat] of [[-1.7, 1.2, 0.55, leafB], [-0.6, 1.5, 0.42, leafC], [0.4, 1.5, 0.5, leafA], [1.5, 1.1, 0.45, leafB], [-2.2, 0.2, 0.4, leafC], [2.1, 0.1, 0.38, leafC]]) {
      addIco(bio, r, mat, x, 0.92 + r * 0.7, z, 0);
    }
    // 培养槽
    for (const [x, z] of [[-2.1, -1.5], [2.1, -1.5]]) {
      addBox(bio, 0.9, 0.5, 0.9, hull2, x, 1.15, z);
      addBox(bio, 0.72, 0.08, 0.72, glowGreen, x, 1.44, z, { cast: false, receive: false });
      addIco(bio, 0.42, leafB, x, 1.72, z, 0);
    }
    // 补光灯环
    const growRing = new THREE.Mesh(new THREE.TorusGeometry(2.45, 0.035, 6, 40), glowPink);
    growRing.rotation.x = Math.PI / 2;
    growRing.position.y = 3.35;
    growRing.castShadow = false;
    bio.add(growRing);
    for (let k = 0; k < 3; k++) {
      const a = k * Math.PI * 2 / 3 + 0.4;
      addBeam(bio, Math.cos(a) * 2.45, 3.35, Math.sin(a) * 2.45, 0, 4.55, 0, 0.012, dark, { cast: false });
    }

    /* ==================== 居住舱 (14, -8) ==================== */
    const pod = new THREE.Group();
    pod.position.set(14, 0, -8);
    root.add(pod);
    for (const x of [-2.4, 2.4]) {
      addBox(pod, 1.7, 1.1, 4.0, dark, x, 0.55, 0);
      addBox(pod, 2.15, 0.22, 4.45, darker, x, 0.11, 0);
      addBox(pod, 1.2, 0.62, 1.15, hull2, x, 1.36, 0);
    }
    addCyl(pod, 2.15, 2.15, 7.2, 30, hull, 0, 2.85, 0, { rz: Math.PI / 2 });
    for (const x of [-2.95, 0, 2.95]) {
      const tr = new THREE.Mesh(new THREE.TorusGeometry(2.19, 0.07, 8, 40), dark);
      tr.position.set(x, 2.85, 0);
      tr.rotation.y = Math.PI / 2;
      tr.castShadow = true;
      pod.add(tr);
    }
    for (const s of [-1, 1]) addCyl(pod, 2.23, 2.23, 0.32, 30, hull2, s * 3.56, 2.85, 0, { rz: Math.PI / 2 });
    // 对接舱口 (+X)
    addCyl(pod, 1.15, 1.25, 0.42, 20, dark, 3.95, 2.85, 0, { rz: Math.PI / 2 });
    const dockRing = new THREE.Mesh(new THREE.TorusGeometry(1.16, 0.06, 8, 32), glowCyanDim);
    dockRing.position.set(4.17, 2.85, 0);
    dockRing.rotation.y = Math.PI / 2;
    dockRing.castShadow = false;
    pod.add(dockRing);
    // 窗带 (+Z 面朝相机)
    for (const x of [-2.4, -1.2, 0, 1.2, 2.4]) {
      addBox(pod, 1.05, 0.66, 0.06, dark, x, 2.98, 2.09);
      addBox(pod, 0.86, 0.48, 0.05, glowWarm, x, 2.98, 2.125, { cast: false, receive: false });
    }
    addGlow(pod, -1.2, 2.95, 2.5, 0xffb765, 3.0, 0.22);
    addGlow(pod, 1.2, 2.95, 2.5, 0xffb765, 3.0, 0.22);
    // 顶部桅杆 + 小碟
    addCyl(pod, 0.05, 0.07, 1.5, 8, dark, 1.4, 5.75, 0);
    const podDish = new THREE.Mesh(new THREE.SphereGeometry(0.62, 16, 8, 0, Math.PI * 2, 0, 1.0), dishMat);
    podDish.position.set(1.4, 6.25, 0.5);
    podDish.rotation.set(1.15, 0.3, 0);
    pod.add(podDish);
    addBeam(pod, 1.4, 6.0, 0, 1.4, 6.25, 0.3, 0.03, dark, { cast: false });
    addBeacon(pod, 1.4, 6.52, 0, 0xff5a48, 2.0, 2.2, 0.7);
    // 橙色饰条
    addBox(pod, 6.4, 0.09, 0.05, orange, 0, 3.62, 1.98, { cast: false });
    addBox(pod, 6.4, 0.09, 0.05, orange, 0, 2.18, 1.98, { cast: false });

    /* ==================== 太阳能阵列 ==================== */
    const solar = new THREE.Group();
    root.add(solar);
    for (const z of [5.3, 9.9]) {
      for (const x of [-22.0, -18.7, -15.4, -12.1]) {
        addBox(solar, 0.5, 0.16, 0.5, dark, x, 0.08, z);
        addCyl(solar, 0.075, 0.095, 2.0, 8, dark, x, 0.95, z);
        const g = new THREE.Group();
        g.position.set(x, 2.0, z);
        g.rotation.x = -0.92;
        solar.add(g);
        addBox(g, 2.98, 2.08, 0.07, dark, 0, 0, 0);
        addBox(g, 2.8, 1.9, 0.04, solarMat, 0, 0, 0.05, { cast: false });
        addBox(g, 0.1, 2.0, 0.1, dark, 0, 0, -0.09);
      }
    }
    // 逆变器柜 + 电缆
    addBox(solar, 1.8, 1.3, 0.95, hull2, -11.0, 0.65, 12.9);
    addBox(solar, 1.88, 0.12, 1.02, dark, -11.0, 1.34, 12.9);
    for (let i = 0; i < 3; i++) addBox(solar, 0.5, 0.05, 0.04, darker, -11.38, 0.55 + i * 0.16, 13.39, { cast: false });
    addBox(solar, 0.6, 0.06, 0.04, glowCyan, -11.0, 1.12, 13.39, { cast: false });
    addGlow(solar, -11.0, 1.12, 13.5, 0x6fe3ff, 1.5, 0.5);
    addBeam(solar, -11.0, 0.12, 12.4, -22.0, 0.12, 10.95, 0.055, dark, { cast: false });
    addBeam(solar, -22.0, 0.12, 10.95, -22.0, 0.12, 6.2, 0.055, dark, { cast: false });
    addBeam(solar, -22.0, 0.12, 6.2, -11.0, 0.12, 6.2, 0.05, dark, { cast: false });
    addBeam(solar, -11.0, 0.12, 6.2, -11.0, 0.12, 12.4, 0.05, dark, { cast: false });

    /* ==================== 通讯阵列 (9.5, -15.5) ==================== */
    const comms = new THREE.Group();
    comms.position.set(9.5, 0, -15.5);
    root.add(comms);
    addBox(comms, 3.1, 0.36, 3.1, dark, 0, 0.18, 0);
    addBox(comms, 3.34, 0.12, 3.34, darker, 0, 0.06, 0);
    addBox(comms, 1.5, 1.25, 0.9, hull2, -0.82, 0.98, 0.86, { ry: 0.18 });
    addBox(comms, 0.7, 0.05, 0.05, glowCyan, -0.78, 1.2, 1.32, { cast: false, ry: 0.18 });
    addGlow(comms, -0.78, 1.2, 1.42, 0x6fe3ff, 1.7, 0.55);
    addBox(comms, 0.9, 0.9, 0.7, dark, 0.95, 0.8, 0.74, { ry: -0.3 });
    const cnrs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const H0 = 0.36, H1 = 12.6, w0 = 0.66, w1 = 0.26;
    for (const c of cnrs) addBeam(comms, c[0] * w0, H0, c[1] * w0, c[0] * w1, H1, c[1] * w1, 0.058, dark);
    for (let lv = 0; lv <= 7; lv++) {
      const y = lerp(1.5, 12.2, lv / 7);
      const w = lerp(w0, w1, (y - H0) / (H1 - H0));
      addBeam(comms, -w, y, -w, w, y, -w, 0.032, hull2, { cast: false });
      addBeam(comms, w, y, -w, w, y, w, 0.032, hull2, { cast: false });
      addBeam(comms, w, y, w, -w, y, w, 0.032, hull2, { cast: false });
      addBeam(comms, -w, y, w, -w, y, -w, 0.032, hull2, { cast: false });
      if (lv < 7) {
        const y2 = lerp(1.5, 12.2, (lv + 1) / 7);
        const wb = lerp(w0, w1, (y2 - H0) / (H1 - H0));
        addBeam(comms, -w, y, -w, wb, y2, -wb, 0.028, dark, { cast: false });
        addBeam(comms, -w, y, w, wb, y2, wb, 0.028, dark, { cast: false });
      }
    }
    addBox(comms, 1.55, 0.12, 1.55, hull2, 0, 9.72, 0);
    // 主抛物面天线
    const aim = new THREE.Vector3(-0.42, 0.74, 0.52).normalize();
    const dishPos = new THREE.Vector3(-0.55, 10.85, 0.42);
    const dishMesh = new THREE.Mesh(new THREE.SphereGeometry(1.28, 26, 10, 0, Math.PI * 2, 0, 1.02), dishMat);
    dishMesh.quaternion.setFromUnitVectors(Y_AXIS, aim.clone().negate());
    dishMesh.position.copy(dishPos);
    dishMesh.castShadow = true;
    comms.add(dishMesh);
    addBeam(comms, 0, 10.25, 0, dishPos.x, dishPos.y - 0.62, dishPos.z, 0.06, dark);
    const feed = dishPos.clone().addScaledVector(aim, 1.04);
    const feedMesh = addCyl(comms, 0.09, 0.14, 0.34, 8, orange, feed.x, feed.y, feed.z, { cast: false });
    feedMesh.quaternion.setFromUnitVectors(Y_AXIS, aim);
    const uAx = new THREE.Vector3().crossVectors(aim, Y_AXIS).normalize();
    const vAx = new THREE.Vector3().crossVectors(aim, uAx).normalize();
    const rimCenter = dishPos.clone().addScaledVector(aim, -1.28 * Math.cos(1.02));
    const rimR = 1.28 * Math.sin(1.02);
    for (let k = 0; k < 3; k++) {
      const a = k * Math.PI * 2 / 3 + 0.5;
      const rp = rimCenter.clone().addScaledVector(uAx, Math.cos(a) * rimR).addScaledVector(vAx, Math.sin(a) * rimR);
      addBeam(comms, rp.x, rp.y, rp.z, feed.x, feed.y, feed.z, 0.018, dark, { cast: false });
    }
    // 小碟
    const d2 = new THREE.Mesh(new THREE.SphereGeometry(0.52, 16, 8, 0, Math.PI * 2, 0, 1.0), dishMat);
    d2.position.set(0.62, 8.4, -0.4);
    d2.rotation.set(0.9, -0.4, 0);
    d2.castShadow = true;
    comms.add(d2);
    // 顶桅 + 信标
    addCyl(comms, 0.045, 0.06, 1.8, 8, dark, 0, 13.5, 0);
    addBeam(comms, -0.6, 12.6, 0, 0.6, 12.6, 0, 0.028, dark, { cast: false });
    addBeam(comms, 0, 12.6, -0.6, 0, 12.6, 0.6, 0.028, dark, { cast: false });
    addBeacon(comms, 0, 14.48, 0, 0xff5a48, 3.4, 3.2, 0.9);

    /* ==================== 着陆器 (17.5, 1.5) ==================== */
    const lander = new THREE.Group();
    lander.position.set(17.5, 0, 1.5);
    root.add(lander);
    addCyl(lander, 1.5, 1.74, 1.05, 8, gold, 0, 2.37, 0);
    addCyl(lander, 1.64, 1.64, 0.1, 8, hull2, 0, 2.95, 0);
    addCyl(lander, 1.02, 1.2, 1.18, 8, hull, 0, 3.58, 0);
    addCyl(lander, 1.16, 1.06, 0.14, 8, hull2, 0, 4.22, 0);
    addSphere(lander, 0.52, hull, 0, 4.28, 0, { theta: Math.PI / 2, ws: 16, hs: 8 });
    for (const s of [-1, 1]) addBox(lander, 0.46, 0.4, 0.06, glassDark, s * 0.42, 3.72, 1.02, { ry: -s * 0.38, cast: false });
    const bellMat = new THREE.MeshStandardMaterial({ color: 0x1a1f2c, roughness: 0.45, metalness: 0.7, side: THREE.DoubleSide });
    addCyl(lander, 0.3, 0.66, 0.72, 16, bellMat, 0, 1.5, 0, { open: true, cast: false });
    addCyl(lander, 0.22, 0.22, 0.12, 12, darker, 0, 1.86, 0);
    for (let k = 0; k < 4; k++) {
      const a = Math.PI / 4 + k * Math.PI / 2;
      const fx = Math.cos(a) * 2.75, fz = Math.sin(a) * 2.75;
      addCyl(lander, 0.42, 0.46, 0.09, 16, hull2, fx, 0.05, fz);
      addBeam(lander, Math.cos(a) * 1.3, 2.45, Math.sin(a) * 1.3, fx * 0.97, 0.14, fz * 0.97, 0.06, hull2);
      addBeam(lander, Math.cos(a) * 1.5, 1.86, Math.sin(a) * 1.5, fx * 0.97, 0.14, fz * 0.97, 0.042, dark);
    }
    for (const sx of [-0.24, 0.24]) addBeam(lander, sx, 0.32, 2.16, sx, 3.02, 1.9, 0.028, hull2, { cast: false });
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      const y = lerp(0.5, 2.9, t), z = lerp(2.12, 1.91, t);
      addBeam(lander, -0.24, y, z, 0.24, y, z, 0.024, hull2, { cast: false });
    }
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + 0.3;
      addBox(lander, 0.2, 0.18, 0.2, dark, Math.cos(a) * 1.15, 4.0, Math.sin(a) * 1.15);
    }
    addBeacon(lander, 0, 4.94, 0, 0xff5a48, 2.2, 2.6, 0.72);

    /* ==================== 月球车 (8, 8.2) ==================== */
    const rover = new THREE.Group();
    rover.position.set(8, 0, 8.2);
    root.add(rover);
    addBox(rover, 2.75, 0.42, 1.42, hull2, 0, 0.98, 0);
    addBox(rover, 2.95, 0.16, 1.2, dark, 0, 0.72, 0);
    addBox(rover, 1.05, 0.34, 1.3, orange, -0.55, 1.24, 0);
    for (const wx of [-1.0, 0, 1.0]) {
      for (const wz of [-0.88, 0.88]) {
        addCyl(rover, 0.45, 0.45, 0.34, 18, wheelM, wx, 0.45, wz, { rx: Math.PI / 2 });
        addCyl(rover, 0.17, 0.17, 0.37, 10, orange, wx, 0.45, wz, { rx: Math.PI / 2, cast: false });
      }
    }
    for (const px of [-0.78, 0.78]) for (const pz of [-0.5, 0.5]) addCyl(rover, 0.035, 0.035, 0.34, 6, dark, px, 1.36, pz, { cast: false });
    const rp = new THREE.Group();
    rp.position.set(0, 1.58, 0);
    rp.rotation.x = -0.14;
    rover.add(rp);
    addBox(rp, 2.05, 0.06, 1.32, dark, 0, 0, 0);
    addBox(rp, 1.92, 0.03, 1.2, solarMat, 0, 0.045, 0, { cast: false });
    // 桅杆相机
    addCyl(rover, 0.04, 0.055, 1.15, 6, dark, 0.85, 1.8, -0.45);
    addBox(rover, 0.34, 0.22, 0.28, dark, 0.85, 2.46, -0.45);
    addBox(rover, 0.04, 0.1, 0.14, glowCyan, 0.665, 2.46, -0.45, { cast: false });
    addGlow(rover, 0.6, 2.46, -0.45, 0x6fe3ff, 1.2, 0.5);
    // 车灯（-X 为车头）
    for (const s of [-1, 1]) {
      addBox(rover, 0.06, 0.12, 0.18, glowWarm, -1.4, 1.02, s * 0.42, { cast: false });
      addGlow(rover, -1.5, 1.02, s * 0.42, 0xffc27a, 1.8, 0.48);
    }
    // 天线
    addBeam(rover, 1.2, 1.2, 0.62, 1.42, 3.0, 0.7, 0.014, dark, { cast: false });

    /* ==================== 货箱 ==================== */
    function crate(x, y, z, s, mat, ry) {
      ry = ry || 0;
      addBox(root, s, s, s, mat, x, y + s / 2, z, { ry });
      addBox(root, s + 0.03, s * 0.12, s + 0.03, dark, x, y + s / 2, z, { ry, cast: false });
    }
    crate(4.35, 0, 4.8, 1.05, hull, 0.12);
    crate(5.35, 0, 5.05, 0.9, orange, -0.2);
    crate(4.3, 1.05, 4.75, 0.78, hull2, 0.4);
    crate(20.2, 0, 4.55, 1.0, hull, 0.25);
    crate(21.15, 0, 5.25, 0.86, hull2, -0.15);
    crate(20.6, 1.0, 4.75, 0.7, orange, 0.5);

    /* ==================== 旗杆 (5.4, 13.5) ==================== */
    addCyl(root, 0.06, 0.075, 4.3, 10, hull2, 5.4, 2.15, 13.5);
    addCyl(root, 0.26, 0.3, 0.16, 16, dark, 5.4, 0.08, 13.5);
    addSphere(root, 0.09, glowCyan, 5.4, 4.36, 13.5, { cast: false, ws: 10, hs: 8 });
    const flagGeo = new THREE.PlaneGeometry(2.0, 1.24, 16, 4);
    flagGeo.translate(1.0, 0, 0);
    const flagMat = new THREE.MeshBasicMaterial({ map: flagTex, side: THREE.DoubleSide, toneMapped: false });
    const flag = new THREE.Mesh(flagGeo, flagMat);
    flag.position.set(5.44, 3.6, 13.5);
    flag.castShadow = true;
    root.add(flag);
    anim.flag = { geo: flagGeo, base: flagGeo.attributes.position.array.slice() };

    /* ==================== 路径灯 / 灯柱 ==================== */
    for (const sx of [-1.6, 1.6]) addBox(root, 0.07, 0.025, 3.9, glowCyanDim, sx, 0.03, 5.45, { cast: false, receive: false });
    for (let i = 0; i < 5; i++) addBox(root, 0.12, 0.022, 0.42, glowCyanDim, 0, 0.03, 7.0 - i * 0.72, { cast: false, receive: false });
    for (const p of [[-2.3, 6.7], [2.3, 6.7], [-2.3, 4.7], [2.3, 4.7]]) {
      const bx = p[0], bz = p[1];
      addBox(root, 0.26, 0.1, 0.26, dark, bx, 0.05, bz);
      addCyl(root, 0.045, 0.06, 0.8, 8, dark, bx, 0.45, bz);
      addBox(root, 0.16, 0.14, 0.16, glowWarm, bx, 0.93, bz, { cast: false, receive: false });
      addGlow(root, bx, 0.94, bz, 0xffc27a, 1.7, 0.55);
    }

    /* ==================== 发电机组 + 管线 ==================== */
    addBox(root, 1.8, 1.15, 1.2, hull2, 6.3, 0.62, 0.4, { ry: -0.35 });
    addBox(root, 1.92, 0.12, 1.32, dark, 6.3, 1.25, 0.4, { ry: -0.35 });
    addBox(root, 1.1, 0.07, 0.05, glowCyan, 6.14, 0.9, 0.97, { ry: -0.35, cast: false });
    addGlow(root, 6.08, 0.9, 1.06, 0x6fe3ff, 1.6, 0.4);
    addBox(root, 1.8, 1.15, 1.2, hull2, -6.1, 0.62, 1.1, { ry: 0.3 });
    addBox(root, 1.92, 0.12, 1.32, dark, -6.1, 1.25, 1.1, { ry: 0.3 });
    addBox(root, 0.9, 0.06, 0.05, glowCyan, -6.2, 0.98, 1.66, { ry: 0.3, cast: false });
    addGlow(root, -6.2, 0.98, 1.74, 0x6fe3ff, 1.6, 0.4);
    addBeam(root, 4.25, 0.4, 0.7, 5.45, 0.4, 0.6, 0.085, orange, { cast: false });
    addBeam(root, 4.3, 0.25, 0.45, 5.5, 0.25, 0.35, 0.06, dark, { cast: false });
    addBeam(root, -4.3, 0.4, 1.2, -5.3, 0.4, 1.15, 0.085, dark, { cast: false });

    /* ==================== 碰撞体登记 ==================== */
    COLLIDERS.circles.push(
      { x: 0, z: -2, r: 5.05 },
      { x: -13, z: -5, r: 4.5 },
      { x: 9.5, z: -15.5, r: 2.1 },
      { x: 17.5, z: 1.5, r: 3.05 },
      { x: 5.4, z: 13.5, r: 0.28 },
      { x: -2.3, z: 6.7, r: 0.18 }, { x: 2.3, z: 6.7, r: 0.18 },
      { x: -2.3, z: 4.7, r: 0.18 }, { x: 2.3, z: 4.7, r: 0.18 }
    );
    COLLIDERS.boxes.push(
      { x1: -1.55, x2: 1.55, z1: 1.8, z2: 3.35 },
      { x1: 9.9, x2: 18.1, z1: -10.7, z2: -5.3 },
      { x1: 6.45, x2: 9.55, z1: 7.25, z2: 9.15 },
      { x1: 3.55, x2: 5.95, z1: 4.15, z2: 5.72 },
      { x1: 19.5, x2: 21.72, z1: 3.98, z2: 5.8 },
      { x1: -23.6, x2: -10.55, z1: 4.38, z2: 6.22 },
      { x1: -23.6, x2: -10.55, z1: 8.98, z2: 10.82 },
      { x1: -12.0, x2: -10.0, z1: 12.35, z2: 13.45 },
      { x1: 5.25, x2: 7.35, z1: -0.55, z2: 1.3 },
      { x1: -7.25, x2: -4.95, z1: 0.15, z2: 2.05 },
      { x1: 7.85, x2: 11.15, z1: -17.15, z2: -13.85 }
    );

    /* ==================== 月岩 / 巨石 ==================== */
    const rockMats = [
      new THREE.MeshStandardMaterial({ color: 0x7e8596, roughness: 0.95, metalness: 0.02, flatShading: true }),
      new THREE.MeshStandardMaterial({ color: 0x6a7284, roughness: 0.95, metalness: 0.02, flatShading: true }),
      new THREE.MeshStandardMaterial({ color: 0x939aac, roughness: 0.92, metalness: 0.02, flatShading: true }),
    ];
    const rockGeos = [new THREE.DodecahedronGeometry(1, 0), new THREE.IcosahedronGeometry(1, 0)];
    const rndR = mulberry32(20261219);
    function rock(x, z, s, si) {
      const mesh = new THREE.Mesh(rockGeos[si % 2], rockMats[si % 3]);
      mesh.position.set(x, terrainHeight(x, z) + s * (0.22 - rndR() * 0.12), z);
      mesh.scale.set(s * (0.8 + rndR() * 0.7), s * (0.55 + rndR() * 0.55), s * (0.8 + rndR() * 0.7));
      mesh.rotation.set(rndR() * 3.1, rndR() * 6.2, rndR() * 3.1);
      mesh.castShadow = s > 0.5;
      mesh.receiveShadow = true;
      scene.add(mesh);
      return mesh;
    }
    for (let i = 0; i < 78; i++) {
      const a = rndR() * Math.PI * 2;
      const r = 27 + Math.pow(rndR(), 0.8) * 30;
      const x = Math.cos(a) * r, z = Math.sin(a) * r + 1;
      // 避开基地中心建筑区
      if (x > -25 && x < 23 && z > -18 && z < 22) continue;
      rock(x, z, 0.25 + Math.pow(rndR(), 2.2) * 1.5, i);
    }
    // 环形山边缘的岩块
    for (let ci = 0; ci < CRATERS.length; ci++) {
      const c = CRATERS[ci];
      const n = 7;
      for (let k = 0; k < n; k++) {
        const a = k / n * Math.PI * 2 + ci * 0.7 + rndR() * 0.35;
        const rr = c.r * (0.98 + rndR() * 0.22);
        const x = c.x + Math.cos(a) * rr, z = c.z + Math.sin(a) * rr;
        rock(x, z, 0.35 + rndR() * 0.85, ci * 3 + k);
      }
    }
  }
  buildBase();

  /* ---------- 星空 / 灯光 / 浮尘 ---------- */
  buildSky();

  let dust = null;
  function buildDust() {
    const N = q.particles;
    const rnd = mulberry32(555);
    const arr = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 34;
      arr[i * 3] = Math.cos(a) * r;
      arr[i * 3 + 1] = 0.3 + rnd() * 6.5;
      arr[i * 3 + 2] = Math.sin(a) * r + 3;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(arr.slice(), 3));
    const mat = new THREE.PointsMaterial({
      map: glowTex, color: 0xbfe0ff, size: 0.11, sizeAttenuation: true,
      transparent: true, opacity: 0.42, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
    });
    dust = new THREE.Points(geo, mat);
    dust.frustumCulled = false;
    dust.userData.base = arr.slice();
    scene.add(dust);
  }
  buildDust();

  /* ---------- 玩家（方块宇航员） ---------- */
  setStep(68, '打印方块宇航员…');
  await nextFrame();

  function buildPlayer() {
    const group = new THREE.Group();      // 位置 / 朝向
    const model = new THREE.Group();      // 动画用（缩放 + 起伏）
    model.scale.setScalar(0.94);
    group.add(model);

    const suit = new THREE.MeshStandardMaterial({ color: 0xe9edf5, roughness: 0.62, metalness: 0.08 });
    const suitDark = new THREE.MeshStandardMaterial({ color: 0x2b3344, roughness: 0.6, metalness: 0.28 });
    const accent = new THREE.MeshStandardMaterial({ color: 0xff9a3c, roughness: 0.52, metalness: 0.1, emissive: 0x3a1a00, emissiveIntensity: 0.3 });
    const visorMat = new THREE.MeshStandardMaterial({ color: 0x061120, roughness: 0.18, metalness: 0.65, emissive: 0x1a4fb8, emissiveIntensity: 0.55 });
    const glowM = new THREE.MeshBasicMaterial({ color: 0x8fe8ff, toneMapped: false });
    const tankM = new THREE.MeshStandardMaterial({ color: 0xb8c3d6, roughness: 0.4, metalness: 0.45 });

    const B = (parent, w, h, d, mat, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = false;
      parent.add(m);
      return m;
    };

    // 腿（枢轴在髋部 y=0.82）
    const legL = new THREE.Group(); legL.position.set(-0.215, 0.82, 0); model.add(legL);
    B(legL, 0.38, 0.78, 0.42, suit, 0, -0.39, 0);
    B(legL, 0.4, 0.18, 0.46, suitDark, 0, -0.72, -0.01);
    B(legL, 0.4, 0.09, 0.44, accent, 0, -0.22, 0);
    const legR = new THREE.Group(); legR.position.set(0.215, 0.82, 0); model.add(legR);
    B(legR, 0.38, 0.78, 0.42, suit, 0, -0.39, 0);
    B(legR, 0.4, 0.18, 0.46, suitDark, 0, -0.72, -0.01);
    B(legR, 0.4, 0.09, 0.44, accent, 0, -0.22, 0);

    // 躯干 + 腰带 + 胸甲
    B(model, 0.82, 0.76, 0.46, suit, 0, 1.2, 0);
    B(model, 0.86, 0.11, 0.5, suitDark, 0, 0.86, 0);
    B(model, 0.38, 0.2, 0.06, accent, 0, 1.35, -0.245);
    B(model, 0.1, 0.06, 0.04, glowM, 0, 1.19, -0.255);
    B(model, 0.56, 0.05, 0.5, suitDark, 0, 1.45, 0.0);

    // 背包（朝 +Z 背面）
    B(model, 0.62, 0.62, 0.3, suitDark, 0, 1.28, 0.36);
    B(model, 0.2, 0.4, 0.02, glowM, -0.16, 1.3, 0.52);
    B(model, 0.2, 0.4, 0.02, glowM, 0.16, 1.3, 0.52);
    const tankL = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.52, 10), tankM);
    tankL.position.set(-0.17, 1.72, 0.4); tankL.castShadow = true; model.add(tankL);
    const tankR = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.52, 10), tankM);
    tankR.position.set(0.17, 1.72, 0.4); tankR.castShadow = true; model.add(tankR);

    // 头（朝 -Z）
    const head = new THREE.Group(); head.position.set(0, 1.6, 0); model.add(head);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.1, 10), suitDark);
    neck.position.set(0, 0.02, 0); neck.castShadow = true; head.add(neck);
    B(head, 0.56, 0.52, 0.52, suit, 0, 0.3, 0);
    B(head, 0.46, 0.2, 0.05, visorMat, 0, 0.32, -0.262);
    B(head, 0.3, 0.025, 0.02, glowM, -0.04, 0.405, -0.288);
    B(head, 0.3, 0.05, 0.4, accent, 0, 0.575, 0.02);
    B(head, 0.03, 0.09, 0.1, glowM, -0.287, 0.32, 0.02);
    B(head, 0.03, 0.09, 0.1, glowM, 0.287, 0.32, 0.02);

    // 手臂（枢轴在肩部 y=1.5）
    const armL = new THREE.Group(); armL.position.set(-0.56, 1.5, 0); model.add(armL);
    B(armL, 0.28, 0.7, 0.36, suit, 0, -0.35, 0);
    B(armL, 0.34, 0.17, 0.42, accent, 0, -0.05, 0);
    B(armL, 0.3, 0.16, 0.38, suitDark, 0, -0.66, 0);
    const armR = new THREE.Group(); armR.position.set(0.56, 1.5, 0); model.add(armR);
    B(armR, 0.28, 0.7, 0.36, suit, 0, -0.35, 0);
    B(armR, 0.34, 0.17, 0.42, accent, 0, -0.05, 0);
    B(armR, 0.3, 0.16, 0.38, suitDark, 0, -0.66, 0);

    return { group, model, legL, legR, armL, armR, head };
  }
  const player = buildPlayer();
  const playerObj = player.group;
  const playerModel = player.model;
  scene.add(playerObj);

  /* ---------- 行走 / 相机状态 ---------- */
  const pos = { x: 0, z: 18.6, y: 0, yaw: 0, vy: 0, onGround: true };
  const view = { yaw: 0, pitch: -0.075, mode: 'third', dist: 6.4, fov: 52 };
  if (qp.get('view') === 'first') view.mode = 'first';
  if (qp.has('x')) { const v = parseFloat(qp.get('x')); if (isFinite(v)) pos.x = v; }
  if (qp.has('z')) { const v = parseFloat(qp.get('z')); if (isFinite(v)) pos.z = v; }
  if (qp.has('yaw')) { const v = parseFloat(qp.get('yaw')); if (isFinite(v)) { view.yaw = v; pos.yaw = v; } }
  if (qp.has('pitch')) { const v = parseFloat(qp.get('pitch')); if (isFinite(v)) view.pitch = v; }
  if (qp.has('dist')) { const v = parseFloat(qp.get('dist')); if (isFinite(v)) view.dist = clamp(v, 2, 16); }
  pos.y = walkHeight(pos.x, pos.z);

  const size = { w: 1, h: 1, dpr: 1, narrow: false };
  const tmpDir = new THREE.Vector3();
  const smoothPivot = new THREE.Vector3(pos.x, pos.y + 1.58, pos.z);
  const tmpV = new THREE.Vector3();
  let shadowDirty = true;
  let jumpQueued = false;
  let heroInView = true;
  let animAmp = 0, phase = 0, movingNow = false, sprintNow = false;
  let hudAcc = 0, toastLock = 0;
  const keys = new Set();
  const joy = { active: false, id: -1, x: 0, y: 0 };
  let touchSprint = false;
  let drag = null;

  const hintEl = $('#hint');
  if (coarse && hintEl) hintEl.textContent = '左下摇杆行走 · 拖动环视 · 右下「第三人称」可切视角';
  function dismissHint() {
    if (hintEl && !hintEl.classList.contains('is-hide')) hintEl.classList.add('is-hide');
  }

  /* 碰撞求解 */
  function resolveCollisions(p, radius) {
    for (let i = 0; i < COLLIDERS.circles.length; i++) {
      const c = COLLIDERS.circles[i];
      const dx = p.x - c.x, dz = p.z - c.z;
      const d = Math.hypot(dx, dz);
      const min = c.r + radius;
      if (d < min && d > 1e-4) {
        const k = (min - d) / d;
        p.x += dx * k; p.z += dz * k;
      }
    }
    for (let i = 0; i < COLLIDERS.boxes.length; i++) {
      const b = COLLIDERS.boxes[i];
      const cx = clamp(p.x, b.x1, b.x2), cz = clamp(p.z, b.z1, b.z2);
      const dx = p.x - cx, dz = p.z - cz;
      const d = Math.hypot(dx, dz);
      if (d < radius) {
        if (d > 1e-4) {
          const k = (radius - d) / d;
          p.x += dx * k; p.z += dz * k;
        } else {
          const dl = p.x - b.x1, dr = b.x2 - p.x, dt = p.z - b.z1, db = b.z2 - p.z;
          const m = Math.min(dl, dr, dt, db);
          if (m === dl) p.x = b.x1 - radius;
          else if (m === dr) p.x = b.x2 + radius;
          else if (m === dt) p.z = b.z1 - radius;
          else p.z = b.z2 + radius;
        }
      }
    }
    // 活动边界
    const bx = p.x, bz = p.z - 1;
    const br = Math.hypot(bx, bz);
    if (br > WALK_RADIUS) {
      p.x = bx / br * WALK_RADIUS;
      p.z = bz / br * WALK_RADIUS + 1;
    }
  }

  function clampPitch() {
    const first = view.mode === 'first';
    view.pitch = clamp(view.pitch, first ? -1.15 : -0.92, first ? 1.15 : 0.34);
  }

  function setView(mode, silent) {
    view.mode = mode === 'first' ? 'first' : 'third';
    clampPitch();
    document.body.classList.toggle('is-first', view.mode === 'first');
    const txt = $('#btn-view-txt');
    if (txt) txt.textContent = view.mode === 'first' ? '第一人称' : '第三人称';
    playerModel.visible = view.mode !== 'first';
    shadowDirty = true;
    if (!silent) showToast(view.mode === 'first' ? '第一人称 · 按 V 返回第三人称' : '第三人称 · 看到自己的背影');
  }

  function resetPlayer(announce) {
    pos.x = 0; pos.z = 18.6; pos.vy = 0; pos.onGround = true;
    pos.y = walkHeight(pos.x, pos.z);
    pos.yaw = 0; view.yaw = 0; view.pitch = -0.075;
    clampPitch();
    smoothPivot.set(pos.x, pos.y + 1.58, pos.z);
    shadowDirty = true;
    if (announce) showToast('已回到着陆区');
  }

  /* ---------- 尺寸 / 画质 ---------- */
  function resize() {
    const w = Math.max(1, stage.clientWidth), h = Math.max(1, stage.clientHeight);
    const qq = QUALITY[quality];
    const pr = Math.min(window.devicePixelRatio || 1, qq.dpr);
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    size.w = w; size.h = h; size.dpr = pr; size.narrow = (w / h) < 0.82;
    for (let i = 0; i < starMats.length; i++) starMats[i].uniforms.uPR.value = pr;
  }

  function applyQuality(key, persist) {
    if (!QUALITY[key]) return;
    quality = key;
    const qq = QUALITY[quality];
    sun.castShadow = qq.shadows;
    if (qq.shadows) {
      sun.shadow.mapSize.set(qq.shadowSize, qq.shadowSize);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
      shadowDirty = true;
    }
    const pr = Math.min(window.devicePixelRatio || 1, qq.dpr);
    renderer.setPixelRatio(pr);
    renderer.setSize(size.w, size.h, false);
    size.dpr = pr;
    for (let i = 0; i < starMats.length; i++) starMats[i].uniforms.uPR.value = pr;
    const ql = $('#btn-quality-label');
    if (ql) ql.textContent = qq.label;
    if (persist) { try { localStorage.setItem('xh:base:q', quality); } catch (e) {} }
  }

  /* ---------- 地标标签 ---------- */
  const labelsEl = $('#labels');
  const labels = LANDMARKS.map((l) => {
    const el = document.createElement('div');
    el.className = 'lm';
    el.style.visibility = 'hidden';
    el.innerHTML = '<div class="lm__in"><span class="lm__d"></span><span class="lm__no">' + l.no + '</span><span class="lm__n">' + l.n + '</span><span class="lm__e">' + l.e + '</span></div>';
    if (labelsEl) labelsEl.appendChild(el);
    return { no: l.no, n: l.n, e: l.e, p: l.p, r: l.r, el, op: 0, vis: false };
  });

  function updateLabels(dt) {
    if (!size.w) return;
    for (let i = 0; i < labels.length; i++) {
      const l = labels[i];
      const dp = Math.hypot(pos.x - l.p[0], pos.z - l.p[2]);
      tmpV.set(l.p[0], l.p[1], l.p[2]);
      const camDist = tmpV.distanceTo(camera.position);
      tmpV.project(camera);
      const inFront = tmpV.z > -1 && tmpV.z < 1;
      const onScreen = inFront && Math.abs(tmpV.x) < 0.93 && Math.abs(tmpV.y) < 0.9;
      let target = 0;
      if (onScreen && dp < l.r) target = clamp((l.r - dp) / 2.5, 0, 1);
      target *= clamp((44 - camDist) / 10, 0, 1);
      l.op = damp(l.op, target, 7, dt);
      if (l.op < 0.02) {
        if (l.vis) { l.el.style.opacity = '0'; l.el.style.visibility = 'hidden'; l.vis = false; }
        continue;
      }
      if (!l.vis) { l.vis = true; l.el.style.visibility = 'visible'; }
      l.el.style.opacity = l.op.toFixed(2);
      const sx = (tmpV.x * 0.5 + 0.5) * size.w;
      const sy = (-tmpV.y * 0.5 + 0.5) * size.h;
      l.el.style.transform = 'translate3d(' + sx.toFixed(1) + 'px,' + sy.toFixed(1) + 'px,0)';
    }
  }

  /* ---------- 相机 ---------- */
  function updateCamera(dt) {
    const first = view.mode === 'first';
    const cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
    tmpDir.set(-Math.sin(view.yaw) * cp, sp, -Math.cos(view.yaw) * cp);
    if (first) {
      const ey = pos.y + 1.62;
      smoothPivot.set(pos.x, ey, pos.z);
      camera.position.copy(smoothPivot);
      camera.lookAt(pos.x + tmpDir.x, ey + tmpDir.y, pos.z + tmpDir.z);
    } else {
      const k = 1 - Math.exp(-dt * 18);
      smoothPivot.x += (pos.x - smoothPivot.x) * k;
      smoothPivot.y += (pos.y + 1.58 - smoothPivot.y) * k;
      smoothPivot.z += (pos.z - smoothPivot.z) * k;
      // 相机臂避障
      let dist = view.dist;
      const steps = 16;
      for (let i = 1; i <= steps; i++) {
        const tt = 0.5 + (view.dist - 0.5) * i / steps;
        const px = smoothPivot.x - tmpDir.x * tt;
        const py = smoothPivot.y - tmpDir.y * tt;
        const pz = smoothPivot.z - tmpDir.z * tt;
        const bh = blockedTall(px, pz);
        if (py < walkHeight(px, pz) + 0.38 || (bh > 0 && py < bh + 0.25)) {
          dist = Math.max(0.9, tt - (view.dist - 0.5) / steps);
          break;
        }
      }
      camera.position.set(smoothPivot.x - tmpDir.x * dist, smoothPivot.y - tmpDir.y * dist, smoothPivot.z - tmpDir.z * dist);
      camera.lookAt(smoothPivot.x + tmpDir.x, smoothPivot.y + tmpDir.y, smoothPivot.z + tmpDir.z);
    }
    const targetFov = first ? (size.narrow ? 74 : 68) : (size.narrow ? 64 : 52);
    view.fov = damp(view.fov, targetFov, 6, dt);
    if (Math.abs(camera.fov - view.fov) > 0.01) {
      camera.fov = view.fov;
      camera.updateProjectionMatrix();
    }
  }

  /* ---------- 每帧更新 ---------- */
  function updateWorld(dt, t) {
    for (let i = 0; i < starMats.length; i++) starMats[i].uniforms.uTime.value = t;
    for (let i = 0; i < anim.beacons.length; i++) {
      const b = anim.beacons[i];
      const k = 0.5 + 0.5 * Math.sin(t * b.speed + b.phase);
      b.sp.material.opacity = b.base * (0.35 + 0.65 * k);
    }
    for (let i = 0; i < anim.spinners.length; i++) anim.spinners[i].obj.rotation.y = t * anim.spinners[i].speed;
    if (anim.flag) {
      const arr = anim.flag.geo.attributes.position.array;
      const base = anim.flag.base;
      for (let i = 0; i < arr.length; i += 3) {
        const x = base[i];
        const bend = x / 2.0;
        arr[i + 2] = base[i + 2] + (Math.sin(x * 3.4 - t * 3.4) * 0.12 + Math.sin(x * 6.1 - t * 4.6) * 0.035) * bend;
      }
      anim.flag.geo.attributes.position.needsUpdate = true;
    }
    if (dust) {
      const pa = dust.geometry.attributes.position;
      const arr = pa.array, base = dust.userData.base;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i] = base[i] + Math.sin(t * 0.22 + base[i + 2] * 0.35) * 0.9;
        arr[i + 1] = base[i + 1] + Math.sin(t * 0.35 + base[i] * 0.4) * 0.55;
        arr[i + 2] = base[i + 2] + Math.cos(t * 0.18 + base[i] * 0.3) * 0.9;
      }
      pa.needsUpdate = true;
    }
    planetTex.offset.x = (t * 0.0022) % 1;
    // 补光灯微微呼吸
    glowPinkPulse(t);
  }
  let pinkMat = null;
  function glowPinkPulse(t) {
    if (!pinkMat) {
      scene.traverse((o) => {
        if (o.isMesh && o.material && o.material.color && o.material.toneMapped === false && o.material.color.getHex() === 0xffc2f4) pinkMat = o.material;
      });
    }
    if (pinkMat) {
      const k = 0.82 + 0.18 * Math.sin(t * 1.6);
      pinkMat.color.setRGB(1.0 * k, 0.76 * k, 0.96 * k);
    }
  }

  function updatePlayer(dt) {
    const has = (c) => keys.has(c);
    let mx = (has('KeyD') || has('ArrowRight') ? 1 : 0) - (has('KeyA') || has('ArrowLeft') ? 1 : 0);
    let mz = (has('KeyW') || has('ArrowUp') ? 1 : 0) - (has('KeyS') || has('ArrowDown') ? 1 : 0);
    if (joy.active) { mx += joy.x; mz += -joy.y; }
    const mag = Math.hypot(mx, mz);
    movingNow = mag > 0.08;
    sprintNow = false;
    if (movingNow) {
      const m = Math.min(1, mag);
      mx /= mag; mz /= mag;
      const fX = -Math.sin(view.yaw), fZ = -Math.cos(view.yaw);
      const rX = Math.cos(view.yaw), rZ = -Math.sin(view.yaw);
      let dx = fX * mz + rX * mx, dz = fZ * mz + rZ * mx;
      const dl = Math.hypot(dx, dz) || 1;
      dx /= dl; dz /= dl;
      sprintNow = (has('ShiftLeft') || has('ShiftRight') || touchSprint) && mz > -0.4;
      const speed = (sprintNow ? 8.6 : 4.7) * m;
      pos.x += dx * speed * dt;
      pos.z += dz * speed * dt;
      resolveCollisions(pos, 0.42);
      const targetYaw = Math.atan2(-dx, -dz);
      let dY = targetYaw - pos.yaw;
      dY = Math.atan2(Math.sin(dY), Math.cos(dY));
      pos.yaw += dY * Math.min(1, dt * 12);
      dismissHint();
    }
    if (jumpQueued && pos.onGround) {
      pos.vy = 5.7;
      pos.onGround = false;
      dismissHint();
    }
    jumpQueued = false;
    const gY = walkHeight(pos.x, pos.z);
    if (!pos.onGround) {
      pos.vy -= 16.5 * dt;
      pos.y += pos.vy * dt;
      if (pos.y <= gY) { pos.y = gY; pos.vy = 0; pos.onGround = true; }
    } else {
      pos.y = gY;
    }
    if (movingNow || !pos.onGround) shadowDirty = true;
    playerObj.position.set(pos.x, pos.y, pos.z);
    playerObj.rotation.y = pos.yaw;
  }

  function updatePlayerAnim(dt, t) {
    const targetAmp = (movingNow && pos.onGround) ? 1 : 0;
    animAmp = damp(animAmp, targetAmp, 10, dt);
    if (movingNow && pos.onGround) phase += dt * (sprintNow ? 12.5 : 8.2);
    const sw = Math.sin(phase);
    const amp = sprintNow ? 0.92 : 0.62;
    const air = pos.onGround ? 0 : 1;
    const idle = Math.sin(t * 1.6) * 0.018;
    player.legL.rotation.x = damp(player.legL.rotation.x, sw * amp * animAmp + air * 0.5, 14, dt);
    player.legR.rotation.x = damp(player.legR.rotation.x, -sw * amp * animAmp - air * 0.35, 14, dt);
    player.armL.rotation.x = damp(player.armL.rotation.x, -sw * amp * 0.85 * animAmp - air * 0.4, 14, dt);
    player.armR.rotation.x = damp(player.armR.rotation.x, sw * amp * 0.85 * animAmp - air * 0.4, 14, dt);
    player.armL.rotation.z = -0.055 - air * 0.16 + idle;
    player.armR.rotation.z = 0.055 + air * 0.16 - idle;
    playerModel.position.y = (movingNow && pos.onGround ? Math.abs(Math.cos(phase)) * 0.05 * animAmp : 0) + (pos.onGround ? Math.sin(t * 1.4) * 0.008 : 0);
    playerModel.rotation.x = damp(playerModel.rotation.x, sprintNow && movingNow ? -0.075 : 0, 8, dt);
    playerModel.visible = view.mode !== 'first';
  }

  function updateHud(dt) {
    hudAcc += dt;
    if (hudAcc < 0.12) return;
    hudAcc = 0;
    const hx = $('#hud-x'), hz = $('#hud-z'), st = $('#hud-state');
    if (hx) hx.textContent = pos.x.toFixed(1);
    if (hz) hz.textContent = pos.z.toFixed(1);
    if (st) st.textContent = !pos.onGround ? '腾空' : (sprintNow && movingNow) ? '疾跑' : movingNow ? '行走' : '静止';
  }

  function update(dt, t) {
    updateWorld(dt, t);
    updatePlayer(dt);
    updateCamera(dt);
    updatePlayerAnim(dt, t);
    updateLabels(dt);
    updateHud(dt);
  }

  function render() {
    if (shadowDirty && QUALITY[quality].shadows) {
      renderer.shadowMap.needsUpdate = true;
      shadowDirty = false;
    }
    renderer.render(scene, camera);
  }

  /* ---------- 输入 ---------- */
  window.addEventListener('keydown', (e) => {
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const playing = window.scrollY < window.innerHeight * 0.7;
    if (!playing) return;
    if (e.code === 'KeyV') {
      if (!e.repeat) setView(view.mode === 'first' ? 'third' : 'first');
      e.preventDefault();
      return;
    }
    if (e.code === 'KeyR') {
      if (!e.repeat) resetPlayer(true);
      e.preventDefault();
      return;
    }
    const moveKeys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight'];
    if (moveKeys.indexOf(e.code) !== -1) {
      if (moveKeys.indexOf(e.code) <= 8) e.preventDefault();
      if (e.code === 'Space') { if (!e.repeat) jumpQueued = true; }
      else keys.add(e.code);
      dismissHint();
    }
  });
  window.addEventListener('keyup', (e) => { keys.delete(e.code); });
  window.addEventListener('blur', () => {
    keys.clear();
    touchSprint = false;
    const sb = $('#btn-sprint');
    if (sb) sb.classList.remove('is-on');
  });

  stage.addEventListener('pointerdown', (e) => {
    if (e.target && e.target.closest && e.target.closest('.hud, button, a, input, .joystick, .touch-btns, .fallback')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (window.scrollY > window.innerHeight * 0.7) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    try { stage.setPointerCapture(e.pointerId); } catch (err) {}
    stage.classList.add('is-dragging');
    dismissHint();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  });
  stage.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY;
    const sens = e.pointerType === 'touch' ? 0.0056 : 0.0044;
    view.yaw -= dx * sens;
    view.pitch -= dy * sens * 0.8;
    clampPitch();
  });
  const endDrag = (e) => {
    if (drag && e.pointerId === drag.id) {
      drag = null;
      stage.classList.remove('is-dragging');
    }
  };
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);
  stage.addEventListener('lostpointercapture', endDrag);

  const btnView = $('#btn-view');
  if (btnView) btnView.addEventListener('click', () => setView(view.mode === 'first' ? 'third' : 'first'));
  const btnReset = $('#btn-reset');
  if (btnReset) btnReset.addEventListener('click', () => resetPlayer(true));
  const btnQuality = $('#btn-quality');
  if (btnQuality) {
    btnQuality.addEventListener('click', () => {
      const order = ['high', 'medium', 'low'];
      const next = order[(order.indexOf(quality) + 1) % order.length];
      applyQuality(next, true);
      showToast('画质已切换为：' + QUALITY[next].label);
    });
  }

  // 触屏摇杆
  const joyEl = $('#joystick'), joyKnob = $('#joy-knob');
  if (joyEl) {
    const R = 36;
    const setKnob = (dx, dy) => { if (joyKnob) joyKnob.style.transform = 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px)'; };
    const moveJoy = (e) => {
      const r = joyEl.getBoundingClientRect();
      let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      const len = Math.hypot(dx, dy) || 1;
      const cl = Math.min(len, R);
      dx = dx / len * cl; dy = dy / len * cl;
      setKnob(dx, dy);
      joy.x = dx / R; joy.y = dy / R;
    };
    joyEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      joy.active = true; joy.id = e.pointerId;
      try { joyEl.setPointerCapture(e.pointerId); } catch (err) {}
      moveJoy(e);
      dismissHint();
    });
    joyEl.addEventListener('pointermove', (e) => {
      if (joy.active && e.pointerId === joy.id) { e.preventDefault(); moveJoy(e); }
    });
    const endJoy = (e) => {
      if (joy.active && e.pointerId === joy.id) {
        joy.active = false; joy.x = 0; joy.y = 0;
        setKnob(0, 0);
      }
    };
    joyEl.addEventListener('pointerup', endJoy);
    joyEl.addEventListener('pointercancel', endJoy);
    joyEl.addEventListener('lostpointercapture', endJoy);
  }
  const btnJump = $('#btn-jump');
  if (btnJump) {
    btnJump.addEventListener('pointerdown', (e) => { e.preventDefault(); jumpQueued = true; dismissHint(); });
  }
  const btnSprint = $('#btn-sprint');
  if (btnSprint) {
    btnSprint.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      touchSprint = !touchSprint;
      btnSprint.classList.toggle('is-on', touchSprint);
      dismissHint();
    });
  }

  /* ---------- 页面 / 视口 ---------- */
  if (window.ResizeObserver) {
    new ResizeObserver(() => resize()).observe(stage);
  }
  window.addEventListener('resize', resize);
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      heroInView = entries[0].isIntersecting;
    }, { threshold: 0.01 });
    io.observe(stage);
  }
  resize();

  /* ---------- 首次渲染 & 揭幕 ---------- */
  setStep(82, '校准行走物理与镜头…');
  await nextFrame();

  setStep(90, '编译着色器 · 点亮灯火…');
  await nextFrame();
  resetPlayer(false);
  updateCamera(0.016);
  updatePlayerAnim(0.016, 0);
  updateLabels(0.016);
  try {
    if (renderer.compileAsync) await renderer.compileAsync(scene, camera);
  } catch (e) {}
  resize();
  renderer.shadowMap.needsUpdate = true;
  renderer.render(scene, camera);

  setStep(100, '月面基地已就绪');
  await nextFrame();

  const loader = $('#loader');
  const reveal = () => {
    document.body.classList.add('is-ready');
    if (loader) {
      loader.classList.add('is-done');
      setTimeout(() => { if (loader && loader.parentNode) loader.parentNode.removeChild(loader); }, 1200);
    }
  };
  if (qp.has('nofade')) reveal(); else setTimeout(reveal, 120);

  function kick() {
    if (!STILL) return;
    update(0.016, clock);
    render();
  }

  // 调试句柄
  window.__xhBase = {
    state() { return { x: pos.x, y: pos.y, z: pos.z, yaw: pos.yaw, viewYaw: view.yaw, pitch: view.pitch, mode: view.mode, quality: quality, calls: renderer.info.render.calls, tris: renderer.info.render.triangles }; },
    teleport(x, z, vYaw) {
      pos.x = x; pos.z = z; pos.y = walkHeight(x, z); pos.onGround = true;
      if (typeof vYaw === 'number') { view.yaw = vYaw; pos.yaw = vYaw; }
      smoothPivot.set(pos.x, pos.y + 1.58, pos.z);
      shadowDirty = true;
      kick();
    },
    setView(m) { setView(m, true); kick(); },
    setAngles(yaw, pitch) { view.yaw = yaw; if (typeof pitch === 'number') view.pitch = pitch; clampPitch(); kick(); },
    setDist(d) { view.dist = clamp(d, 2, 16); kick(); }
  };

  let rafId = 0;
  let lastT = performance.now();
  let clock = 0;
  let frameCount = 0;
  function frame(now) {
    frameCount++;
    if (!STILL || frameCount < 8) rafId = requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000));
    lastT = now;
    clock += dt;
    if (!heroInView) return;
    update(dt, clock);
    render();
  }
  lastT = performance.now();
  rafId = requestAnimationFrame(frame);
}

/* ============================================================ 入口 */
bindChrome();
start3D().catch((err) => {
  console.error('[xh-base] boot failed:', err);
  if (typeof window.__xhFail === 'function') window.__xhFail(err);
});
