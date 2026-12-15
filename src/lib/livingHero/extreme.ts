/**
 * Living Hero — extreme light/depth layer.
 *
 * Typed production port of experiments/client-acceptance-01/hero/extreme.js
 * (client acceptance, 2026-12-15). Same shader, dust field and fallback; only
 * the prototype globals were removed. The layer paints above the approved hero
 * painting, is pointer-transparent, and renders only while the storefront
 * motion layer marks the document live.
 */

import type { RigPart } from './rigAtlas';

export interface ExtremeFrame {
  t: number;
  dt: number;
  night: boolean;
  heroW: number;
  heroH: number;
  artW: number;
  artH: number;
  artX: number;
  artY: number;
  aim: { x: number; y: number };
  react: boolean;
  scroll: number;
  rig: RigPart | null;
}

export interface ExtremeLayer {
  render: (frame: ExtremeFrame) => void;
  clear: () => void;
}

const clamp = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value));
const fract = (value: number): number => value - Math.floor(value);
const gaussian = (x: number, y: number): number => Math.exp(-(x * x + y * y));

const VERTEX = 'attribute vec2 position;void main(){gl_Position=vec4(position,0.,1.);}';

const FRAGMENT = `
  precision mediump float;
  uniform vec2 size, focus, source, impulse;
  uniform float time, night, strength, pulse;
  float hash(vec2 p){
    p=fract(p*vec2(123.34,421.97));p+=dot(p,p+19.19);return fract(p.x*p.y);
  }
  float noise(vec2 v){
    vec2 i=floor(v),f=fract(v);f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
  }
  float field(vec2 v){
    return noise(v)*.54+noise(v*2.03+7.3)*.28+noise(v*4.09-3.2)*.13+noise(v*8.2+1.9)*.05;
  }
  void main(){
    vec2 uv=vec2(gl_FragCoord.x,size.y-gl_FragCoord.y)/size;
    float t=time*.28;
    vec2 d=uv-focus;
    vec2 anchor=mix(vec2(.82,.10),vec2(.95,.38),night)+vec2(sin(t*.93)*.045,cos(t*.71)*.12);
    vec2 fromLight=uv-anchor;
    vec2 f=uv*vec2(4.8,3.5);
    vec2 warp=vec2(field(f+vec2(t*.43,t*.7)),field(f+vec2(5.-t*.56,11.+t*.42)))-.5;
    vec2 shift=vec2(sin(t+uv.y*5.)*.13,cos(t*.81+uv.x*6.)*.1);
    float volume=field(f+warp*1.9+shift+vec2(-t*.52,t*.26));
    float angle=atan(fromLight.y,fromLight.x);
    float rays=(.55+.45*sin(angle*18.+warp.x*5.+t*.9))*(.52+.48*sin(angle*7.-t*1.24));
    float diagonal=uv.y-(.24+uv.x*mix(.38,-.34,night))+.12*warp.x+.084*sin(t*1.27);
    float beam=exp(-abs(diagonal)*9.)*(.42+.58*rays)*(.49+.98*volume);
    float pool=exp(-dot(fromLight*vec2(2.8,2.4),fromLight*vec2(2.8,2.4)));
    float rim=exp(-abs(length(d*vec2(1.3,1.))-.30)*18.);
    float veil=smoothstep(.27,.76,volume)*(.48+.52*sin(t*.71+uv.y*2.4));
    float wander=exp(-length((uv-source)*vec2(4.,3.)));
    float touch=exp(-length((uv-impulse)*vec2(5.4,3.6)))*pulse;
    float left=smoothstep(.31,.58,uv.x);
    float bottom=1.-smoothstep(.83,1.03,uv.y);
    float shield=1.-.70*exp(-dot(d*vec2(5.2,3.6),d*vec2(5.2,3.6)));
    float alpha=(beam*.44+pool*.183+veil*.23+rim*.073+wander*.14+touch*.27)*left*bottom*shield*strength;
    vec3 warm=mix(vec3(1.,.78,.48),vec3(1.,.52,.20),night);
    vec3 hot=mix(vec3(1.,.93,.72),vec3(1.,.78,.44),night);
    gl_FragColor=vec4(mix(warm,hot,.32+.52*beam),clamp(alpha,0.,.56));
  }
`;

type UniformName = 'size' | 'time' | 'focus' | 'source' | 'impulse' | 'night' | 'strength' | 'pulse';

interface Shader {
  gl: WebGLRenderingContext;
  uniform: Record<UniformName, WebGLUniformLocation | null>;
}

function makeShader(canvas: HTMLCanvasElement): Shader | null {
  const gl = canvas.getContext('webgl', {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
    preserveDrawingBuffer: false,
  });
  if (!gl) return null;

  const compile = (type: number, source: string): WebGLShader | null => {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  };

  const vs = compile(gl.VERTEX_SHADER, VERTEX);
  const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT);
  if (!vs || !fs) return null;
  const program = gl.createProgram();
  if (!program) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  gl.useProgram(program);

  const geometry = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, geometry);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, 'position');
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  const names: UniformName[] = [
    'size',
    'time',
    'focus',
    'source',
    'impulse',
    'night',
    'strength',
    'pulse',
  ];
  const uniform = Object.fromEntries(
    names.map((name) => [name, gl.getUniformLocation(program, name)]),
  ) as Record<UniformName, WebGLUniformLocation | null>;
  return { gl, uniform };
}

function element(kind: 'light' | 'depth'): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.className = `ha-extreme ha-extreme-${kind}`;
  canvas.setAttribute('aria-hidden', 'true');
  return canvas;
}

/**
 * Creates the extreme layer inside the given hero element and returns its
 * handle. The caller owns the hero element and removes the canvases with it.
 */
export function createNongKatiExtreme(hero: HTMLElement): ExtremeLayer {
  const light = element('light');
  const depth = element('depth');
  hero.append(light, depth);

  let shader: Shader | null = null;
  let attempted = false;
  let lost = false;
  const ctx = depth.getContext('2d', { alpha: true });
  let width = 1;
  let height = 1;
  let priorWidth = 0;
  let priorHeight = 0;
  let visible = false;
  let frames = 0;
  let time = 0;
  let started: number | null = null;

  const cursor = { x: 0.74, y: 0.42 };
  const lastImpulse = { x: 0.72, y: 0.44 };
  let hit = -10;

  const dust = Array.from({ length: 114 }, (_, i) => ({
    x: 0.43 + fract(i * 0.6180339) * 0.54,
    y: fract(i * 0.3456197),
    z: fract(i * 0.4172319),
    phase: i * 1.71,
    signature: i,
  }));

  light.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    lost = true;
  });
  light.addEventListener('webglcontextrestored', () => {
    shader = null;
    attempted = false;
    lost = false;
  });

  function resize(w: number, h: number): void {
    if (w === width && h === height && priorWidth) return;
    width = w;
    height = h;
    priorWidth = w;
    priorHeight = h;
    const scale = Math.min(0.82, 680 / Math.max(1, w));
    light.width = Math.max(1, Math.round(w * scale));
    light.height = Math.max(1, Math.round(h * scale));
    const s = Math.min(0.96, 1060 / Math.max(1, w));
    depth.width = Math.max(1, Math.round(w * s));
    depth.height = Math.max(1, Math.round(h * s));
    ctx?.setTransform(depth.width / w, 0, 0, depth.height / h, 0, 0);
  }

  function clear(): void {
    if (!visible) return;
    visible = false;
    started = null;
    ctx?.clearRect(0, 0, priorWidth, priorHeight);
    if (shader && !lost) {
      shader.gl.clearColor(0, 0, 0, 0);
      shader.gl.clear(shader.gl.COLOR_BUFFER_BIT);
    }
  }

  const wrap = (x: number, min: number, max: number): number =>
    min + fract((x - min) / (max - min)) * (max - min);

  function render(frame: ExtremeFrame): void {
    const { t, dt, night, heroW, heroH, artW, artH, artX, artY, aim, react, scroll, rig } = frame;
    if (!ctx) return;
    resize(heroW, heroH);
    const f = rig ? rig.head : [0.62, 0.21, 0.22, 0.3];
    const face: [number, number] = [
      (artX + (f[0]! + f[2]! * 0.5) * artW) / width,
      (artY + (f[1]! + f[3]! * 0.45) * artH) / height,
    ];
    const targetX = clamp((artX + artW * aim.x) / width, 0.4, 1);
    const targetY = clamp((artY + artH * aim.y) / height, 0, 1);
    cursor.x += (targetX - cursor.x) * 0.13;
    cursor.y += (targetY - cursor.y) * 0.13;
    if (react) {
      hit = t;
      lastImpulse.x = cursor.x;
      lastImpulse.y = cursor.y;
    }
    if (started === null) {
      started = t;
      time = t;
    }
    time += dt;
    const fade = clamp((t - started) * 2, 0, 1);
    const pulse = Math.exp(-Math.max(0, t - hit) * 1.7);
    visible = true;
    frames += 1;
    if (!attempted && !lost) {
      attempted = true;
      shader = makeShader(light);
    }
    if (shader && !lost) {
      const { gl, uniform: u } = shader;
      gl.viewport(0, 0, light.width, light.height);
      if (u.size) gl.uniform2f(u.size, light.width, light.height);
      if (u.time) gl.uniform1f(u.time, time);
      if (u.night) gl.uniform1f(u.night, night ? 1 : 0);
      if (u.strength) gl.uniform1f(u.strength, fade);
      if (u.pulse) gl.uniform1f(u.pulse, pulse);
      if (u.focus) gl.uniform2f(u.focus, face[0], face[1]);
      if (u.source) gl.uniform2f(u.source, cursor.x, cursor.y);
      if (u.impulse) gl.uniform2f(u.impulse, lastImpulse.x, lastImpulse.y);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    ctx.clearRect(0, 0, width, height);
    ctx.globalCompositeOperation = 'screen';
    if (!shader || lost) {
      const posX = width * (0.78 + Math.sin(t * 0.6) * 0.105);
      const posY = height * (0.29 + Math.cos(t * 0.44) * 0.2);
      const grad = ctx.createRadialGradient(posX, posY, 0, posX, posY, width * 0.29);
      grad.addColorStop(0, night ? '#f7a55e77' : '#ffd78977');
      grad.addColorStop(1, '#ffd48e00');
      ctx.fillStyle = grad;
      ctx.globalAlpha = fade;
      ctx.fillRect(width * 0.37, 0, width * 0.63, height);
    }
    for (const p of dust) {
      const near = p.z > 0.73;
      const motion = (0.4 + p.z) * (night ? 1 : 1.28);
      const scrollPush = (clamp(scroll, -55, 55) * 0.00019 * p.z);
      const x = wrap(
        p.x + 0.055 * Math.sin(t * 0.55 * motion + p.phase) + 0.029 * Math.sin(t * 1.19 + p.y * 11) + scrollPush,
        0.36,
        1.01,
      );
      const y = wrap(
        p.y - t * (night ? 0.02 : 0.012) * motion + 0.034 * Math.cos(t * 0.66 + p.phase),
        -0.04,
        1.02,
      );
      const px = x * width;
      const py = y * height;
      const faceMask = gaussian((x - face[0]) * 9, (y - face[1]) * 6);
      if (!near && faceMask > 0.48) continue;
      const force = gaussian((x - cursor.x) * 9, (y - cursor.y) * 7);
      const lightNear = gaussian((x - (0.86 + 0.08 * Math.sin(t * 0.42))) * 3.9, (y - 0.32) * 2.5);
      const alpha =
        fade *
        (0.24 + lightNear * 0.76) *
        (0.35 + 0.65 * Math.sin(t * 0.64 + p.phase) ** 2) *
        (near ? 0.52 : 0.72) *
        (1 - faceMask * 0.77);
      const radius = near ? (2.6 + p.z * 6.4) * (width < 650 ? 0.75 : 1) : 0.65 + p.z * 2.5;
      const qx = px + (x - cursor.x) * force * (55 + pulse * 90);
      const qy = py + (y - cursor.y) * force * (32 + pulse * 50);
      ctx.globalAlpha = alpha;
      if (near) {
        const glow = ctx.createRadialGradient(qx, qy, 0, qx, qy, radius * 2.4);
        glow.addColorStop(0, night ? '#ffcc88b0' : '#fff2d9be');
        glow.addColorStop(0.31, night ? '#ffc77457' : '#ffdaa35b');
        glow.addColorStop(1, '#ffcc6600');
        ctx.fillStyle = glow;
        ctx.fillRect(qx - radius * 2.4, qy - radius * 2.4, radius * 4.8, radius * 4.8);
      } else {
        ctx.fillStyle = night
          ? p.signature % 4
            ? '#ffe4ad'
            : '#ffaf58'
          : p.signature % 4
            ? '#fff5cd'
            : '#ffc278';
        ctx.beginPath();
        ctx.ellipse(
          qx,
          qy,
          radius * (night ? 0.91 : 1.7),
          radius * 0.6,
          night ? -0.4 : t * 0.7 + p.phase,
          0,
          Math.PI * 2,
        );
        ctx.fill();
        if (night && p.signature % 13 === 0) {
          ctx.strokeStyle = '#ffda9f';
          ctx.lineWidth = 0.62;
          ctx.beginPath();
          ctx.moveTo(qx - 2.4, qy + 1.1);
          ctx.quadraticCurveTo(qx - 7, qy + 3, qx - 13, qy + 0.8);
          ctx.stroke();
        }
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  return { render, clear };
}
