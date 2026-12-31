import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, Color, Shape, Path, ExtrudeGeometry, BoxGeometry, PlaneGeometry, ShapeGeometry, CapsuleGeometry,
  MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, ShaderMaterial, TextureLoader, CanvasTexture, PMREMGenerator, DirectionalLight,
  SRGBColorSpace, ACESFilmicToneMapping, AdditiveBlending, DoubleSide, Vector3
} from 'three';

const $ = s => document.querySelector(s);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (p, a, b) => { const t = clamp((p - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

const COLORS = [['Антрацит', '#2b2f31', .5], ['Черно', '#0c0c0d', .45], ['Бяло', '#dcdcd8', .1], ['Бронз', '#5b4231', .75], ['Сребро', '#a5a9aa', .9], ['Тъмнозелено', '#1d3029', .35]];
const paint = new MeshStandardMaterial({ color: COLORS[0][1], metalness: .5, roughness: .36, envMapIntensity: 1.1 });
const target = { color: new Color(COLORS[0][1]), metal: .5 };

function envFor(renderer) {
  const s = new Scene(), panel = (w, h, x, y, z, c, k) => { const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(c).multiplyScalar(k), side: DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  s.background = new Color('#070809');
  panel(7, 1.1, 0, 6, 1.5, '#ffffff', 9); panel(1, 7, -6, 1, 2, '#dfeeff', 6); panel(.7, 7, 6, 1, 3.5, '#ffe3c8', 5); panel(9, 4, 0, 1.5, -7, '#c9d6e4', 1.6); panel(5, 2, 1, 2.5, 8, '#ffffff', .8);
  const g = new PMREMGenerator(renderer), t = g.fromScene(s, .03).texture; g.dispose(); return t;
}

// Общата част на двете сцени: размер, прогрес от скрола и рисуване само докато се вижда.
function stage(canvas, section, fov, update) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = ACESFilmicToneMapping; renderer.setClearColor('#050505');
  const scene = new Scene(), camera = new PerspectiveCamera(fov, 1, .05, 80);
  scene.environment = envFor(renderer);
  const st = { renderer, scene, camera, p: 0, w: 1, h: 1, mx: 0, my: 0, tall: false, dirty: true };
  let goalP = 0, gx = 0, gy = 0, visible = false, raf = 0, last = 0;
  const read = () => { const r = section.getBoundingClientRect(), span = r.height - innerHeight; goalP = span > 0 ? clamp(-r.top / span) : 0; wake(); };
  const size = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    st.w = w; st.h = h; st.tall = w / h < .9; renderer.setPixelRatio(Math.min(devicePixelRatio, st.tall ? 2 : 1.6)); renderer.setSize(w, h, false); camera.aspect = w / h; read(); st.dirty = true; wake();
  };
  const frame = t => {
    raf = 0; const dt = Math.min(.05, (t - last) / 1000 || .016); last = t;
    const k = still ? 1 : 1 - Math.exp(-dt * 9), k2 = 1 - Math.exp(-dt * 4);
    st.p += (goalP - st.p) * k; st.mx += (gx - st.mx) * k2; st.my += (gy - st.my) * k2;
    const f = 1 - Math.exp(-dt * 6); paint.color.lerp(target.color, f); paint.metalness += (target.metal - paint.metalness) * f;
    const busy = update(st, dt) || Math.abs(goalP - st.p) > 2e-4 || Math.abs(gx - st.mx) + Math.abs(gy - st.my) > .002 || Math.abs(paint.metalness - target.metal) > .002 || Math.abs(paint.color.r - target.color.r) + Math.abs(paint.color.g - target.color.g) > .002;
    renderer.render(scene, camera); st.dirty = false; if (busy) wake();
  };
  function wake() { if (visible && !raf) { raf = requestAnimationFrame(frame); } }
  new IntersectionObserver(e => { visible = e[0].isIntersecting; read(); }, { rootMargin: '10%' }).observe(section);
  new ResizeObserver(size).observe(canvas);
  addEventListener('scroll', read, { passive: true });
  if (!still && matchMedia('(hover:hover)').matches) section.addEventListener('pointermove', e => { gx = e.clientX / innerWidth * 2 - 1; gy = e.clientY / innerHeight * 2 - 1; wake(); });
  st.wake = wake; size(); return st;
}

const rect = (P, x0, y0, x1, y1) => { P.moveTo(x0, y0); P.lineTo(x1, y0); P.lineTo(x1, y1); P.lineTo(x0, y1); P.closePath(); return P; };
function frameMesh(x0, y0, x1, y1, t, d, mat, bevel = .006) {
  const s = rect(new Shape(), x0, y0, x1, y1); s.holes.push(rect(new Path(), x0 + t, y0 + t, x1 - t, y1 - t));
  const g = new ExtrudeGeometry(s, { depth: d - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, bevelOffset: -bevel }); g.translate(0, 0, -d / 2 + bevel); return new Mesh(g, mat);
}

function hero() {
  const canvas = $('#hero3d'), section = $('#hero'); if (!canvas) return;
  const W = 3.3, H = 2.45, VZ = -9, VW = 21, VH = 10.5, VY = 1.75;
  const rubber = new MeshStandardMaterial({ color: '#060606', roughness: .8 }), steel = new MeshStandardMaterial({ color: '#c9ccca', metalness: 1, roughness: .22 });
  const glass = new MeshPhysicalMaterial({ color: '#bfe6db', transparent: true, opacity: .13, roughness: .02, metalness: 0, envMapIntensity: 2.2, depthWrite: false, side: DoubleSide });
  const black = new MeshBasicMaterial({ color: '#050505', toneMapped: false }), reveal = new MeshStandardMaterial({ color: '#151514', roughness: .85 });
  const tex = new TextureLoader().load(new URL('../img/view.jpg', import.meta.url).href, () => { st.dirty = true; canvas.classList.add('ready'); st.wake(); });
  tex.colorSpace = SRGBColorSpace;

  function build() {
    const g = new Group(), sashes = [];
    const wall = rect(new Shape(), -30, 0, 30, 14); wall.holes.push(rect(new Path(), -W / 2, 0, W / 2, H));
    g.add(Object.assign(new Mesh(new ShapeGeometry(wall), black)));
    for (const [w, h, x, y] of [[.02, H, -W / 2 - .01, H / 2], [.02, H, W / 2 + .01, H / 2], [W, .02, 0, H + .01]]) { const m = new Mesh(new BoxGeometry(w, h, .34), reveal); m.position.set(x, y, -.17); g.add(m); }
    const f = frameMesh(-W / 2, 0, W / 2, H, .06, .1, paint); f.position.z = -.12; g.add(f);
    for (const side of [-1, 1]) {
      const piv = new Group(), w = W / 2 - .055, h = H - .1; piv.position.set(side * (W / 2 - .05), .05, -.06); const o = new Group(); piv.add(o);
      const x0 = side < 0 ? 0 : -w, x1 = side < 0 ? w : 0;
      o.add(frameMesh(x0, 0, x1, h, .075, .075, paint), frameMesh(x0 + .068, .068, x1 - .068, h - .068, .014, .05, rubber, .003));
      for (const z of [-.014, .014]) { const p = new Mesh(new PlaneGeometry(w - .15, h - .15), glass); p.position.set((x0 + x1) / 2, h / 2, z); o.add(p); }
      let handle = null;
      if (side < 0) {
        const plate = new Mesh(new BoxGeometry(.028, .15, .012), steel); plate.position.set(x1 - .037, 1.0, .044); o.add(plate);
        handle = new Group(); handle.position.set(x1 - .037, 1.0, .05); const neck = new Mesh(new BoxGeometry(.018, .018, .05), steel); neck.position.z = .025; const arm = new Mesh(new CapsuleGeometry(.0105, .12, 6, 12), steel); arm.position.set(0, -.058, .052); handle.add(neck, arm); o.add(handle);
      }
      sashes.push({ piv, side, handle }); g.add(piv);
    }
    return { g, sashes };
  }
  const real = build(), mirror = build(); mirror.g.scale.y = -1;
  const st = stage(canvas, section, 34, update), { scene, camera } = st;
  const view = new Mesh(new PlaneGeometry(VW, VH), new MeshBasicMaterial({ map: tex, toneMapped: false })); view.position.set(0, VY, VZ);
  // Отражението в пода вижда същия пейзаж, пресметнат през огледалната камера.
  const portal = new Mesh(new PlaneGeometry(W, H), new ShaderMaterial({
    uniforms: { map: { value: tex } }, side: DoubleSide,
    vertexShader: 'varying vec3 w;void main(){vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}',
    fragmentShader: `uniform sampler2D map;varying vec3 w;void main(){vec3 c=cameraPosition*vec3(1.,-1.,1.),q=w*vec3(1.,-1.,1.),d=q-c;vec3 h=c+d*((${VZ.toFixed(1)}-c.z)/d.z);vec2 u=vec2(h.x/${VW.toFixed(1)}+.5,(h.y-${VY.toFixed(2)})/${VH.toFixed(1)}+.5);gl_FragColor=texture2D(map,u);
#include <colorspace_fragment>
}` })); portal.position.set(0, -H / 2, -.36);
  const floor = new Mesh(new PlaneGeometry(60, 30), new MeshBasicMaterial({ color: '#050505', transparent: true, opacity: .8, toneMapped: false })); floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, 15); floor.renderOrder = 5;
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 512; const c = cv.getContext('2d'); c.filter = 'blur(10px)';
  for (const [a, b] of [[122, 248], [264, 390]]) { const g = c.createLinearGradient(0, 0, 0, 512); g.addColorStop(0, 'rgba(255,226,205,.62)'); g.addColorStop(.45, 'rgba(214,214,224,.2)'); g.addColorStop(1, 'rgba(200,215,230,0)'); c.fillStyle = g; c.beginPath(); c.moveTo(a, 0); c.lineTo(b, 0); c.lineTo(256 + (b - 256) * 1.75, 512); c.lineTo(256 + (a - 256) * 1.75, 512); c.fill(); }
  const spill = new Mesh(new PlaneGeometry(W * 1.9, 4.4), new MeshBasicMaterial({ map: new CanvasTexture(cv), transparent: true, opacity: .5, blending: AdditiveBlending, depthWrite: false, toneMapped: false })); spill.rotation.x = -Math.PI / 2; spill.position.set(0, .004, 2.15); spill.renderOrder = 6;
  const sun = new DirectionalLight('#ffe2cb', 2.2); sun.position.set(-1.5, 2.5, -5); const fill = new DirectionalLight('#dbe8f2', .5); fill.position.set(-4, 3, 6);
  scene.add(view, real.g, mirror.g, portal, floor, spill, sun, fill);
  const text = section.querySelector('.herotext'), hint = section.querySelector('.scrollhint'), look = new Vector3();

  function update(s) {
    if (!view) return false;
    const p = still ? 0 : s.p, turn = ease(p, .02, .14), open = ease(p, .1, .62), go = ease(p, .22, .95), { camera, tall, w, h } = s;
    for (const b of [real, mirror]) for (const q of b.sashes) { q.piv.rotation.y = q.side * (q.side < 0 ? open : ease(p, .16, .68)) * 1.72; if (q.handle) q.handle.rotation.z = turn * Math.PI / 2; }
    const far = tall ? Math.max(9, 5.9 / (w / h)) : Math.max(6.1, 9.2 / Math.max(1.05, w / h)), sx = tall ? -1.3 : -2.5;
    camera.position.set(mix(sx, 0, ease(p, .1, .7)) + s.mx * .16 * (1 - go), mix(1.32, 1.5, go) - s.my * .07 * (1 - go), mix(far, -2.2, go));
    look.set(0, mix(1.16, 1.75, go), mix(0, -9, go)); camera.lookAt(look);
    const k = 1 - ease(p, .1, .62); camera.setViewOffset(w, h, tall ? 0 : -.2 * w * k, tall ? h * .2 * k : -.01 * h * k, w, h); camera.updateProjectionMatrix();
    mirror.g.visible = portal.visible = floor.visible = spill.visible = camera.position.z > .02;
    const out = ease(p, .06, .3); text.style.opacity = 1 - out; text.style.transform = `translateY(${-out * 40}px)`; text.style.visibility = out > .98 ? 'hidden' : ''; hint.style.opacity = 1 - ease(p, .01, .08);
    return false;
  }
  st.dirty = true; st.wake();
}

function profile() {
  const canvas = $('#profile3d'), section = $('#profil'); if (!canvas) return;
  const items = [...document.querySelectorAll('#parts li')], L = 1.5, root = new Group(), mats = [[], [], [], []], moves = [];
  const cut = new MeshStandardMaterial({ color: '#d9dcda', metalness: .55, roughness: .4 }), accent = new Color('#a9e0d0');
  const own = (m, i) => { const c = m; c.emissive = new Color(0); mats[i].push(c); return c; };
  own(cut, 0);
  const ext = (outer, holes, m, off) => {
    const s = rect(new Shape(), ...outer); for (const h of holes) s.holes.push(rect(new Path(), ...h));
    const g = new ExtrudeGeometry(s, { depth: L, bevelEnabled: true, bevelSize: .008, bevelThickness: .008, bevelSegments: 2, bevelOffset: -.008 }); g.translate(0, 0, -L / 2); const o = new Mesh(g, m); root.add(o); moves.push([o, off]); return o;
  };
  const al = [cut, paint], T = .035;
  // отвън (−x) към вътре (+x); долу каса, горе крило
  const shell = (x0, x1, y0, y1, split, off) => ext([x0, y0, x1, y1], split === null ? [[x0 + T, y0 + T, x1 - T, y1 - T]] : [[x0 + T, y0 + T, x1 - T, split - T / 2], [x0 + T, split + T / 2, x1 - T, y1 - T]], al, off);
  shell(-.82, -.24, 0, .62, .3, [-.5, -.12, 0]); shell(.24, .82, 0, .62, .3, [.5, -.12, 0]);
  shell(-.74, -.24, .7, 1.2, .92, [-.5, .06, 0]); shell(-.74, -.5, 1.2, 1.46, null, [-.5, .06, 0]); shell(.24, .92, .7, 1.2, .92, [.5, .06, 0]); shell(.56, .92, 1.2, 1.46, null, [.5, .06, 0]);
  const pa = own(new MeshStandardMaterial({ color: '#2a2c2b', roughness: .7 }), 1);
  for (const y of [.1, .44]) ext([-.245, y, .245, y + .07], [], pa, [0, -.12, 0]); for (const y of [.8, 1.03]) ext([-.245, y, .245, y + .07], [], pa, [0, .06, 0]);
  const foam = own(new MeshStandardMaterial({ color: '#77807c', roughness: 1 }), 1); ext([-.2, .2, .2, .41], [], foam, [0, -.12, 0]); ext([-.2, .89, .2, 1.01], [], foam, [0, .06, 0]);
  const gl = own(new MeshPhysicalMaterial({ color: '#c4ece1', transparent: true, opacity: .2, roughness: .02, envMapIntensity: 2.4, depthWrite: false, side: DoubleSide }), 2), edge = own(new MeshStandardMaterial({ color: '#79bfae', roughness: .15, transparent: true, opacity: .75 }), 2), sp = own(new MeshStandardMaterial({ color: '#8b8f8d', metalness: .9, roughness: .4 }), 2);
  [-.38, .03, .44].forEach((x, i) => { const o = ext([x - .035, 1.26, x + .035, 2.65], [], [edge, gl], [(i - 1) * .2, .5, 0]); o.renderOrder = 2 + i; });
  for (const x of [-.175, .235]) ext([x - .165, 1.3, x + .165, 1.42], [[x - .13, 1.33, x + .13, 1.39]], sp, [(x < 0 ? -.1 : .1), .5, 0]);
  const ru = own(new MeshStandardMaterial({ color: '#0b0b0b', roughness: .55 }), 3);
  for (const [x0, y0, x1, y1, off] of [[-.5, 1.3, -.42, 1.47, [-.28, .28, .55]], [.48, 1.3, .56, 1.47, [.28, .28, .55]], [-.7, .62, -.58, .7, [-.5, -.03, .55]], [.6, .62, .74, .7, [.5, -.03, .55]], [-.09, .56, .09, .73, [0, -.03, .55]]]) ext([x0, y0, x1, y1], [], ru, off);
  root.position.y = -1.35; const spin = new Group(); spin.add(root);
  const st = stage(canvas, section, 30, update); const key = new DirectionalLight('#fff', 1.6); key.position.set(-3, 5, 6); st.scene.add(spin, key);
  let yaw = 0, vy = 0, drag = null, act = 0;
  canvas.addEventListener('pointerdown', e => { drag = e.clientX; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => { if (drag === null) return; vy = (e.clientX - drag) * .007; yaw += vy; drag = e.clientX; st.wake(); });
  for (const k of ['pointerup', 'pointercancel']) canvas.addEventListener(k, () => { drag = null; st.wake(); });
  function update(s, dt) {
    if (!spin) return false;
    const p = still ? .4 : s.p, e = ease(p, .04, .34) - ease(p, .84, 1) * .85, n = Math.min(3, Math.floor(clamp((p - .02) / .9) * 4));
    if (n !== act) { items[act].classList.remove('on'); items[n].classList.add('on'); act = n; }
    for (const [o, d] of moves) o.position.set(d[0] * e, d[1] * e, d[2] * e * (n === 3 ? 1 : .35));
    let busy = false; const f = 1 - Math.exp(-dt * 7), glow = [.0, .34, .16, .3];
    mats.forEach((l, i) => l.forEach(m => { const g = i === act ? glow[i] : 0, c = m.emissive; const d = accent.r * g - c.r; c.r += d * f; c.g += (accent.g * g - c.g) * f; c.b += (accent.b * g - c.b) * f; if (Math.abs(d) > .002) busy = true; }));
    if (drag === null && Math.abs(vy) > 1e-4) { yaw += vy; vy *= .92; busy = true; }
    spin.rotation.set(.1 + s.my * .05, -.62 + p * .9 + yaw + s.mx * .12, 0);
    const { camera, tall, w, h } = s; camera.position.set(0, .75, tall ? Math.max(11, 6.6 / (w / h)) : Math.max(8.4, 12.6 / (w / h))); camera.lookAt(0, .22, 0); camera.setViewOffset(w, h, tall ? 0 : -.2 * w, tall ? h * .2 : 0, w, h); camera.updateProjectionMatrix();
    return busy;
  }
  st.wake();
  const box = $('#swatches');
  COLORS.forEach(([name, col, metal], i) => {
    const b = document.createElement('button'); b.type = 'button'; b.style.setProperty('--c', col); b.setAttribute('aria-label', name); b.setAttribute('aria-pressed', i === 0);
    b.onclick = () => { target.color.set(col); target.metal = metal; $('#cname').textContent = name; [...box.children].forEach(x => x.setAttribute('aria-pressed', x === b)); st.wake(); }; box.append(b);
  });
}

for (const [run, id] of [[hero, '#hero'], [profile, '#profil']]) {
  try { run(); } catch (e) { console.warn('3D сцената не може да се покаже:', e.message); $(id)?.classList.add('no3d'); }
}
