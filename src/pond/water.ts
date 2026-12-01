import { Filter, GlProgram } from 'pixi.js';

const MAX = 8;

// Standard PixiJS v8 filter vertex shader (from the official filters guide)
const vertex = `
in vec2 aPosition;
out vec2 vTextureCoord;

uniform highp vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;

void main(void) {
  vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
  position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
  position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
  gl_Position = vec4(position, 0.0, 1.0);
  vTextureCoord = aPosition * (uOutputFrame.zw * uInputSize.zw);
}
`;

const fragment = `
in vec2 vTextureCoord;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform highp vec4 uInputSize;
uniform highp vec4 uInputClamp;
uniform float uTime;
uniform vec4 uRipples[${MAX}];   // x, y, age in seconds, strength

void main(void) {
  vec2 px = vTextureCoord * uInputSize.xy;

  // Gentle always-on water movement, in pixels
  vec2 offset = vec2(
    sin(px.y * 0.025 + uTime * 1.2),
    cos(px.x * 0.020 + uTime * 1.0)
  ) * 2.5;
  float light = 0.0;

  // Expanding rings from clicks and food
  for (int i = 0; i < ${MAX}; i++) {
    vec4 r = uRipples[i];
    if (r.w <= 0.0) continue;
    vec2 d = px - r.xy;
    float dist = length(d);
    float band = dist - r.z * 180.0;             // ring radius grows
    float fade = exp(-abs(band) / 25.0) * max(0.0, 1.0 - r.z / 2.0) * r.w;
    float wave = sin(band * 0.15) * fade;
    offset += (d / max(dist, 1.0)) * wave * 10.0;
    light += wave * 0.08;
  }

  vec2 uv = clamp(vTextureCoord + offset * uInputSize.zw,
                  uInputClamp.xy, uInputClamp.zw);
  vec4 color = texture(uTexture, uv);
  // Pale jade haze: color to mix in, then strength (0 = none)
  color.rgb = mix(color.rgb, vec3(0.74, 0.87, 0.80) * color.a, 0.22);

  // Caustics: thin moving lines of light
  vec2 p = px * 0.018;
  float a = sin(p.x + sin(p.y * 1.3 + uTime * 0.7));
  float b = sin(p.y + sin(p.x * 1.1 - uTime * 0.6));
  float caustic = pow(1.0 - abs(a + b) * 0.5, 6.0);

  color.rgb += (caustic * 0.10 + light) * color.a;
  finalColor = color;
}
`;

export function createWater() {
  const data = new Float32Array(MAX * 4);
  let next = 0;

  const filter = new Filter({
    glProgram: GlProgram.from({ vertex, fragment }),
    resources: {
      water: {
        uTime: { value: 0, type: 'f32' },
        uRipples: { value: data, type: 'vec4<f32>', size: MAX },
      },
    },
    resolution: 'inherit',
  });

  return {
    filter,
    ripple(x: number, y: number, strength = 1) {
      data.set([x, y, 0, strength], next * 4);
      next = (next + 1) % MAX;      // reuse the oldest slot
    },
    update(dt: number) {
      filter.resources.water.uniforms.uTime += dt;
      for (let i = 0; i < MAX; i++) data[i * 4 + 2] += dt;
    },
  };
}