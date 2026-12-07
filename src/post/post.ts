// 后期：半浮点场景 → 泛光（双重滤波金字塔）→ 终端合成（色调映射、sRGB、颗粒、抖动）。
import * as THREE from 'three';
import { ShaderChunk } from 'three';
import { PALETTE, lin } from '../core/color.ts';

const VERT = /* glsl */ `
in vec3 position; out vec2 vUv;
void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;
const DOWN = /* glsl */ `
precision highp float; in vec2 vUv; out vec4 o;
uniform sampler2D uTex; uniform vec2 uTexel; uniform float uPrefilter;
vec3 pre(vec3 c){
  if (uPrefilter < 0.5) return c;
  float l = max(c.r, max(c.g, c.b));
  float k = smoothstep(0.75, 1.5, l);        // 只有够亮的才泛光：界面白与“读到”的电极都不发光
  return c * k;
}
void main(){
  vec3 s = pre(texture(uTex, vUv).rgb) * 4.0;
  s += pre(texture(uTex, vUv + uTexel * vec2(-1.0, -1.0)).rgb);
  s += pre(texture(uTex, vUv + uTexel * vec2( 1.0, -1.0)).rgb);
  s += pre(texture(uTex, vUv + uTexel * vec2(-1.0,  1.0)).rgb);
  s += pre(texture(uTex, vUv + uTexel * vec2( 1.0,  1.0)).rgb);
  o = vec4(s / 8.0, 1.0);
}
`;
const UP = /* glsl */ `
precision highp float; in vec2 vUv; out vec4 o;
uniform sampler2D uTex, uAdd; uniform vec2 uTexel; uniform float uAddK;
void main(){
  vec2 h = uTexel * 0.5;
  vec3 s = texture(uTex, vUv + vec2(-h.x * 2.0, 0.0)).rgb + texture(uTex, vUv + vec2(h.x * 2.0, 0.0)).rgb
         + texture(uTex, vUv + vec2(0.0, h.y * 2.0)).rgb + texture(uTex, vUv + vec2(0.0, -h.y * 2.0)).rgb;
  s += 2.0 * (texture(uTex, vUv + vec2(-h.x, h.y)).rgb + texture(uTex, vUv + vec2(h.x, h.y)).rgb
            + texture(uTex, vUv + vec2(h.x, -h.y)).rgb + texture(uTex, vUv + vec2(-h.x, -h.y)).rgb);
  o = vec4(s / 12.0 + texture(uAdd, vUv).rgb * uAddK, 1.0);
}
`;
const FINAL = /* glsl */ `
precision highp float; in vec2 vUv; out vec4 o;
#define saturate( a ) clamp( a, 0.0, 1.0 )
${ShaderChunk.tonemapping_pars_fragment}
uniform sampler2D uScene, uBloom;
uniform float uBloomK, uGain, uGrain, uFrame, uVignette, uFade;
uniform vec3 uVoid;
uniform int uTM;
uniform vec2 uRes;
float h13(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
// 自定色调映射：暗部与中间调原样通过（调色板不走样），只在高光处做保色相的肩部压缩。
vec3 shoulder(vec3 c){
  const float start = 0.76; const float desat = 0.15;
  float peak = max(c.r, max(c.g, c.b));
  if (peak < start) return c;
  float d = 1.0 - start;
  float np = 1.0 - d * d / (peak + d - start);
  c *= np / peak;
  float g = 1.0 - 1.0 / (desat * (peak - np) + 1.0);
  return mix(c, vec3(np), g);
}
vec3 oetf(vec3 c){ return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
void main(){
  vec3 c = texture(uScene, vUv).rgb + texture(uBloom, vUv).rgb * uBloomK;
  vec2 q = vUv - 0.5; q.x *= uRes.x / uRes.y;
  c *= uGain * (1.0 - uVignette * smoothstep(0.35, 1.05, length(q)));
  if (uTM == 0) c = shoulder(c);
  else if (uTM == 1) c = NeutralToneMapping(c);
  else c = AgXToneMapping(c);
  c = mix(uVoid, c, uFade);                  // 镜头淡入淡出：淡到背景色，不是淡到纯黑
  c = oetf(saturate(c));
  vec2 px = floor(vUv * uRes);
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float gr = h13(vec3(px, uFrame)) + h13(vec3(px + 17.0, uFrame + 3.0)) - 1.0;   // 三角分布
  c += gr * uGrain * uFade * (0.35 + 0.65 * smoothstep(0.0, 0.5, lum));                   // 颗粒：按帧号哈希，可复现
  c += (h13(vec3(px + 5.0, uFrame + 11.0)) + h13(vec3(px + 29.0, uFrame + 7.0)) - 1.0) / 255.0; // 抖动防色带
  o = vec4(c, 1.0);
}
`;

const LEVELS = 6;

export interface PostOpts { frame: number; gain: number; tm: number; grain: number; bloom: number; vignette: number; fade?: number }

export class Post {
  scene: THREE.WebGLRenderTarget;
  private down: THREE.WebGLRenderTarget[] = [];
  private up: THREE.WebGLRenderTarget[] = [];
  private quadScene = new THREE.Scene();
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private mesh: THREE.Mesh;
  private mDown: THREE.RawShaderMaterial; private mUp: THREE.RawShaderMaterial; private mFinal: THREE.RawShaderMaterial;
  private renderer: THREE.WebGLRenderer;
  private w: number; private h: number;

  constructor(renderer: THREE.WebGLRenderer, w: number, h: number) {
    this.renderer = renderer; this.w = w; this.h = h;
    const mk = (W: number, H: number) => {
      const rt = new THREE.WebGLRenderTarget(Math.max(1, W), Math.max(1, H), { type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
      rt.texture.colorSpace = THREE.NoColorSpace; rt.texture.generateMipmaps = false;
      return rt;
    };
    this.scene = mk(w, h);
    for (let i = 0; i < LEVELS; i++) { const W = w >> (i + 1), H = h >> (i + 1); this.down.push(mk(W, H)); this.up.push(mk(W, H)); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const base = { glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, vertexShader: VERT } as const;
    this.mDown = new THREE.RawShaderMaterial({ ...base, fragmentShader: DOWN, uniforms: { uTex: { value: null }, uTexel: { value: new THREE.Vector2() }, uPrefilter: { value: 0 } } });
    this.mUp = new THREE.RawShaderMaterial({ ...base, fragmentShader: UP, uniforms: { uTex: { value: null }, uAdd: { value: null }, uTexel: { value: new THREE.Vector2() }, uAddK: { value: 1 } } });
    this.mFinal = new THREE.RawShaderMaterial({
      ...base, fragmentShader: FINAL,
      uniforms: {
        uScene: { value: null }, uBloom: { value: null }, uBloomK: { value: 1 }, uGain: { value: 1 }, uGrain: { value: 0.02 }, uFrame: { value: 0 },
        uVignette: { value: 0.3 }, uFade: { value: 1 }, uVoid: { value: new THREE.Vector3(...lin(PALETTE.void)) }, uTM: { value: 0 }, uRes: { value: new THREE.Vector2(w, h) }, toneMappingExposure: { value: 1 },
      },
    });
    this.mesh = new THREE.Mesh(geo, this.mDown);
    this.mesh.frustumCulled = false;
    this.quadScene.add(this.mesh);
  }

  /** 释放全部渲染目标和材质（窗口改尺寸时旧的一套要丢掉） */
  dispose(): void {
    for (const rt of [this.scene, ...this.down, ...this.up]) rt.dispose();
    this.mesh.geometry.dispose(); this.mDown.dispose(); this.mUp.dispose(); this.mFinal.dispose();
  }

  private pass(mat: THREE.RawShaderMaterial, target: THREE.WebGLRenderTarget | null): void {
    this.mesh.material = mat;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quadScene, this.quadCam);
  }

  /** 把已画进 this.scene 的画面做完后期，输出到画布的 (0, y0, w, h) 区域 */
  render(o: PostOpts, y0: number): void {
    const r = this.renderer;
    let src: THREE.WebGLRenderTarget = this.scene;
    for (let i = 0; i < LEVELS; i++) {
      this.mDown.uniforms.uTex.value = src.texture;
      (this.mDown.uniforms.uTexel.value as THREE.Vector2).set(1 / src.width, 1 / src.height);
      this.mDown.uniforms.uPrefilter.value = i === 0 ? 1 : 0;
      this.pass(this.mDown, this.down[i]);
      src = this.down[i];
    }
    let acc: THREE.WebGLRenderTarget = this.down[LEVELS - 1];
    for (let i = LEVELS - 2; i >= 0; i--) {
      this.mUp.uniforms.uTex.value = acc.texture;
      this.mUp.uniforms.uAdd.value = this.down[i].texture;
      (this.mUp.uniforms.uTexel.value as THREE.Vector2).set(1 / acc.width, 1 / acc.height);
      this.pass(this.mUp, this.up[i]);
      acc = this.up[i];
    }
    const u = this.mFinal.uniforms;
    u.uScene.value = this.scene.texture; u.uBloom.value = acc.texture;
    u.uBloomK.value = o.bloom / LEVELS; u.uGain.value = o.gain; u.uGrain.value = o.grain; u.uFrame.value = o.frame % 4096;
    u.uTM.value = o.tm; u.uVignette.value = o.vignette; u.uFade.value = o.fade ?? 1;
    r.setRenderTarget(null);
    r.setViewport(0, y0, this.w, this.h);
    this.mesh.material = this.mFinal;
    r.render(this.quadScene, this.quadCam);
  }
}
