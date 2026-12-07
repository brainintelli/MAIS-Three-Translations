// 三维世界：电极阵列、组织薄雾、神经突、胞体。全部是时间的纯函数——每帧由外部给定状态。
import * as THREE from 'three';
import { COLS, ROWS, PITCH, SENSE_W, SENSE_H, TISSUE, type Layout } from '../sim/layout.ts';
import { PALETTE, lin } from '../core/color.ts';

/** up：画面的“上”对着世界的哪个方向。不给就是 (0, 0, -1)，和原来一样；镜 12 给 (0, 0, 1)，把一块芯片的正俯视转 180° */
export interface CamState { pos: [number, number, number]; tgt: [number, number, number]; fov: number; aperture: number; up?: [number, number, number] }
/** age < 0 表示“稳定亮着”的刺激位：只有核心和一圈不动的方框，没有外扩的方环（50 Hz 不逐脉冲闪） */
export interface StimDraw { x: number; z: number; age: number; amp: number }
/** 电极逐行扫亮：rows = 已扫到第几行（可带小数），hold = 扫过之后保持的亮度 0..1，head = 扫描头的亮度 0..1 */
export interface ScanDraw { rows: number; hold: number; head: number }
export interface WorldFrame {
  cam: CamState;
  glow: Float32Array; // n
  pulses: Float32Array; // 2m
  stims: StimDraw[];
  stimHold: number; // 刺激核心保持的影片秒数
  ringMax?: number; // 方环最多外扩到第几格（默认 18）；相邻刺激位同框时收小，免得两处的环搭在一起。收小时方环一格比一格淡，不是到头突然消失
  scan?: ScanDraw;
}

const SEG = 8; // 每条神经突的分段数
const PW = 128; // 传递纹理宽度
export const MAX_STIM = 16;
const DEFAULT_UP: [number, number, number] = [0, 0, -1]; // 相机的“上”：俯视时世界的 -z 朝画面上方

const TISSUE_GLSL = /* glsl */ `
float tissueLevel(vec2 p){
  float th = atan(p.y / ${TISSUE.rz.toFixed(4)}, p.x / ${TISSUE.rx.toFixed(4)});
  float w = 1.0 + ${TISSUE.a2.toFixed(4)}*sin(2.0*th + ${TISSUE.p2.toFixed(4)}) + ${TISSUE.a3.toFixed(4)}*sin(3.0*th + ${TISSUE.p3.toFixed(4)}) + ${TISSUE.a5.toFixed(4)}*sin(5.0*th + ${TISSUE.p5.toFixed(4)});
  return length(p / vec2(${TISSUE.rx.toFixed(4)}, ${TISSUE.rz.toFixed(4)})) / w;
}
float hash21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x), mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ return 0.5*vnoise(p) + 0.3*vnoise(p*2.13+7.1) + 0.2*vnoise(p*4.7+3.3); }
`;

const PLANE_VERT = /* glsl */ `
in vec3 position;
uniform mat4 projectionMatrix, viewMatrix;
out vec2 vXZ;
void main(){ vXZ = position.xz; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }
`;

const ELECTRODE_FRAG = /* glsl */ `
precision highp float; precision highp sampler2D;
in vec2 vXZ;
uniform sampler2D uState;
uniform vec4 uStim[${MAX_STIM}]; // 格点 x、格点 z、年龄（影片秒）、强度
uniform float uStimHold;
uniform float uRingMax;
uniform vec3 uScan;                                // 已扫亮的行数、扫过后保持的亮度、扫描头的亮度
uniform vec3 uPlat, uCyan, uWhite, uVoid, uSteel;
out vec4 outColor;
const vec2 GRID = vec2(${COLS}.0, ${ROWS}.0);
${TISSUE_GLSL}
void main(){
  vec2 c = vXZ / ${PITCH} + GRID * 0.5;            // 连续的电极坐标
  vec2 fw = max(fwidth(c), vec2(1e-5));
  float cpp = max(fw.x, fw.y);                     // 每像素跨过多少个电极
  vec2 dIn = min(c, GRID - c);                     // >0 在感应区内
  float inside = clamp(min(dIn.x / fw.x, dIn.y / fw.y) + 0.5, 0.0, 1.0);
  vec2 cell = clamp(floor(c), vec2(0.0), GRID - 1.0);
  vec2 f = c - cell - 0.5;
  vec2 hs = vec2(0.30, 0.21);                      // 电极垫的半宽、半高（占间距的比例）
  vec2 d = hs - abs(f);
  float cov = clamp(d.x / fw.x + 0.5, 0.0, 1.0) * clamp(d.y / fw.y + 0.5, 0.0, 1.0);
  cov = mix(cov, 4.0 * hs.x * hs.y, smoothstep(0.28, 0.55, cpp)); // 太密时淡出为均匀色调，防摩尔纹
  vec4 st = texelFetch(uState, ivec2(cell), 0);
  float under = 1.0 - smoothstep(0.93, 1.0, tissueLevel(vXZ));
  vec3 pad = uPlat * 0.105 * (0.8 + 0.4 * hash21(cell)) * (1.0 - 0.42 * under);
  pad *= 0.78 + 0.44 * smoothstep(-2.6, 2.6, vXZ.x * 0.7 - vXZ.y); // 一点金属的明暗
  // 逐行扫亮：扫过的行步进到更亮的铂灰，扫描头那几行偏冷白；都落在电极垫上，不泛光
  float swept = clamp(uScan.x - cell.y, 0.0, 1.0);
  float headK = exp(-max(uScan.x - cell.y - 1.0, 0.0) / 2.4) * swept;
  pad = mix(pad, uPlat * 0.27 * (0.86 + 0.28 * hash21(cell + 7.0)), swept * uScan.y);
  pad += uWhite * 0.36 * headK * uScan.z;
  pad = mix(pad, uPlat * 0.5, st.r);                // 读到放电：步进到更亮的铂灰，不泛光
  float cy = 0.0;
  for (int i = 0; i < ${MAX_STIM}; i++) {
    vec4 s = uStim[i];
    if (s.w <= 0.0) continue;
    vec2 dd = abs(cell + 0.5 - s.xy);
    float dC = max(dd.x, dd.y);                    // 方形（切比雪夫）距离：机器的笔迹是直的
    float steady = step(s.z, -0.5);                // 年龄为负：稳定亮着的刺激位
    float age = max(s.z, 0.0);
    float env = age < uStimHold ? 1.0 : exp(-(age - uStimHold) / 0.3);
    float core = (step(dC, 0.51) * 2.7 + step(dC, 1.51) * 0.75 + step(dC, 2.51) * 0.3) * env; // 中心一个电极最亮
    float R = 3.0 + floor(age * 34.0);             // 方环按格步进外扩
    float ringFade = uRingMax < 17.5 ? 1.0 - (R - 3.0) / (uRingMax - 2.0) : 1.0;   // 只在收小了范围时渐弱；默认范围（镜 1）照旧
    float ring = step(abs(dC - 1.0 - R), 1.01) * step(3.5, dC) * exp(-age * 5.0) * step(R, uRingMax) * ringFade * (1.0 - steady);
    float frame = step(abs(dC - 4.5), 0.51) * 0.42 * steady;   // 稳定时：一圈不动的方框
    cy += s.w * (core + ring * 0.95 + frame);
  }
  vec3 sub = uVoid + vec3(0.0016, 0.0020, 0.0027);
  vec3 col = mix(sub, pad + uCyan * cy, cov);
  // 感应区之外：一圈发丝线和刻度，然后溶进背景
  vec2 o = max(-dIn, vec2(0.0));
  float outD = max(o.x, o.y);
  float lineW = max(cpp, 0.12);
  float border = 1.0 - smoothstep(0.5, 1.5, abs(outD - 2.0) / lineW);
  float along = o.x > o.y ? c.y : c.x;
  float alongOk = o.x > o.y ? step(0.0, c.y) * step(c.y, GRID.y) : step(0.0, c.x) * step(c.x, GRID.x);
  float fa = o.x > o.y ? fw.y : fw.x;
  float m10 = abs(mod(along + 5.0, 10.0) - 5.0);
  float m50 = abs(mod(along + 25.0, 50.0) - 25.0);
  float tick = (1.0 - smoothstep(0.5, 1.5, m10 / max(fa, 0.12))) * step(4.0, outD) * step(outD, 6.5);
  tick = max(tick, (1.0 - smoothstep(0.5, 1.5, m50 / max(fa, 0.12))) * step(4.0, outD) * step(outD, 9.5));
  vec3 outside = uVoid + uSteel * (0.20 * border + 0.055 * tick * alongOk) * (1.0 - smoothstep(0.5, 0.9, cpp));
  col = mix(outside, col, inside);
  outColor = vec4(col, 1.0);
}
`;

const HAZE_FRAG = /* glsl */ `
precision highp float;
in vec2 vXZ;
uniform vec3 uTint;
out vec4 outColor;
${TISSUE_GLSL}
void main(){
  float lvl = tissueLevel(vXZ) + (fbm(vXZ * 2.3 + 3.0) - 0.5) * 0.022;
  float body = 1.0 - smoothstep(0.9, 1.0, lvl);
  float n = fbm(vXZ * 3.1 + 11.0);
  float n2 = fbm(vXZ * 7.0 - 4.0);
  float fw = max(fwidth(lvl), 1e-5);
  float line = 1.0 - smoothstep(0.6, 1.6, abs(lvl - 0.99) / fw);       // 约 2 像素的细线
  float gq = (lvl - 0.99) / 0.009;
  float glow = exp(-gq * gq);
  float v = body * (0.005 + 0.014 * n * n) + (line * 0.085 + glow * 0.014) * (0.35 + 1.1 * n2);
  outColor = vec4(uTint * v, 1.0);
}
`;

const SOMA_VERT = /* glsl */ `
in vec3 position;
in vec3 iPos; in float iRad; in float iGlow; in float iVar;
uniform mat4 projectionMatrix, viewMatrix;
uniform float uPxPerUnit, uFocus, uAperture;
out vec2 vUv; out float vGlow; out float vSig; out float vEnergy; out float vExt; out float vVar;
void main(){
  vec4 mv = viewMatrix * vec4(iPos, 1.0);
  float depth = -mv.z;
  float coc = uAperture * abs(depth - uFocus) / uFocus;    // 弥散圆半径（毫米）
  float g = min(iGlow, 2.6);
  float px = uPxPerUnit / depth;                           // 每毫米多少像素
  float sig0 = 0.5;                                        // 核的高斯宽度（以胞体半径计）
  float cr = coc / iRad, pr = 0.6 / (iRad * px);
  float sig = sqrt(sig0 * sig0 + cr * cr + pr * pr);
  float ext = iRad * (sig * 3.0 + 5.0 * smoothstep(0.0, 0.25, g));
  float extPx = max(ext * px, 2.0);
  mv.xy += position.xy * extPx / px;
  vUv = position.xy * (extPx / px) / iRad;                 // 以胞体半径为单位
  vSig = sig;
  vEnergy = sig0 * sig0 / (sig * sig);                     // 虚化后能量守恒：变大就变暗
  vGlow = g;
  vExt = (extPx / px) / iRad;
  vVar = 0.45 + 1.1 * iVar;            // 每个细胞的静息亮度不同
  gl_Position = projectionMatrix * mv;
}
`;
const SOMA_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv; in float vGlow; in float vSig; in float vEnergy; in float vExt; in float vVar;
uniform vec3 uRest, uAmber;
out vec4 outColor;
void main(){
  float d = length(vUv);
  float win = 1.0 - smoothstep(0.6, 1.0, d / vExt);        // 四边形边缘之前衰减到零
  float core = exp(-d * d / (2.0 * vSig * vSig)) * vEnergy;
  float hs = 1.5 + vSig * 0.8;
  float halo = exp(-d * d / (2.0 * hs * hs)) * win;
  vec3 col = uRest * vVar * core * win;
  col += uAmber * vGlow * (core * 4.2 + halo * 0.7 * mix(vEnergy, 1.0, 0.35));
  col += vec3(1.0, 0.86, 0.66) * core * max(vGlow - 1.1, 0.0) * 2.6;   // 刚放电的一瞬偏白热
  outColor = vec4(col, 1.0);
}
`;

const NEURITE_VERT = /* glsl */ `
precision highp float; precision highp sampler2D;
in vec3 position;                 // x: 0..1 沿线，y: -1..1 横向
in vec3 iA; in vec3 iB; in vec2 iT; in float iEdge; in float iKind;
uniform mat4 projectionMatrix, viewMatrix;
uniform vec2 uRes; uniform float uPxPerUnit, uFocus, uAperture, uWidth;
uniform sampler2D uPulse;
out float vAcross; out float vHalf; out float vAlpha; out float vT; out vec2 vPulse; out float vKind;
void main(){
  vec4 ca = projectionMatrix * viewMatrix * vec4(iA, 1.0);
  vec4 cb = projectionMatrix * viewMatrix * vec4(iB, 1.0);
  vec2 sa = ca.xy / ca.w * uRes * 0.5, sb = cb.xy / cb.w * uRes * 0.5;
  vec2 dir = sb - sa; float len = max(length(dir), 1e-4); dir /= len;
  vec2 nrm = vec2(-dir.y, dir.x);
  vec4 c = mix(ca, cb, position.x);
  float depth = c.w;
  float px = uPxPerUnit / depth;
  float taper = mix(1.0, 0.45, mix(iT.x, iT.y, position.x));
  float wpx = uWidth * taper * px;                                 // 真实宽度（像素）
  float cocPx = uAperture * abs(depth - uFocus) / uFocus * px;
  float w = max(wpx + cocPx * 1.4, 1.0);
  vAlpha = wpx / w;                                                // 亚像素时按覆盖率降透明度
  float halfW = w * 0.5 + 0.75;
  vec2 off = nrm * position.y * halfW + dir * (position.x - 0.5) * 1.0;
  c.xy += off / (uRes * 0.5) * c.w;
  vAcross = position.y * halfW; vHalf = w * 0.5;
  vT = mix(iT.x, iT.y, position.x);
  int e = int(iEdge + 0.5);
  vPulse = texelFetch(uPulse, ivec2(e % ${PW}, e / ${PW}), 0).rg;
  vKind = iKind;
  gl_Position = c;
}
`;
const NEURITE_FRAG = /* glsl */ `
precision highp float;
in float vAcross; in float vHalf; in float vAlpha; in float vT; in vec2 vPulse; in float vKind;
uniform vec3 uRest, uAmber;
out vec4 outColor;
void main(){
  float a = (1.0 - smoothstep(vHalf - 0.75, vHalf + 0.75, abs(vAcross))) * vAlpha;
  vec3 col = uRest * (vKind > 0.5 ? 0.62 : 0.3);
  float lit;
  if (vKind > 0.5) { lit = vPulse.g * (1.0 - vT) * 0.5; }           // 短突起：跟着自己的胞体微亮
  else {
    float behind = vPulse.r - vT;                                    // >0：波头已经过这里
    lit = vPulse.g * step(0.0, behind) * (0.3 + 0.7 * exp(-behind * 5.0));
  }
  col += uAmber * lit * 2.4;
  outColor = vec4(col * a, 1.0);
}
`;

export class World {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.05, 60);
  private stateTex: THREE.DataTexture;
  private stateData: Uint8Array<ArrayBuffer>;
  private pulseTex: THREE.DataTexture;
  private pulseData: Float32Array<ArrayBuffer>;
  private glowAttr: THREE.InstancedBufferAttribute;
  private elecMat: THREE.RawShaderMaterial;
  private somaMat: THREE.RawShaderMaterial;
  private neurMat: THREE.RawShaderMaterial;
  private cellOf: Int32Array; // 每个神经元正下方的电极格
  private v = new THREE.Vector3();
  private L: Layout;

  constructor(L: Layout) {
    this.L = L;
    const add = THREE.AdditiveBlending;
    const common = { glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false } as const;

    // —— 芯片平面 ——
    const M = 1.3;
    const hx = SENSE_W / 2 + M, hz = SENSE_H / 2 + M;
    const plane = new THREE.BufferGeometry();
    plane.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-hx, 0, -hz, hx, 0, -hz, hx, 0, hz, -hx, 0, hz]), 3));
    plane.setIndex([0, 2, 1, 0, 3, 2]);
    this.stateData = new Uint8Array(COLS * ROWS * 4);
    this.stateTex = new THREE.DataTexture(this.stateData, COLS, ROWS, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.stateTex.minFilter = this.stateTex.magFilter = THREE.NearestFilter;
    this.stateTex.needsUpdate = true;
    this.elecMat = new THREE.RawShaderMaterial({
      ...common, side: THREE.DoubleSide, vertexShader: PLANE_VERT, fragmentShader: ELECTRODE_FRAG,
      uniforms: {
        uState: { value: this.stateTex },
        uStim: { value: Array.from({ length: MAX_STIM }, () => new THREE.Vector4(0, 0, 0, 0)) },
        uStimHold: { value: 0.16 },
        uRingMax: { value: 18 },
        uScan: { value: new THREE.Vector3(0, 0, 0) },
        uPlat: { value: new THREE.Vector3(...lin(PALETTE.platinum)) },
        uCyan: { value: new THREE.Vector3(...lin(PALETTE.cyan)) },
        uWhite: { value: new THREE.Vector3(...lin(PALETTE.white)) },
        uSteel: { value: new THREE.Vector3(...lin(PALETTE.steel)) },
        uVoid: { value: new THREE.Vector3(...lin(PALETTE.void)) },
      },
    });
    const elec = new THREE.Mesh(plane, this.elecMat);
    elec.renderOrder = 0; elec.frustumCulled = false;
    this.scene.add(elec);

    // —— 组织薄雾（切片本体与边缘的微光）——
    const hazeGeo = plane.clone();
    const hp = hazeGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < 4; i++) hp.setY(i, 0.085);
    const haze = new THREE.Mesh(hazeGeo, new THREE.RawShaderMaterial({
      ...common, side: THREE.DoubleSide, blending: add, vertexShader: PLANE_VERT, fragmentShader: HAZE_FRAG,
      uniforms: { uTint: { value: new THREE.Vector3(1.0, 0.86, 0.7) } },
    }));
    haze.renderOrder = 1; haze.frustumCulled = false;
    this.scene.add(haze);

    const shared = { uPxPerUnit: { value: 1 }, uFocus: { value: 3 }, uAperture: { value: 0 } };

    // —— 神经突 ——
    const nInst = L.m * SEG;
    const iA = new Float32Array(nInst * 3), iB = new Float32Array(nInst * 3), iT = new Float32Array(nInst * 2);
    const iEdge = new Float32Array(nInst), iKind = new Float32Array(nInst);
    const bez = (p0: number, c: number, p1: number, t: number) => (1 - t) * (1 - t) * p0 + 2 * (1 - t) * t * c + t * t * p1;
    for (let e = 0; e < L.m; e++) {
      const i = L.epre[e];
      for (let s = 0; s < SEG; s++) {
        const k = e * SEG + s, t0 = s / SEG, t1 = (s + 1) / SEG;
        for (let a = 0; a < 3; a++) {
          iA[k * 3 + a] = bez(L.pos[i * 3 + a], L.ectrl[e * 3 + a], L.eend[e * 3 + a], t0);
          iB[k * 3 + a] = bez(L.pos[i * 3 + a], L.ectrl[e * 3 + a], L.eend[e * 3 + a], t1);
        }
        iT[k * 2] = t0; iT[k * 2 + 1] = t1; iEdge[k] = e; iKind[k] = L.ekind[e];
      }
    }
    const seg = new THREE.InstancedBufferGeometry();
    seg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3));
    seg.setIndex([0, 1, 2, 0, 2, 3]);
    seg.setAttribute('iA', new THREE.InstancedBufferAttribute(iA, 3));
    seg.setAttribute('iB', new THREE.InstancedBufferAttribute(iB, 3));
    seg.setAttribute('iT', new THREE.InstancedBufferAttribute(iT, 2));
    seg.setAttribute('iEdge', new THREE.InstancedBufferAttribute(iEdge, 1));
    seg.setAttribute('iKind', new THREE.InstancedBufferAttribute(iKind, 1));
    seg.instanceCount = nInst;
    const ph = Math.ceil(L.m / PW);
    this.pulseData = new Float32Array(PW * ph * 4);
    this.pulseTex = new THREE.DataTexture(this.pulseData, PW, ph, THREE.RGBAFormat, THREE.FloatType);
    this.pulseTex.minFilter = this.pulseTex.magFilter = THREE.NearestFilter;
    this.pulseTex.needsUpdate = true;
    this.neurMat = new THREE.RawShaderMaterial({
      ...common, blending: add, vertexShader: NEURITE_VERT, fragmentShader: NEURITE_FRAG,
      uniforms: {
        ...shared, uRes: { value: new THREE.Vector2(1920, 1080) }, uWidth: { value: 0.0026 }, uPulse: { value: this.pulseTex },
        uRest: { value: new THREE.Vector3(0.05, 0.043, 0.036) }, uAmber: { value: new THREE.Vector3(...lin(PALETTE.amber)) },
      },
    });
    const neur = new THREE.Mesh(seg, this.neurMat);
    neur.renderOrder = 2; neur.frustumCulled = false;
    this.scene.add(neur);

    // —— 胞体 ——
    const quad = new THREE.InstancedBufferGeometry();
    quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    quad.setIndex([0, 1, 2, 0, 2, 3]);
    quad.setAttribute('iPos', new THREE.InstancedBufferAttribute(L.pos, 3));
    quad.setAttribute('iRad', new THREE.InstancedBufferAttribute(L.rad, 1));
    quad.setAttribute('iVar', new THREE.InstancedBufferAttribute(L.bright, 1));
    this.glowAttr = new THREE.InstancedBufferAttribute(new Float32Array(L.n), 1);
    this.glowAttr.setUsage(THREE.DynamicDrawUsage);
    quad.setAttribute('iGlow', this.glowAttr);
    quad.instanceCount = L.n;
    this.somaMat = new THREE.RawShaderMaterial({
      ...common, blending: add, vertexShader: SOMA_VERT, fragmentShader: SOMA_FRAG,
      uniforms: { ...shared, uRest: { value: new THREE.Vector3(0.36, 0.31, 0.25) }, uAmber: { value: new THREE.Vector3(...lin(PALETTE.amber)) } },
    });
    const soma = new THREE.Mesh(quad, this.somaMat);
    soma.renderOrder = 3; soma.frustumCulled = false;
    this.scene.add(soma);

    this.cellOf = new Int32Array(L.n);
    for (let i = 0; i < L.n; i++) {
      const col = Math.min(COLS - 1, Math.max(0, Math.floor(L.pos[i * 3] / PITCH + COLS / 2)));
      const row = Math.min(ROWS - 1, Math.max(0, Math.floor(L.pos[i * 3 + 2] / PITCH + ROWS / 2)));
      this.cellOf[i] = row * COLS + col;
    }
    this.camera.up.set(...DEFAULT_UP);
  }

  /** 只摆相机（及随相机变的着色器参数）。界面层的 project() 用的就是最近一次摆好的相机 */
  setCamera(cam: CamState, renderH: number, renderW: number): void {
    const c = this.camera;
    c.position.set(...cam.pos);
    c.up.set(...(cam.up ?? DEFAULT_UP)); // 每次都重设：上一遍渲染给过 up 的话，不能留到下一遍
    c.fov = cam.fov; c.aspect = renderW / renderH;
    c.lookAt(cam.tgt[0], cam.tgt[1], cam.tgt[2]);
    c.updateProjectionMatrix(); c.updateMatrixWorld(true);
    const focus = Math.hypot(cam.pos[0] - cam.tgt[0], cam.pos[1] - cam.tgt[1], cam.pos[2] - cam.tgt[2]);
    const pxPerUnit = renderH / 2 / Math.tan((cam.fov * Math.PI) / 360);
    for (const m of [this.somaMat, this.neurMat]) {
      m.uniforms.uPxPerUnit.value = pxPerUnit; m.uniforms.uFocus.value = focus; m.uniforms.uAperture.value = cam.aperture;
    }
    (this.neurMat.uniforms.uRes.value as THREE.Vector2).set(renderW, renderH);
  }

  update(f: WorldFrame, renderH: number, renderW: number): void {
    this.setCamera(f.cam, renderH, renderW);

    // 胞体亮度
    (this.glowAttr.array as Float32Array).set(f.glow);
    this.glowAttr.needsUpdate = true;

    // 电极“读到”放电：正下方 3×3 个电极步进变白（两级，量化）
    const sd = this.stateData; sd.fill(0);
    for (let i = 0; i < this.L.n; i++) {
      const g = f.glow[i];
      if (g < 0.5) continue;
      const lvl = g > 1.15 ? 255 : 120;
      const cell = this.cellOf[i], col = cell % COLS, row = (cell / COLS) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const x = col + dx, y = row + dy;
        if (x < 0 || y < 0 || x >= COLS || y >= ROWS) continue;
        const k = (y * COLS + x) * 4;
        if (sd[k] < lvl) sd[k] = lvl;
      }
    }
    this.stateTex.needsUpdate = true;

    // 神经突传递
    const pd = this.pulseData;
    for (let e = 0; e < this.L.m; e++) {
      if (this.L.ekind[e] === 1) { pd[e * 4] = 1; pd[e * 4 + 1] = Math.min(f.glow[this.L.epre[e]], 2); }
      else { pd[e * 4] = f.pulses[e * 2]; pd[e * 4 + 1] = f.pulses[e * 2 + 1]; }
    }
    this.pulseTex.needsUpdate = true;

    // 刺激
    const us = this.elecMat.uniforms.uStim.value as THREE.Vector4[];
    for (let i = 0; i < MAX_STIM; i++) {
      const s = f.stims[i];
      if (s) us[i].set(s.x / PITCH + COLS / 2, s.z / PITCH + ROWS / 2, s.age, s.amp);
      else us[i].set(0, 0, 0, 0);
    }
    this.elecMat.uniforms.uStimHold.value = f.stimHold;
    this.elecMat.uniforms.uRingMax.value = f.ringMax ?? 18;
    (this.elecMat.uniforms.uScan.value as THREE.Vector3).set(f.scan?.rows ?? 0, f.scan?.hold ?? 0, f.scan?.head ?? 0);
  }

  /** 世界坐标 → 舞台像素（1920×1080 参考系） */
  project = (x: number, y: number, z: number): [number, number] => {
    this.v.set(x, y, z).project(this.camera);
    return [(this.v.x * 0.5 + 0.5) * 1920, (1 - (this.v.y * 0.5 + 0.5)) * 1080];
  };

  /** 舞台像素 → 芯片平面上的点（交互用） */
  pick(sx: number, sy: number): [number, number] | null {
    const o = this.camera.position;
    this.v.set((sx / 1920) * 2 - 1, 1 - (sy / 1080) * 2, 0.5).unproject(this.camera).sub(o);
    if (this.v.y >= -1e-6) return null;
    const t = -o.y / this.v.y;
    return [o.x + this.v.x * t, o.z + this.v.z * t];
  }
}
