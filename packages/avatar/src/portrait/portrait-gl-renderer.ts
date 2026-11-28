import type { AvatarPortrait, PortraitLayer } from '@umbral/schema';
import type { LayerMix, PortraitRig } from './portrait-brain';
import type { PortraitRenderer, PortraitView } from './portrait-renderer';

const MESH_COLUMNS = 24;
const MESH_ROWS = 28;
const MESH_OVERSCAN = 1.08;
const NECK_BAND = 0.09;
const JAW_RADIUS_X = 0.9;
const DEGREES = Math.PI / 180;

const VERTEX_SHADER = `#version 300 es
precision highp float;
in vec2 aPosition;
uniform vec2 uFrame;
uniform vec2 uNeck;
uniform float uBand;
uniform vec4 uHead;
uniform vec3 uJaw;
uniform vec2 uJawRadius;
uniform vec4 uBody;
uniform vec2 uView;
out vec2 vFrame;

vec2 rotate(vec2 point, float angle) {
  float c = cos(angle);
  float s = sin(angle);
  return vec2(c * point.x - s * point.y, s * point.x + c * point.y);
}

void main() {
  vFrame = aPosition;
  vec2 p = aPosition;

  vec2 jawOffset = (p - uJaw.xy) / uJawRadius;
  float jaw = smoothstep(-0.3, 0.35, jawOffset.y) * (1.0 - smoothstep(0.55, 1.0, length(jawOffset)));
  p.y += uJaw.z * jaw;

  float head = 1.0 - smoothstep(uNeck.y - uBand, uNeck.y + uBand, aPosition.y);
  p = uNeck + rotate((p - uNeck) * mix(1.0, uHead.w, head), uHead.x * head) + uHead.yz * head;

  float center = uFrame.x * 0.5;
  p.x = center + (p.x - center) * (1.0 + uBody.w * (1.0 - head));
  vec2 foot = vec2(center, uFrame.y);
  p = foot + (p - foot) * vec2(uBody.y, uBody.y * uBody.z);
  vec2 pivot = vec2(center, uFrame.y * 1.35);
  p = pivot + rotate(p - pivot, uBody.x);

  vec2 focus = vec2(center, uView.y);
  p = focus + (p - focus) * uView.x;
  vec2 clip = p / uFrame * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;
in vec2 vFrame;
uniform sampler2D uSheet;
uniform vec2 uSheetSize;
uniform float uFrameSize;
uniform vec4 uEyesRect;
uniform vec4 uEyesFrom;
uniform vec4 uEyesTo;
uniform vec4 uMouthRect;
uniform vec4 uMouthFrom;
uniform vec4 uMouthTo;
out vec4 outColor;

vec4 sheet(vec2 point) {
  return texture(uSheet, point / uSheetSize);
}

vec4 layer(vec2 point, vec4 rect, vec4 variant) {
  if (variant.z < 0.5) return vec4(0.0);
  vec2 local = point - rect.xy;
  if (local.x < 0.0 || local.y < 0.0 || local.x > rect.z || local.y > rect.w) return vec4(0.0);
  return sheet(variant.xy + clamp(local, vec2(0.5), rect.zw - 0.5));
}

vec4 over(vec4 top, vec4 bottom) {
  return top + bottom * (1.0 - top.a);
}

void main() {
  if (vFrame.x < 0.0 || vFrame.x > uFrameSize) {
    outColor = vec4(0.0);
    return;
  }
  vec2 point = vec2(clamp(vFrame.x, 0.5, uFrameSize - 0.5), clamp(vFrame.y, 0.5, uFrameSize - 0.5));
  vec4 color = sheet(point);
  vec4 eyes = mix(layer(point, uEyesRect, uEyesFrom), layer(point, uEyesRect, uEyesTo), uEyesTo.w);
  color = over(eyes, color);
  vec4 mouth = mix(layer(point, uMouthRect, uMouthFrom), layer(point, uMouthRect, uMouthTo), uMouthTo.w);
  outColor = over(mouth, color);
}`;

type Uniforms = Record<
  | 'frame'
  | 'neck'
  | 'band'
  | 'head'
  | 'jaw'
  | 'jawRadius'
  | 'body'
  | 'view'
  | 'sheet'
  | 'sheetSize'
  | 'frameSize'
  | 'eyesRect'
  | 'eyesFrom'
  | 'eyesTo'
  | 'mouthRect'
  | 'mouthFrom'
  | 'mouthTo',
  WebGLUniformLocation | null
>;

type Resources = {
  program: WebGLProgram;
  vertexArray: WebGLVertexArrayObject;
  positions: WebGLBuffer;
  indices: WebGLBuffer;
  texture: WebGLTexture;
  indexCount: number;
  uniforms: Uniforms;
};

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Could not create a shader');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) ?? 'unknown error';
    gl.deleteShader(shader);
    throw new Error(`Portrait shader failed to compile: ${log}`);
  }
  return shader;
}

function link(gl: WebGL2RenderingContext): WebGLProgram {
  const program = gl.createProgram();
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program) ?? 'unknown error';
    gl.deleteProgram(program);
    throw new Error(`Portrait shader failed to link: ${log}`);
  }
  return program;
}

function meshGrid(size: number): { positions: Float32Array; indices: Uint16Array } {
  const positions = new Float32Array((MESH_COLUMNS + 1) * (MESH_ROWS + 1) * 2);
  const height = size * MESH_OVERSCAN;
  let cursor = 0;
  for (let row = 0; row <= MESH_ROWS; row++) {
    for (let column = 0; column <= MESH_COLUMNS; column++) {
      positions[cursor++] = (column / MESH_COLUMNS) * size;
      positions[cursor++] = (row / MESH_ROWS) * height;
    }
  }
  const indices = new Uint16Array(MESH_COLUMNS * MESH_ROWS * 6);
  cursor = 0;
  for (let row = 0; row < MESH_ROWS; row++) {
    for (let column = 0; column < MESH_COLUMNS; column++) {
      const topLeft = row * (MESH_COLUMNS + 1) + column;
      const bottomLeft = topLeft + MESH_COLUMNS + 1;
      indices.set(
        [topLeft, bottomLeft, topLeft + 1, topLeft + 1, bottomLeft, bottomLeft + 1],
        cursor,
      );
      cursor += 6;
    }
  }
  return { positions, indices };
}

export function createGlRenderer(
  canvas: HTMLCanvasElement,
  portrait: AvatarPortrait,
  image: HTMLImageElement,
): PortraitRenderer | null {
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    premultipliedAlpha: true,
    antialias: true,
    powerPreference: 'low-power',
  });
  if (!gl) return null;
  const context = gl;
  let resources: Resources | null = null;
  let lost = false;

  function build(): Resources {
    const program = link(context);
    const mesh = meshGrid(portrait.frameSize);
    const vertexArray = context.createVertexArray();
    const positions = context.createBuffer();
    const indices = context.createBuffer();
    context.bindVertexArray(vertexArray);
    context.bindBuffer(context.ARRAY_BUFFER, positions);
    context.bufferData(context.ARRAY_BUFFER, mesh.positions, context.STATIC_DRAW);
    const location = context.getAttribLocation(program, 'aPosition');
    context.enableVertexAttribArray(location);
    context.vertexAttribPointer(location, 2, context.FLOAT, false, 0, 0);
    context.bindBuffer(context.ELEMENT_ARRAY_BUFFER, indices);
    context.bufferData(context.ELEMENT_ARRAY_BUFFER, mesh.indices, context.STATIC_DRAW);
    context.bindVertexArray(null);

    const texture = context.createTexture();
    context.bindTexture(context.TEXTURE_2D, texture);
    context.pixelStorei(context.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    context.texImage2D(
      context.TEXTURE_2D,
      0,
      context.RGBA,
      context.RGBA,
      context.UNSIGNED_BYTE,
      image,
    );
    context.texParameteri(context.TEXTURE_2D, context.TEXTURE_MIN_FILTER, context.LINEAR);
    context.texParameteri(context.TEXTURE_2D, context.TEXTURE_MAG_FILTER, context.LINEAR);
    context.texParameteri(context.TEXTURE_2D, context.TEXTURE_WRAP_S, context.CLAMP_TO_EDGE);
    context.texParameteri(context.TEXTURE_2D, context.TEXTURE_WRAP_T, context.CLAMP_TO_EDGE);

    const at = (name: string): WebGLUniformLocation | null =>
      context.getUniformLocation(program, name);
    const uniforms: Uniforms = {
      frame: at('uFrame'),
      neck: at('uNeck'),
      band: at('uBand'),
      head: at('uHead'),
      jaw: at('uJaw'),
      jawRadius: at('uJawRadius'),
      body: at('uBody'),
      view: at('uView'),
      sheet: at('uSheet'),
      sheetSize: at('uSheetSize'),
      frameSize: at('uFrameSize'),
      eyesRect: at('uEyesRect'),
      eyesFrom: at('uEyesFrom'),
      eyesTo: at('uEyesTo'),
      mouthRect: at('uMouthRect'),
      mouthFrom: at('uMouthFrom'),
      mouthTo: at('uMouthTo'),
    };

    const size = portrait.frameSize;
    const mouth = portrait.mouth;
    context.useProgram(program);
    context.uniform2f(uniforms.frame, size, size);
    context.uniform2f(uniforms.neck, portrait.neck.x, portrait.neck.y);
    context.uniform1f(uniforms.band, size * NECK_BAND);
    context.uniform2f(
      uniforms.jawRadius,
      mouth.width * JAW_RADIUS_X,
      Math.max(8, portrait.neck.y - (mouth.y + mouth.height / 2)),
    );
    context.uniform1i(uniforms.sheet, 0);
    context.uniform2f(uniforms.sheetSize, portrait.sheetWidth, portrait.sheetHeight);
    context.uniform1f(uniforms.frameSize, size);
    setRect(uniforms.eyesRect, portrait.eyes);
    setRect(uniforms.mouthRect, mouth);
    return {
      program,
      vertexArray,
      positions,
      indices,
      texture,
      indexCount: mesh.indices.length,
      uniforms,
    };
  }

  function setRect(location: WebGLUniformLocation | null, layer: PortraitLayer): void {
    context.uniform4f(location, layer.x, layer.y, layer.width, layer.height);
  }

  function setVariant(
    location: WebGLUniformLocation | null,
    layer: PortraitLayer,
    index: number | null,
    mix: number,
  ): void {
    const variant = index === null ? undefined : layer.variants[index];
    if (!variant) context.uniform4f(location, 0, 0, 0, mix);
    else context.uniform4f(location, variant.x, variant.y, 1, mix);
  }

  function setLayer(
    from: WebGLUniformLocation | null,
    to: WebGLUniformLocation | null,
    layer: PortraitLayer,
    state: LayerMix,
  ): void {
    setVariant(from, layer, state.from, 0);
    setVariant(to, layer, state.to, state.mix);
  }

  function release(): void {
    if (!resources) return;
    context.deleteProgram(resources.program);
    context.deleteVertexArray(resources.vertexArray);
    context.deleteBuffer(resources.positions);
    context.deleteBuffer(resources.indices);
    context.deleteTexture(resources.texture);
    resources = null;
  }

  const onLost = (event: Event): void => {
    event.preventDefault();
    lost = true;
    resources = null;
  };
  const onRestored = (): void => {
    lost = false;
    resources = build();
  };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);

  try {
    resources = build();
  } catch (error) {
    canvas.removeEventListener('webglcontextlost', onLost);
    canvas.removeEventListener('webglcontextrestored', onRestored);
    throw error;
  }

  return {
    kind: 'webgl',
    draw(rig: PortraitRig, view: PortraitView): void {
      if (lost || !resources) return;
      const { uniforms } = resources;
      context.viewport(0, 0, canvas.width, canvas.height);
      context.clearColor(0, 0, 0, 0);
      context.clear(context.COLOR_BUFFER_BIT);
      context.enable(context.BLEND);
      context.blendFunc(context.ONE, context.ONE_MINUS_SRC_ALPHA);
      context.useProgram(resources.program);
      context.activeTexture(context.TEXTURE0);
      context.bindTexture(context.TEXTURE_2D, resources.texture);

      const mouth = portrait.mouth;
      context.uniform4f(
        uniforms.head,
        rig.headAngle * DEGREES,
        rig.headX,
        rig.headY,
        rig.headScale,
      );
      context.uniform3f(
        uniforms.jaw,
        mouth.x + mouth.width / 2,
        mouth.y + mouth.height * 0.35,
        rig.jaw,
      );
      context.uniform4f(uniforms.body, rig.bodyAngle * DEGREES, rig.grow, rig.stretch, rig.breath);
      context.uniform2f(uniforms.view, view.zoom, view.focusY * portrait.frameSize);
      setLayer(uniforms.eyesFrom, uniforms.eyesTo, portrait.eyes, rig.eyes);
      setLayer(uniforms.mouthFrom, uniforms.mouthTo, mouth, rig.mouth);

      context.bindVertexArray(resources.vertexArray);
      context.drawElements(context.TRIANGLES, resources.indexCount, context.UNSIGNED_SHORT, 0);
      context.bindVertexArray(null);
    },
    dispose(): void {
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      if (!lost) release();
      context.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
