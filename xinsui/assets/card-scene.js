
// One camera and one clock for the open lining, pop-up, and outer jacket.
window.createXinsuiScene = async function (folio, input) {
'use strict';
/*! Papercraft (lens and procedural foley)
MIT License

Copyright (c) 2026 Shikhar

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
const LENS_DEFAULTS = {
  // depth of field. band / ramp = fractions of the height of a 16:9 frame (post.bandScale converts them for another
  // shape); maxBlur = radius in px for a 1080 px short side
  focusBand: 0.26, ramp: 0.34, maxBlur: 14, nearGain: 1.6, farGain: 1.0, depthWeight: 0.8, taps: 40, highlightBoost: 0.35,
  // light falloff across the frame (warmer, brighter toward the key side), as a fraction at the frame edge
  falloff: 0.12, falloffTint: 0.07,
  // silhouette depth line: a thin darker line where a card stands in front of something further away
  edgeLine: 0.3, edgeLineColor: '#c2aa94', edgeLinePx: 1.1,   // subtle: the printed rim is the edge; depth is single-sample
  // contact occlusion (SSAO) tinted with the world's shadow colour: every stand-up piece visibly touches the page.
  // radius / bias in world units (~0.4 x hero height / ~0.02 x hero height); grey AO reads as dirt (aoTint default:
  // a warm ground's umber; match it to the leak in other light)
  ao: 1.2, aoRadius: 1.6, aoBias: 0.08, aoTint: '#5a3214',
  // grade
  exposure: 0.8, tint: [1.02, 0.99, 0.97], saturation: 0.95, contrast: 1.1, greenDesat: 0.25, shadowTint: '#3a200c', shadowLift: 0.03,
  // haze: fade toward a colour with GROUND distance from the focus point (world units), applied in display space;
  // subtle and far only (never a colour fog over the frame)
  haze: '#d8bf8e', hazeStart: 34, hazeEnd: 95, hazeAmount: 0.3,
  vignette: 0.05, vignetteColor: '#2a170b', grain: 0.012, grainSize: 1.3, chroma: 0.55, sharpen: 0.3,
};

const VERT = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }`;

const COMMON = /* glsl */`
#include <packing>
uniform sampler2D tColor; uniform sampler2D tDepth;
uniform vec2 uRes; uniform float uNear; uniform float uFar;
uniform vec4 uDof;  // focusY (0..1 from bottom), focus view depth, band, ramp
uniform vec4 uDof2; // max blur px, near gain, far gain, depth weight
uniform float uKD;  // relative depth error -> frame-height fraction: 1 / (fovY * cot(pitch))
varying vec2 vUv;
float rawDepth( vec2 uv ) { return textureLod( tDepth, uv, 0.0 ).r; }
float viewDepth( vec2 uv ) { return -perspectiveDepthToViewZ( rawDepth( uv ), uNear, uFar ); }
float coc( vec2 uv ) {
  float z = viewDepth( uv );
  float c = mix( uv.y - uDof.x, ( z - uDof.y ) / uDof.y * uKD, uDof2.w );
  float a = clamp( ( abs( c ) - uDof.z * 0.5 ) / uDof.w, 0.0, 1.0 );
  a = a * a * ( 3.0 - 2.0 * a ) * 0.35 + a * 0.65;
  return min( a * ( c < 0.0 ? uDof2.y : uDof2.z ), 1.0 ) * uDof2.x;
}
float ign( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }
// white-noise hash (no diagonal structure: interleaved gradient noise needs TAA to vanish, without it the blur shows
// a fine diagonal hatch that the references do not have)
float hash12( vec2 p ) { vec3 p3 = fract( vec3( p.xyx ) * 0.1031 ); p3 += dot( p3, p3.yzx + 33.33 ); return fract( ( p3.x + p3.y ) * p3.z ); }
`;

const DOF_FRAG = COMMON + /* glsl */`
uniform float uBoost;
void main() {
  vec2 texel = 1.0 / uRes;
  vec3 base = textureLod( tColor, vUv, 0.0 ).rgb;
  float c = coc( vUv ) * mix(1.0,.26,smoothstep(.60,.79,vUv.y));
  if ( c < 0.6 ) { gl_FragColor = vec4( base, 1.0 ); return; }
  float phi = hash12( gl_FragCoord.xy ) * 6.2831853;
  vec3 acc = base; float wsum = 1.0;
  for ( int i = 0; i < TAPS; i ++ ) {
    float tr = pow( ( float( i ) + 0.5 ) / float( TAPS ), 0.75 );   // centre-dense radii ...
    float t = float( i ) * 2.39996323 + phi;
    vec2 o = vec2( cos( t ), sin( t ) ) * tr * c;
    vec2 uv = vUv + o * texel;
    float d = length( o );
    float w = smoothstep( d - 1.0, d + 1.0, coc( uv ) ) * pow( tr, 0.6667 ); // ... re-weighted to the area; tap must reach us
    vec3 s = min( textureLod( tColor, uv, 0.0 ).rgb, vec3( 24.0 ) );
    w *= 1.0 + uBoost * min( dot( s, vec3( 0.2126, 0.7152, 0.0722 ) ), 6.0 );
    acc += s * w; wsum += w;
  }
  gl_FragColor = vec4( acc / wsum, 1.0 );
}
`;

const GRADE_FRAG = COMMON + /* glsl */`
uniform sampler2D tSharp;
uniform float uCloth;
uniform vec4 uForeEdge;
uniform vec2 uStream;
uniform mat4 uInvProj; uniform mat4 uCamWorld; uniform vec3 uFocusW; uniform vec3 uRight; uniform float uFallR;
uniform vec4 uGrade;   // exposure, contrast, saturation, shadow lift
uniform vec3 uTint; uniform vec3 uShadowTint; uniform float uGreen;
uniform vec4 uFall;    // falloff, tint, edge line strength, edge line px
uniform vec3 uEdgeCol;
uniform vec4 uAo;      // strength, world radius, bias, -
uniform vec3 uAoTint; uniform vec2 uProjXY;
uniform vec3 uHaze; uniform vec3 uHazeP;
uniform vec4 uLens;    // vignette, grain, grain px, chroma px
uniform vec3 uVignetteColor; uniform float uTime; uniform float uSharpen;
vec3 aces( vec3 x ) { return clamp( ( x * ( 2.51 * x + 0.03 ) ) / ( x * ( 2.43 * x + 0.59 ) + 0.14 ), 0.0, 1.0 ); }
vec3 toSRGB( vec3 c ) { c = max( c, 0.0 ); return mix( c * 12.92, 1.055 * pow( c, vec3( 1.0 / 2.4 ) ) - 0.055, step( 0.0031308, c ) ); }
float luma( vec3 c ) { return dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); }
vec3 viewAt( vec2 uv ) { vec4 v = uInvProj * vec4( uv * 2.0 - 1.0, rawDepth( uv ) * 2.0 - 1.0, 1.0 ); return v.xyz / v.w; }
float contactAO( vec2 uv, vec2 texel ) {
  vec3 P = viewAt( uv );
  if ( -P.z > uFar * 0.9 ) return 1.0;
  vec3 pr = viewAt( uv + vec2( texel.x, 0.0 ) ), pl = viewAt( uv - vec2( texel.x, 0.0 ) );
  vec3 pu = viewAt( uv + vec2( 0.0, texel.y ) ), pd = viewAt( uv - vec2( 0.0, texel.y ) );
  vec3 dx = abs( pr.z - P.z ) < abs( P.z - pl.z ) ? pr - P : P - pl;   // smaller-difference neighbours: no smear
  vec3 dy = abs( pu.z - P.z ) < abs( P.z - pd.z ) ? pu - P : P - pd;   // across silhouettes
  vec3 N = normalize( cross( dx, dy ) );
  float R = uAo.y;
  vec2 rUv = R * uProjXY / ( 2.0 * max( -P.z, 1e-3 ) );
  float phi = ign( gl_FragCoord.xy * 1.37 ) * 6.2831853, occ = 0.0;
  for ( int i = 0; i < 10; i ++ ) {
    float r = sqrt( ( float( i ) + 0.5 ) / 10.0 ), t = float( i ) * 2.39996323 + phi;
    vec3 v = viewAt( uv + vec2( cos( t ), sin( t ) ) * r * rUv ) - P;
    float dv = dot( v, v );
    float fall = clamp( 1.0 - dv / ( R * R ), 0.0, 1.0 );
    occ += min( max( dot( v, N ) - uAo.z, 0.0 ) / ( dv + 1e-4 ) * R, 1.6 ) * fall;
  }
  return clamp( 1.0 - uAo.x * occ / 10.0, 0.0, 1.0 );
}
vec3 worldAt( vec2 uv, float depth ) {
  vec4 v = uInvProj * vec4( uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0 );
  return ( uCamWorld * vec4( v.xyz / v.w, 1.0 ) ).xyz;
}
void main() {
  vec2 texel = 1.0 / uRes;
  vec2 d = vUv - 0.5;
  float c = coc( vUv );
  // the DOF pass output, with a tiny lateral chromatic aberration toward the frame edges
  vec2 ca = d * dot( d, d ) * 4.0 * uLens.w * texel;
  vec3 col = vec3( texture2D( tColor, vUv + ca ).r, texture2D( tColor, vUv ).g, texture2D( tColor, vUv - ca ).b );
  // inside the blur: average away the gather's residual sampling noise (the references' blur is creamy)
  if ( c > 2.0 ) {
    float rr = min( c * 0.18, 3.0 ) * mix(1.0,.28,smoothstep(.60,.79,vUv.y)); vec3 sm = col;
    for ( int k = 0; k < 6; k ++ ) { float a = float( k ) * 1.0471976 + 0.5; sm += texture2D( tColor, vUv + vec2( cos( a ), sin( a ) ) * rr * texel ).rgb; }
    col = mix( col, sm / 7.0, smoothstep( 2.0, 5.0, c ) );
  }
  // Keep the exposed core of an emissive spark inside its defocused halo.
  vec3 sparkCore = texture2D(tSharp,vUv).rgb;
  float spark = smoothstep(.46,1.65,max(sparkCore.r,max(sparkCore.g,sparkCore.b))) * smoothstep(.55,.76,vUv.y);
  col = mix(col,max(col,sparkCore),.73*spark);
  // in focus: a light unsharp mask (the bite of a macro lens)
  if ( c < 0.6 && uSharpen > 0.0 ) {
    vec3 n = texture2D( tSharp, vUv + vec2( texel.x, 0.0 ) ).rgb + texture2D( tSharp, vUv - vec2( texel.x, 0.0 ) ).rgb
           + texture2D( tSharp, vUv + vec2( 0.0, texel.y ) ).rgb + texture2D( tSharp, vUv - vec2( 0.0, texel.y ) ).rgb;
    col += clamp( ( col - n * 0.25 ) * uSharpen, -0.25, 0.25 ) * ( 1.0 - c / 0.6 );
  }
  vec3 core = texture2D(tSharp,vUv).rgb;
  float hot = smoothstep(.26,.83,core.r) * smoothstep(.05,.27,core.r-core.b) * smoothstep(.55,.76,vUv.y);
  col = mix(col,max(col,core),hot*.72);
  float depth = rawDepth( vUv );
  vec3 wp = worldAt( vUv, depth );
  // contact occlusion in the world's shadow tint (faded out inside the blur, where a sharp AO edge would give it away)
  if ( uAo.x > 0.0 ) col *= mix( uAoTint, vec3( 1.0 ), mix( contactAO( vUv, texel ), 1.0, smoothstep( 2.0, 8.0, c ) ) );
  // light falloff across the frame (world space, so every material gets it): brighter / warmer toward the key side
  float t = clamp( dot( wp - uFocusW, uRight ) / uFallR, -1.0, 1.0 );
  col *= ( 1.0 - uFall.x * t ) * vec3( 1.0 - uFall.y * 0.5 * t, 1.0, 1.0 + uFall.y * t );
  // silhouette depth line: this pixel is in front of something much further away nearby -> slightly darker
  if ( uFall.z > 0.0 ) {
    float z = viewDepth( vUv ), r = uFall.w;
    float zf = max( max( viewDepth( vUv + vec2( r, 0.0 ) * texel ), viewDepth( vUv - vec2( r, 0.0 ) * texel ) ),
                    max( viewDepth( vUv + vec2( 0.0, r ) * texel ), viewDepth( vUv - vec2( 0.0, r ) * texel ) ) );
    float zs = 0.0035 * z;
    float line = smoothstep( zs, zs * 2.6, zf - z ) * uFall.z * ( 1.0 - smoothstep( 1.5, 4.0, c ) );
    col = mix( col, col * uEdgeCol, clamp( line, 0.0, 1.0 ) );
  }
  // grade: exposure x white balance -> ACES -> saturation -> sRGB -> contrast about 0.42
  col = aces( col * uGrade.x * uTint );
  float l = luma( col );
  col = max( mix( vec3( l ), col, uGrade.z ), 0.0 );
  col = toSRGB( col );
  col = ( col - 0.42 ) * uGrade.y + 0.42;
  // tame saturated yellow-green toward a muted paper green (hue-masked); under a warm key grey teals fall in the mask
  // too: greenDesat <= 0.1 for teal-led worlds, lower it when the brief's greens are fresh (look.md sections 7, 9)
  float gm = smoothstep( 0.1, 0.3, col.g - col.b ) * smoothstep( -0.2, -0.05, col.g - col.r ) * uGreen;
  col = mix( col, mix( vec3( luma( col ) ), col, 0.45 ) * vec3( 0.97, 1.0, 1.03 ), clamp( gm, 0.0, 1.0 ) );
  // lift the deepest tones toward shadowTint (the world's shadow hue: umber on a warm ground, navy at night), never black
  col += uShadowTint * uGrade.w * ( 1.0 - smoothstep( 0.0, 0.45, l ) );
  // haze toward an exact display colour with ground distance from the focus point, counted only away from the camera
  // and sideways (the near foreground of a wide shot must never pale)
  vec2 rel = wp.xz - uFocusW.xz; vec2 rg = normalize( uRight.xz ); vec2 fg = vec2( -rg.y, rg.x );
  float hd = length( vec2( dot( rel, rg ) * 0.75, max( 0.0, -dot( rel, fg ) ) ) );
  float h = depth >= 0.99999 ? 1.0 : smoothstep( uHazeP.x, uHazeP.y, hd );
  col = mix( col, uHaze, h * uHazeP.z );
  // Reflected light on the silk below the actual bottom edge, in the
  // current camera. Pull only from the assembled page, never the DOM.
  if(uStream.y>.001&&wp.y<-.215&&uForeEdge.z>uForeEdge.x){
    float u=(vUv.x-uForeEdge.x)/(uForeEdge.z-uForeEdge.x);
    float edge=mix(uForeEdge.y,uForeEdge.w,u);
    float fall=edge-vUv.y;
    if(fall>0.&&fall<.48&&u>-.08&&u<1.08){
      float age=uStream.x,scan=vUv.y*uRes.y;
      float v=vUv.y*234.+sin(31.*vUv.x+age*.61);
      float fine=hash12(vec2(floor(scan*.6),floor(vUv.x*14.)))-.5;
      float r=sin(v+age*.98)+.51*sin(v*1.723-age*1.2)+.35*sin(540.*vUv.y+vUv.x*39.-age);
      vec2 bend=vec2(r+.84*fine,sin(v*.69+vUv.x*7.)+.7*fine)*(.002+fall*.072);
      vec2 at=vec2(vUv.x,edge+.89*fall)+bend;
      vec3 image=texture2D(tColor,at).rgb*.43+texture2D(tColor,at+vec2(.008,.004)).rgb*.31+
        texture2D(tColor,at-vec2(.011,.003)).rgb*.26;
      float warmth=smoothstep(.08,.69,image.r-image.b*.55);
      vec3 light=toSRGB(aces(max(vec3(0.),image)))*vec3(.92,.87,.77);
      float gate=smoothstep(-.055,.057,min(u,1.-u))*(1.-smoothstep(.23,.44,fall));
      float ripple=clamp(.74+.14*r+.37*fine,.35,1.08);
      float power=gate*exp(-fall*6.8)*uStream.y*smoothstep(.0,.007,fall);
      col=mix(col,light*.64,power*.4);
      col+=light*power*ripple*(.04+.51*warmth)*vec3(1.23,.89,.67);
    }
  }
  // mild warm vignette
  float vg = smoothstep( 0.2, 0.85, length( d * vec2( 1.0, 0.85 ) ) * 1.15 );
  col = mix( col, uVignetteColor, vg * uLens.x );
  // print grain: small, luma-shaped, deterministic per frame (fibre on the surfaces carries the paper, not this)
  vec2 gp = floor( gl_FragCoord.xy / uLens.z );
  float nz = hash12( gp + floor( uTime * 60.0 ) * 17.0 ) - 0.5;
  col += nz * uLens.y * ( 0.35 + 1.3 * sqrt( max( l, 0.0 ) ) * ( 1.0 - 0.6 * l ) ) * ( 1.0 - smoothstep( 1.0, 4.0, c ) ); // none inside the blur: the shipped frames' blur is silky (grain there reads as a screen filter)
  // Stable triangular dither keeps the moon halo and the blue cloth
  // smooth even where defocus suppresses the coarser paper grain.
  vec2 pixel = gl_FragCoord.xy;
  float fine = hash12(pixel + vec2(173.7, 51.4)) + hash12(pixel.yx + vec2(37.1, 253.9)) - 1.0;
  col += fine * (1.08 / 255.0);
  // At the fold the desktop is still the live CSS desk. Only the cloth
  // beneath the book picks up the blue hour. The paper stays opaque.
  float cloth = wp.y < -.215 ? uCloth : 1.;
  gl_FragColor = vec4( clamp( col, 0.0, 1.0 ) * cloth, cloth );
}
`;

function displayColor(hex) { const c = new THREE.Color(hex); c.convertLinearToSRGB(); return new THREE.Vector3(c.r, c.g, c.b); }
function linearColor(hex) { const c = new THREE.Color(hex); return new THREE.Vector3(c.r, c.g, c.b); }

/**
 * Post chain for the macro-photo look. Usage: const post = new PaperPost(renderer, scene, camera, opts);
 * every frame: post.focus.copy(worldPointThatMustBeSharp); post.render(time). Call post.setSize(w, h) on resize.
 * Blur, lines and grain scale with the frame's short side; post.bandScale (default 1) scales band and ramp for a frame
 * taller than 16:9 (the 3D harness sets it: tan(fov / 2) of the 16:9 frame over the frame's own), post.magnify
 * (default 1) the blur and lines of a frame cropped closer than that.
 * Haze, vignette and shadow tint are art-directed in DISPLAY space, so the hex you choose is the colour you see.
 * Set post.view = 1 to see the circle of confusion (red = far blur, green = near blur) while tuning.
 */
class PaperPost {
  constructor(renderer, scene, camera, opts = {}) {
    this.renderer = renderer; this.scene = scene; this.camera = camera;
    this.o = { ...LENS_DEFAULTS, ...opts };
    this.focus = new THREE.Vector3();
    renderer.toneMapping = THREE.NoToneMapping;
    const rtOpts = { type: THREE.HalfFloatType, colorSpace: THREE.LinearSRGBColorSpace };
    this.rtScene = new THREE.WebGLRenderTarget(2, 2, { ...rtOpts, samples: 4 });
    this.rtScene.depthTexture = new THREE.DepthTexture(2, 2);
    this.rtDof = new THREE.WebGLRenderTarget(2, 2, rtOpts);
    const shared = {
      tDepth: { value: this.rtScene.depthTexture }, uRes: { value: new THREE.Vector2(2, 2) },
      uNear: { value: camera.near }, uFar: { value: camera.far },
      uDof: { value: new THREE.Vector4() }, uDof2: { value: new THREE.Vector4() }, uKD: { value: 1 },
    };
    this.dof = new THREE.ShaderMaterial({
      defines: { TAPS: this.o.taps }, vertexShader: VERT, fragmentShader: DOF_FRAG, depthTest: false, depthWrite: false,
      uniforms: { ...shared, tColor: { value: this.rtScene.texture }, uBoost: { value: this.o.highlightBoost } },
    });
    this.grade = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: GRADE_FRAG, depthTest: false, depthWrite: false,
      uniforms: {
        ...shared, tColor: { value: this.rtDof.texture }, tSharp: { value: this.rtScene.texture },
        uInvProj: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() }, uFocusW: { value: this.focus },
        uRight: { value: new THREE.Vector3(1, 0, 0) }, uFallR: { value: 30 },
        uGrade: { value: new THREE.Vector4() }, uTint: { value: new THREE.Vector3() }, uShadowTint: { value: new THREE.Vector3() }, uGreen: { value: 0 },
        uFall: { value: new THREE.Vector4() }, uEdgeCol: { value: new THREE.Vector3() },
        uAo: { value: new THREE.Vector4() }, uAoTint: { value: new THREE.Vector3() }, uProjXY: { value: new THREE.Vector2(1, 1) },
        uHaze: { value: new THREE.Vector3() }, uHazeP: { value: new THREE.Vector3() }, uLens: { value: new THREE.Vector4() },
        uCloth: {value:0},uForeEdge:{value:new THREE.Vector4()},uStream:{value:new THREE.Vector2()},
        uVignetteColor: { value: new THREE.Vector3() }, uTime: { value: 0 }, uSharpen: { value: 0 },
      },
    });
    this.debug = new THREE.ShaderMaterial({
      vertexShader: VERT, depthTest: false, depthWrite: false, uniforms: { ...shared, tColor: { value: this.rtScene.texture } },
      fragmentShader: COMMON + 'void main(){ float c = coc( vUv ) / max( uDof2.x, 1.0 ); float s = mix( vUv.y - uDof.x, ( viewDepth( vUv ) - uDof.y ) / uDof.y * uKD, uDof2.w ); gl_FragColor = vec4( s > 0.0 ? c : 0.0, s < 0.0 ? c : 0.0, 0.0, 1.0 ) + vec4( texture2D( tColor, vUv ).rgb * 0.25, 0.0 ); }',
    });
    this.view = 0;
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.dof);
    this.quad.frustumCulled = false;
    this._p = new THREE.Vector3(); this._v = new THREE.Vector3(); this._fwd = new THREE.Vector3(); this._sz = new THREE.Vector2();
    this.apply();
    // Auto-size to the renderer's current canvas so forgetting setSize() never renders a smeared 2x2 quadrant.
    renderer.getSize(this._sz);
    if (this._sz.x > 0 && this._sz.y > 0) this.setSize(this._sz.x, this._sz.y);
  }
  /** Release all GPU targets, shaders and quad geometry. */
  dispose() {
    this.rtScene.depthTexture?.dispose(); this.rtScene.dispose(); this.rtDof.dispose();
    this.dof.dispose(); this.grade.dispose(); this.debug.dispose(); this.quad.geometry.dispose();
  }
  /** Re-read this.o (call after changing options at runtime). */
  apply() {
    const o = this.o, u = this.grade.uniforms;
    u.uGrade.value.set(o.exposure, o.contrast, o.saturation, o.shadowLift);
    u.uTint.value.set(...o.tint);
    u.uShadowTint.value.copy(displayColor(o.shadowTint));
    u.uGreen.value = o.greenDesat;
    u.uEdgeCol.value.copy(linearColor(o.edgeLineColor));
    u.uAo.value.set(o.ao, o.aoRadius, o.aoBias, 0);
    u.uAoTint.value.copy(linearColor(o.aoTint));
    u.uHaze.value.copy(displayColor(o.haze));
    u.uHazeP.value.set(o.hazeStart, o.hazeEnd, o.hazeAmount);
    u.uVignetteColor.value.copy(displayColor(o.vignetteColor));
    u.uSharpen.value = o.sharpen;
    this.dof.uniforms.uBoost.value = o.highlightBoost;
  }
  setSize(w, h) {
    const pr = this.renderer.getPixelRatio(), W = Math.max(2, Math.round(w * pr)), H = Math.max(2, Math.round(h * pr));
    this.rtScene.setSize(W, H); this.rtDof.setSize(W, H);
    this.dof.uniforms.uRes.value.set(W, H);
    this.H = H; this.S = Math.min(W, H);   // the short side: a 9:16 frame blurs like a 16:9 one of the same width
    // a big frame blurs over more pixels: more taps keep the blur smooth (recompiles once per size class)
    const taps = Math.round(this.o.taps * Math.min(2.5, Math.max(1, this.S / 1080)));
    if (this.dof.defines.TAPS !== taps) { this.dof.defines.TAPS = taps; this.dof.needsUpdate = true; }
  }
  render(time = 0, output = null) {
    const { renderer, scene, camera, o } = this;
    const u = this.dof.uniforms, g = this.grade.uniforms, k = (this.S || 1080) / 1080 * (this.magnify ?? 1), bs = this.bandScale ?? 1;
    camera.updateMatrixWorld();
    const p = this._p.copy(this.focus).project(camera);
    const fz = Math.max(0.01, -this._v.copy(this.focus).applyMatrix4(camera.matrixWorldInverse).z);
    const fovY = THREE.MathUtils.degToRad(camera.fov);
    camera.getWorldDirection(this._fwd);
    const pitch = Math.max(0.05, Math.asin(Math.min(0.999, -this._fwd.y)));
    u.uKD.value = Math.min(9, 1 / (fovY * (Math.cos(pitch) / Math.sin(pitch))));
    u.uNear.value = camera.near; u.uFar.value = camera.far;
    u.uDof.value.set(THREE.MathUtils.clamp(p.y * 0.5 + 0.5, 0.1, 0.9), fz, o.focusBand * bs, Math.max(0.02, o.ramp * bs));
    u.uDof2.value.set(o.maxBlur * k, o.nearGain, o.farGain, o.depthWeight);
    g.uInvProj.value.copy(camera.projectionMatrixInverse);
    g.uProjXY.value.set(camera.projectionMatrix.elements[0], camera.projectionMatrix.elements[5]);
    g.uCamWorld.value.copy(camera.matrixWorld);
    g.uRight.value.set(1, 0, 0).applyQuaternion(camera.quaternion).setY(0).normalize();
    g.uFallR.value = fz * Math.tan(fovY / 2) * camera.aspect * 1.25; // just beyond the frame's half width at the focus
    g.uFall.value.set(o.falloff, o.falloffTint, o.edgeLine, o.edgeLinePx * k);
    g.uLens.value.set(o.vignette, o.grain, o.grainSize * Math.max(1, k), o.chroma * k);
    g.uTime.value = time;
    renderer.setRenderTarget(this.rtScene);
    renderer.render(scene, camera);
    if (this.view === 1) { this.quad.material = this.debug; renderer.setRenderTarget(null); renderer.render(this.quad, this.quadCam); return; }
    this.quad.material = this.dof;
    renderer.setRenderTarget(this.rtDof);
    renderer.render(this.quad, this.quadCam);
    this.quad.material = this.grade;
    renderer.setRenderTarget(output);
    renderer.render(this.quad, this.quadCam);
  }
}


const PaperFoley=(()=>{// papercraft / paper-sound.js
// Procedural paper foley for the Web Audio API: card flaps (fold up / fold down), paper footsteps, a small
// "book on a table" room and a soft limiter. No samples, no oscillators: every sound is synthesised per event
// from seeded noise, so the same event always sounds the same (live and in OfflineAudioContext for video).
//
// Taste (approved by ear on a shipped game, after four rounds of "quieter, lower, duller, fewer"):
//   soft, dry, low, quiet, sparse. One sound per gesture, >= 0.55 s between flaps, nearest/largest wins.
//
// Usage:
//   const sfx = new PaperSound();
//   addEventListener('pointerdown', () => sfx.unlock(), { once: true }); // also on keydown
//   sfx.flap({ size: 0.6, up: true, pan: -0.2, distance: 0 });          // a card rising
//   sfx.flap({ size: 0.6, up: false });                                 // the same card closing (-9 dB, duller)
//   sfx.step({ surface: 'grass', foot: 0 });                            // footsteps sit ~16 dB under flaps

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function hashSeed(...parts) {
  let h = 0x811c9dc5;
  for (const p of parts) { const s = String(p); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } }
  return h >>> 0;
}

// RBJ biquad (bp = constant 0 dB peak gain)
class Biquad {
  constructor(type, f, q, sr) {
    const w0 = (2 * Math.PI * clamp(f, 20, sr * 0.45)) / sr, cs = Math.cos(w0), al = Math.sin(w0) / (2 * q), a0 = 1 + al;
    let b0, b1, b2;
    if (type === 'lp') { b0 = (1 - cs) / 2; b1 = 1 - cs; b2 = b0; } else if (type === 'hp') { b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = b0; } else { b0 = al; b1 = 0; b2 = -al; }
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = (-2 * cs) / a0; this.a2 = (1 - al) / a0;
    this.x1 = this.x2 = this.y1 = this.y2 = 0;
  }
  run(x) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

function noiseGen(seed) { let s = (seed | 0) || 0x2545f491; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s | 0) / 2147483648; }; }

/** One crackle grain: enveloped noise burst (3-sample fade-in, exponential decay tau seconds). */
function grain(buf, sr, noise, t, amp, tau) {
  const i0 = Math.floor(t * sr), n = buf.length;
  if (i0 < 0 || i0 + 4 >= n) return;
  const d = Math.exp(-1 / Math.max(1, tau * sr)), end = Math.min(n, i0 + Math.ceil(tau * sr * 5.5) + 4);
  let e = amp;
  for (let i = i0, j = 0; i < end; i++, j++) { buf[i] += noise() * e * (j === 0 ? 0.15 : j === 1 ? 0.5 : j === 2 ? 0.85 : 1); e *= d; }
}

/** Fades, "loudest sample in the onset" rule, and loudness-aware normalisation (peak ~1). */
function finish(out, sr, { attack, tailFrom, peakWithin = 0.0055 }) {
  const n = out.length, na = Math.max(1, Math.round(attack * sr));
  for (let i = 0; i < na && i < n; i++) { const u = i / na; out[i] *= u * u * (3 - 2 * u); }
  const f0 = Math.floor(tailFrom * n), nf = Math.max(1, n - f0);
  for (let i = f0; i < n; i++) { const u = 1 - (i - f0) / nf; out[i] *= u * u * (3 - 2 * u); }
  const np = Math.min(n, Math.round(peakWithin * sr));
  let early = 1e-9; for (let i = 0; i < np; i++) early = Math.max(early, Math.abs(out[i]));
  const knee = early * 0.42, room = early * Math.min(0.17, 0.97 - 0.42);
  let peak = 0, ss = 0;
  for (let i = 0; i < n; i++) {
    let v = out[i]; const a = Math.abs(v);
    if (i >= np && a > knee) { v = Math.sign(v) * (knee + room * Math.tanh((a - knee) / room)); out[i] = v; }
    peak = Math.max(peak, Math.abs(v)); ss += v * v;
  }
  const crest = peak / Math.sqrt(ss / n + 1e-12);
  const g = (1 / early) * clamp(Math.pow(crest / 8, 0.85), 0.8, 1.25);
  for (let i = 0; i < n; i++) out[i] *= g;
  return out;
}

/** Ear-approved flap voicings. All frequencies scale with fs = pitch * brightness(size).
 *  warm (default): sits gently behind felt-piano music without sharp transients (< 1.5 kHz >= 85 %).
 *  crisp: brighter cardstock snap (v0.6 default).
 *  soft: ultra-gentle storybook whisper.
 */
const FLAP_BASE = {
  gain: 0.13, downGainDb: -9, downBright: 0.9, sizeGainMin: 0.85,
  durMin: 0.096, durMax: 0.23, durCurve: 1.4, durPitch: 0.3, durJitter: 0.035,
  pitchMin: 0.5, pitchMax: 0.82, pitchRandSt: 4.3, pitchSizeSt: 0.4, pitchMinStepSt: 0.7,
  brightSmall: 0.95, brightLarge: 0.72, brightFrom: 0.25, brightTo: 0.75,
  bedHz: 2500, bedQ: 0.4, bedGain: 0.45, bedGainDown: 0.4,
  resHz: [1350, 2750, 4900], resQ: [1.5, 1.8, 2.0], resGain: [0.3, 0.15, 0.05], grainDirect: 0.7,
  tiltSmall: 4200, tiltLarge: 1700, tiltSmallDown: 3400, tiltLargeDown: 1700, airTilt: 0.45, airLp: 0.35,
  lpHz: 2600, hpHz: 520, downHp: 0.78,
  decayNepers: 2.2, decayFast: 8, decayFastMix: 0.42, lumpMin: 0.2, lumpEvery: 0.022, gateEvery: 0.00035, bedSmooth: 0.35,
  grainsMin: 16, grainsMax: 38, microMin: 50, microMax: 130, grainAmp: 0.1, microAmp: 0.025, grainThin: 3.2, stopShare: 0.3,
  tick: 0.04, onsetGrains: 5, stopTick: 0.15, downTick: 1.15, downGrains: 0.5, patGain: 2.4,
  thump: 0.5, thumpHz: 430, thumpQ: 1.6, thumpDown: 0.4,
  airHz: 1100, airQ: 0.75, airLpHz: 2400, airGain: 0.55, airGainDown: 0.3, airSmall: 0.7, airRise: 0.016, airRiseDown: 0.03,
  lowHz: 190, lowQ: 1.1, lowGain: 2.2, lowFrom: 0.4, lowTau: 0.014, lowDown: 0.1,
  downSwell: 0.022, downSwellFrom: 0.3, downStop: 0.5, attackUp: 0.0022, attackDown: 0.0048,
};

const FLAP_PRESETS = {
  warm: {
    ...FLAP_BASE,
    pitchMin: 0.45, pitchMax: 0.74,
    bedHz: 1750, hpHz: 390, lpHz: 1620, airLpHz: 1500,
    tiltSmall: 2150, tiltLarge: 1280, tiltSmallDown: 1850, tiltLargeDown: 1200,
    grainAmp: 0.074, microAmp: 0.018, tick: 0.024,
    attackUp: 0.0032, attackDown: 0.0056,
  },
  crisp: { ...FLAP_BASE },
  soft: {
    ...FLAP_BASE,
    gain: 0.10, pitchMin: 0.42, pitchMax: 0.68,
    bedHz: 1480, hpHz: 360, lpHz: 1380, airLpHz: 1320,
    tiltSmall: 1800, tiltLarge: 1100, tiltSmallDown: 1600, tiltLargeDown: 1020,
    grainAmp: 0.052, microAmp: 0.014, tick: 0.018,
    attackUp: 0.0042, attackDown: 0.0065,
  },
};

const FLAP = FLAP_PRESETS.warm;

/** Pitch / duration / level for one flap. Pitch is recentred in the allowed range (keeps variety when the range moves). */
function flapParams({ size = 0.5, up = true, seed = 1, lastSt = null }, F = FLAP) {
  const r = mulberry32(seed ^ 0x51ed);
  const lo = 12 * Math.log2(F.pitchMin), hi = 12 * Math.log2(F.pitchMax), mid = (lo + hi) / 2, half = (hi - lo) / 2;
  let st = clamp(mid + F.pitchSizeSt * (1 - 2 * size) + (r() * 2 - 1) * Math.min(F.pitchRandSt, half), lo, hi);
  if (lastSt !== null && Math.abs(st - lastSt) < F.pitchMinStepSt) {
    const dir = st >= lastSt ? 1 : -1;
    let cand = lastSt + dir * F.pitchMinStepSt * 1.5;
    if (cand > hi || cand < lo) cand = lastSt - dir * F.pitchMinStepSt * 1.5;
    st = clamp(cand, lo, hi);
  }
  const pitch = Math.pow(2, st / 12);
  const dur = lerp(F.durMin, F.durMax, Math.pow(size, F.durCurve)) * Math.pow(pitch, -F.durPitch) * (1 + (r() * 2 - 1) * F.durJitter);
  const level = F.gain * lerp(F.sizeGainMin, 1, size) * (up ? 1 : Math.pow(10, F.downGainDb / 20));
  return { st, pitch, dur, level, synthSeed: (r() * 4294967296) >>> 0 };
}

/**
 * Synthesise one flap into a Float32Array (mono, peak ~1; multiply by params.level when playing).
 * size 0..1 (0 = a tab, 1 = a page-sized flap), up = rising (else closing), air 0..1 = distance softening.
 */
function synthFlap({ size = 0.5, up = true, pitch = 0.7, dur = 0.15, seed = 1, air = 0, sr = 48000 }, F = FLAP) {
  const s = clamp(size, 0, 1), T = dur, n = Math.ceil((T + 0.012) * sr);
  const rng = mulberry32(seed);
  const resF = [0, 1, 2].map(() => 1 + (rng() * 2 - 1) * 0.06), resG = [0, 1, 2].map(() => 1 + (rng() * 2 - 1) * 0.18);
  const big01 = smooth((s - F.brightFrom) / (F.brightTo - F.brightFrom));
  const bright = F.brightSmall * Math.pow(F.brightLarge / F.brightSmall, big01) * (up ? 1 : F.downBright);
  const tiltHz = (up ? F.tiltSmall * Math.pow(F.tiltLarge / F.tiltSmall, big01) : F.tiltSmallDown * Math.pow(F.tiltLargeDown / F.tiltSmallDown, big01)) * Math.pow(pitch, 0.5) * (1 - F.airTilt * air);
  const fs = pitch * bright, ts = 1 / Math.sqrt(fs);
  const noise = noiseGen((rng() * 4294967296) | 0);
  const bed = new Float32Array(n), gr = new Float32Array(n), th = new Float32Array(n), out = new Float32Array(n);

  // brush bed: noise x two-stage decay x lumps x heavy-tailed micro gate (x swell-in when closing)
  const tauE = T / F.decayNepers * (up ? 1 : 1.1), tauF = T / F.decayFast, mixF = F.decayFastMix;
  const E = (t) => (1 - mixF) * Math.exp(-t / tauE) + mixF * Math.exp(-t / tauF);
  const segN = Math.max(4, Math.round((T / F.lumpEvery) * (0.8 + rng() * 0.4))), segLen = Math.ceil(n / segN);
  const gateEvery = Math.max(2, Math.round((F.gateEvery * sr) / fs)), gSmooth = 1 - Math.exp(-2.2 / gateEvery);
  const kSw = up ? 0 : Math.exp(-1 / (F.downSwell * sr));
  let v0 = up ? 0.7 + rng() * 0.3 : 0.5 + rng() * 0.3, v1 = F.lumpMin + rng() * (1 - F.lumpMin);
  let gate = 1, gTarget = 1, gateLeft = 0, sw = up ? 0 : 1 - F.downSwellFrom;
  for (let i = 0; i < n; i++) {
    if (i > 0 && i % segLen === 0) { v0 = v1; v1 = F.lumpMin + rng() * (1 - F.lumpMin); }
    if (--gateLeft <= 0) { gateLeft = gateEvery; const r = noise(), r2 = r * r; gTarget = F.bedSmooth + (1 - F.bedSmooth) * 5 * r2 * r2; }
    gate += gSmooth * (gTarget - gate);
    const u = (i % segLen) / segLen;
    bed[i] = noise() * E(i / sr) * (v0 + (v1 - v0) * u * u * (3 - 2 * u)) * gate * (1 - sw);
    sw *= kSw;
  }
  // onset: a handful of grains over ~4 ms (a soft "fp", not a click)
  const nOn = up ? F.onsetGrains : F.onsetGrains - 1;
  for (let k = 0; k < nOn; k++) {
    const t = (up ? 0.0008 : 0.0014) + rng() * (up ? 0.0034 : 0.0036);
    grain(gr, sr, noise, t, F.tick * (k === 0 ? 1 : 0.5 + rng() * 0.45) * (up ? 1 : F.downTick), (up ? 0.0005 + rng() * 0.0008 : 0.001 + rng() * 0.001) * ts);
  }
  // crackle clusters thinning out as the card slows, 30 % around the stop; micro fizz
  const dens = up ? 1 : F.downGrains, span = 1 - Math.exp(-F.grainThin);
  const thin = () => (-Math.log(1 - rng() * span) / F.grainThin) * T * 0.84;
  const tStop = T * (up ? 0.38 + rng() * 0.24 : F.downStop + rng() * 0.16);
  let left = Math.round(lerp(F.grainsMin, F.grainsMax, s) * dens);
  while (left > 0) {
    const tc = rng() < F.stopShare ? Math.max(0.003, tStop + (rng() + rng() - 1) * T * 0.11) : 0.003 + thin();
    const inCl = Math.min(left, 1 + Math.floor(rng() * rng() * 7)), width = 0.0012 + rng() * 0.006, r = rng();
    const ac = F.grainAmp * (0.14 + r * r * r) * E(tc);
    let tg = tc;
    for (let k = 0; k < inCl; k++) { grain(gr, sr, noise, tg, ac * (0.45 + 0.55 * rng()), (0.00015 + rng() * 0.0008) * ts); tg += (-Math.log(1 - rng() * 0.95) * width) / 2.2; }
    left -= inCl;
  }
  const nMic = Math.round(lerp(F.microMin, F.microMax, s) * dens);
  for (let k = 0; k < nMic; k++) { const t = 0.001 + thin() * 1.1; grain(gr, sr, noise, t, F.microAmp * (0.2 + rng()) * E(t), (0.0001 + rng() * 0.0003) * ts); }
  // stop: up = a few crisp grains; down = a dull pat in the bed band
  if (up) { const k = 3 + Math.floor(rng() * 3); for (let i = 0; i < k; i++) grain(gr, sr, noise, tStop + rng() * 0.003, F.tick * F.stopTick * (0.6 + rng() * 0.4), (0.0003 + rng() * 0.0006) * ts); }
  else { const k = 2 + Math.floor(rng() * 2); for (let i = 0; i < k; i++) grain(bed, sr, noise, tStop + rng() * 0.004, F.grainAmp * F.patGain * (0.5 + rng() * 0.5) * E(tStop), 0.0012 + rng() * 0.0014); }
  // quiver after the stop
  const nq = 2 + Math.floor(rng() * 4);
  for (let k = 0; k < nq; k++) { const t = tStop + 0.007 + rng() * Math.max(0, 0.88 * T - tStop - 0.007); grain(gr, sr, noise, t, F.grainAmp * (0.25 + rng() * 0.5) * E(t), (0.0002 + rng() * 0.0005) * ts); }
  // thump excitation for big cards
  if (s > 0.3) { const big = (s - 0.3) / 0.7, k = 1 + Math.floor(rng() * 2); for (let i = 0; i < k; i++) grain(th, sr, noise, 0.001 + rng() * 0.004, F.thump * Math.pow(big, 1.4) * (up ? 1 : F.thumpDown), 0.0035); }

  // filters: y = HP( LP( LP( tilt( gBed*BPbed(bed) + sum gRes*BPk(gr) + direct*gr ) ) ) ) + BPthump(th)
  const bpBed = new Biquad('bp', F.bedHz * fs, F.bedQ, sr), gBed = up ? F.bedGain : F.bedGainDown;
  const modes = F.resHz.map((h, k) => new Biquad('bp', h * fs * resF[k], F.resQ[k], sr));
  const gRes = F.resGain.map((g, k) => g * resG[k]);
  const aT = 1 - Math.exp((-2 * Math.PI * Math.min(tiltHz, sr * 0.45)) / sr);
  const lp1 = new Biquad('lp', F.lpHz * (1 - F.airLp * air), 0.6, sr), lp2 = new Biquad('lp', F.lpHz * (1 - F.airLp * air), 0.6, sr);
  const hp = new Biquad('hp', F.hpHz * Math.sqrt(fs) * (up ? 1 : F.downHp), 0.7, sr);
  const bpTh = new Biquad('bp', (F.thumpHz * pitch) / (0.8 + 0.4 * s), F.thumpQ, sr);
  let tl = 0;
  for (let i = 0; i < n; i++) {
    let x = gBed * bpBed.run(bed[i]) + F.grainDirect * gr[i];
    for (let k = 0; k < 3; k++) x += gRes[k] * modes[k].run(gr[i]);
    tl += aT * (x - tl);
    out[i] = hp.run(lp2.run(lp1.run(tl))) + bpTh.run(th[i]);
  }
  // air whoosh (alpha-function swell just behind the onset) and a low body for large cards, un-tilted
  const fA = 2 * Math.sin((Math.PI * F.airHz * Math.sqrt(pitch) * (up ? 1 : F.downBright)) / sr), qA = 1 / F.airQ;
  const tr = (up ? F.airRise : F.airRiseDown) * (0.8 + 0.4 * rng()) * (0.7 + 0.6 * s), kA = Math.exp(-1 / (tr * sr));
  const gA = (up ? F.airGain : F.airGainDown) * lerp(F.airSmall, 1, big01) * Math.E * (1 - kA);
  const aL = 1 - Math.exp((-2 * Math.PI * F.airLpHz * Math.sqrt(pitch)) / sr);
  const lowAmp = F.lowGain * Math.pow(clamp((s - F.lowFrom) / (1 - F.lowFrom), 0, 1), 0.8) * (up ? 1 : F.lowDown);
  const fT = 2 * Math.sin((Math.PI * ((F.lowHz * Math.sqrt(pitch)) / (0.8 + 0.4 * s))) / sr), qT = 1 / F.lowQ, kT = Math.exp(-1 / (F.lowTau * sr));
  let e1 = 1, e2 = 0, al = 0, ab = 0, aw = 0, lo2 = 0, lb = 0, eT = lowAmp;
  for (let i = 0; i < n; i++) {
    const x = noise();
    e2 = e2 * kA + e1; e1 *= kA;
    al += fA * ab; ab += fA * (x - al - qA * ab);
    aw += aL * (ab - aw);
    let y = aw * e2 * gA;
    if (lowAmp > 0) { lo2 += fT * lb; lb += fT * (x * eT - lo2 - qT * lb); eT *= kT; y += lb; }
    out[i] += y;
  }
  return finish(out, sr, { attack: up ? F.attackUp : F.attackDown, tailFrom: 0.82 });
}

const SURFACES = {
  grass: { bedHz: 1100, bedQ: 0.6, bedGain: 0.8, resHz: [700, 1300], resQ: [1.0, 1.1], grain: 0.15, scuffs: 3, lpHz: 1700, knock: 0, gain: 0.9 },
  path: { bedHz: 1400, bedQ: 0.6, bedGain: 0.6, resHz: [900, 1700], resQ: [1.1, 1.2], grain: 0.22, scuffs: 2, lpHz: 2100, knock: 0, gain: 1.0 },
  wood: { bedHz: 800, bedQ: 0.7, bedGain: 0.55, resHz: [420, 950], resQ: [1.8, 1.5], grain: 0.2, scuffs: 2, lpHz: 1600, knock: 0.5, gain: 1.0 },
  water: { bedHz: 900, bedQ: 0.6, bedGain: 1.0, resHz: [650, 1300], resQ: [1.0, 1.1], grain: 0.1, scuffs: 3, lpHz: 1700, knock: 0, gain: 0.6 },
};

/** A paper footstep: a dull ~70 ms tap. Returns { buf, level }. */
function synthStep({ surface = 'grass', foot = 0, seed = 1, sr = 48000 } = {}) {
  const V = SURFACES[surface] || SURFACES.grass, r = mulberry32(seed);
  const st = (r() * 2 - 1) * 1.6 + (foot ? 0.5 : -0.5), fs = Math.pow(2, st / 12);
  const T = 0.07 * (0.92 + r() * 0.16) * Math.pow(fs, -0.3), n = Math.ceil((T + 0.01) * sr);
  const noise = noiseGen((r() * 4294967296) | 0);
  const bed = new Float32Array(n), gr = new Float32Array(n), kn = new Float32Array(n), out = new Float32Array(n);
  const kBed = Math.exp(-1 / ((T / 4.6) * sr));
  for (let i = 0, env = 1; i < n; i++) { bed[i] = noise() * env; env *= kBed; }
  grain(gr, sr, noise, 0.0006 + r() * 0.0008, 1, (0.0005 + r() * 0.0006) / fs);
  grain(gr, sr, noise, 0.0018 + r() * 0.0016, 0.5 + r() * 0.3, (0.0004 + r() * 0.0006) / fs);
  for (let k = 0; k < V.scuffs; k++) { const t = 0.003 + r() * T * 0.6; grain(gr, sr, noise, t, (0.12 + 0.3 * r()) * Math.exp((-t / T) * 3), (0.0002 + r() * 0.0006) / fs); }
  if (V.knock > 0) grain(kn, sr, noise, 0.0008, V.knock, 0.003);
  const bp = new Biquad('bp', V.bedHz * fs, V.bedQ, sr), m = V.resHz.map((h, k) => new Biquad('bp', h * fs * (0.92 + r() * 0.16), V.resQ[k], sr));
  const lp1 = new Biquad('lp', V.lpHz * fs, 0.62, sr), lp2 = new Biquad('lp', V.lpHz * fs, 0.62, sr), hp = new Biquad('hp', 300, 0.7, sr), kb = new Biquad('bp', 560 * fs, 2.6, sr);
  for (let i = 0; i < n; i++) {
    const x = V.bedGain * bp.run(bed[i]) + V.grain * (m[0].run(gr[i]) + m[1].run(gr[i])) + 0.25 * V.grain * gr[i];
    out[i] = hp.run(lp2.run(lp1.run(x))) + 5 * kb.run(kn[i]);
  }
  finish(out, sr, { attack: 0.0016, tailFrom: 0.7 });
  return { buf: out, level: 0.02 * V.gain * (0.85 + r() * 0.3) };
}

/** 50 ms stereo "book on a small wooden table" impulse response (direct + table bounce + a few early reflections). */
function roomIR(ctx, seed = 7) {
  const sr = ctx.sampleRate, n = Math.ceil(0.05 * sr), ir = ctx.createBuffer(2, n, sr), r = mulberry32(seed);
  const taps = [[0.0013, 0.26, 0], [0.0049, 0.13, -0.6], [0.0071, 0.12, 0.6], [0.0117, 0.08, -0.8], [0.0143, 0.075, 0.8], [0.0196, 0.05, -0.4], [0.0233, 0.045, 0.5]];
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch); d[0] = 1;
    let lp = 0; const a = 1 - Math.exp((-2 * Math.PI * 3200) / sr);
    for (let i = Math.round(0.003 * sr); i < n; i++) { lp += a * (r() * 2 - 1 - lp); const t = i / sr - 0.003; d[i] += lp * 0.03 * Math.exp(-t / 0.009) * Math.min(1, t / 0.002); }
    for (const [t, g, pan] of taps) { const i = Math.round(t * sr), gg = g * Math.min(1, ch ? 1 + pan : 1 - pan); d[i - 1] += gg * 0.25; d[i] += gg * 0.5; d[i + 1] += gg * 0.25; }
    for (let i = n - Math.round(0.004 * sr); i < n; i++) d[i] *= (n - i) / (0.004 * sr);
  }
  return ir;
}

function buildChain(ctx, dest) {
  const bus = ctx.createGain();
  const conv = ctx.createConvolver(); conv.normalize = false; conv.buffer = roomIR(ctx);
  const pre = ctx.createGain(); pre.gain.value = 0.5;
  const shaper = ctx.createWaveShaper();
  const curve = new Float32Array(4097), k = 0.6;
  for (let i = 0; i < curve.length; i++) { const x = (i / 2048 - 1) * 2, a = Math.abs(x); curve[i] = Math.sign(x) * (a <= k ? a : k + (1 - k) * Math.tanh((a - k) / (1 - k))) * 0.5; }
  shaper.curve = curve;
  const master = ctx.createGain(); master.gain.value = 0.855 * 2;
  bus.connect(conv); conv.connect(pre); pre.connect(shaper); shaper.connect(master); master.connect(dest);
  return { bus, master };
}

/**
 * Live player with the mixing rules that made dense paper worlds bearable:
 * one flap per gesture key, >= spacing seconds between flap onsets (a late flap waits <= 80 ms, else it is dropped),
 * distance falloff, voice cap. Footsteps bypass the spacing rule.
 */
class PaperSound {
  constructor({ spacing = 0.55, spacingJitter = 0.2, maxVoices = 8, falloff = 9, volume = 1, groupWindow = 0.5, flap = FLAP } = {}) {
    Object.assign(this, { spacing, spacingJitter, maxVoices, falloff, volume, groupWindow, flapVoicing: flap });
    this.ctx = null; this.next = 0; this.lastSt = null; this.voices = []; this.count = 0; this.muted = false; this.keys = new Map();
  }
  /** Call inside a pointerdown / keydown handler (browsers only allow audio after a gesture). */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      try { this.ctx = new AC({ sampleRate: 48000, latencyHint: 'interactive' }); } catch { this.ctx = new AC(); }
      this.chain = buildChain(this.ctx, this.ctx.destination);
      this.chain.master.gain.value = 0.855 * 2 * this.volume;
    }

    return this.ctx;
  }
  setMuted(m) { this.muted = m; if (this.ctx) this.chain.master.gain.setTargetAtTime(m ? 0 : 0.855 * 2 * this.volume, this.ctx.currentTime, 0.015); }
  _play(buf, level, pan, when) {
    const ctx = this.ctx, now = ctx.currentTime;
    this.voices = this.voices.filter((v) => v.end > now);
    if (this.voices.length >= this.maxVoices) return false;
    const ab = ctx.createBuffer(1, buf.length, ctx.sampleRate); ab.getChannelData(0).set(buf);
    const src = ctx.createBufferSource(); src.buffer = ab;
    const g = ctx.createGain(); g.gain.value = level;
    const p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1) * 0.5;
    src.connect(g); g.connect(p); p.connect(this.chain.bus);
    src.start(when);
    this.voices.push({ end: when + ab.duration, source: src });
    return true;
  }
  /**
   * A card folding. size 0..1, up = rising, pan -1..1, distance in your world units (falloff = half-gain distance).
   * key: one sound per gesture - every part of one piece (all flaps of a tile, both planes of a tree) passes the same
   * key, and only the first within groupWindow speaks. For "nearest / largest wins", use createFlapCollector().
   */
  flap({ size = 0.5, up = true, pan = 0, distance = 0, seed = null, key = null } = {}) {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return false;
    const now = this.ctx.currentTime + 0.004;
    if (key !== null) { const k = `${key}|${up}`, last = this.keys.get(k); if (last !== undefined && now - last < this.groupWindow) return false; this.keys.set(k, now); if (this.keys.size > 512) this.keys.clear(); }
    if (now < this.next - 0.08) return false; // too soon after the previous flap: stay silent
    const dist = 1 / (1 + (distance / this.falloff) ** 4);
    if (dist < 0.03) return false;
    this.voices = this.voices.filter((v) => v.end > this.ctx.currentTime);
    if (this.voices.length >= this.maxVoices) return false; // refused before it can use up the spacing slot
    const sd = seed ?? hashSeed('flap', this.count++);
    const P = flapParams({ size, up, seed: sd, lastSt: this.lastSt }, this.flapVoicing);
    this.lastSt = P.st;
    const buf = synthFlap({ size, up, pitch: P.pitch, dur: P.dur, seed: P.synthSeed, air: clamp(distance / (this.falloff * 2), 0, 1), sr: this.ctx.sampleRate }, this.flapVoicing);
    const when = Math.max(now, this.next);
    const r = mulberry32(P.synthSeed ^ 0xabc)();
    this.next = when + this.spacing + (r * 2 - 1) * this.spacingJitter;
    return this._play(buf, P.level * dist, pan, when);
  }
  /** A footstep (very quiet by design: repeated sounds must sit far below single events). */
  step({ surface = 'grass', foot = 0, pan = 0, seed = null } = {}) {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return false;
    const { buf, level } = synthStep({ surface, foot, seed: seed ?? hashSeed('step', this.count++), sr: this.ctx.sampleRate });
    return this._play(buf, level, pan + (foot ? 0.07 : -0.07), this.ctx.currentTime + 0.004);
  }
}


return PaperSound;})();

const T=THREE, tau=Math.PI*2, clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const smooth=v=>(v=clamp(v),v*v*(3-2*v));
let seed=27319;function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
const {renderer,camera:cam,canvas}=folio;
const K=window.XinsuiKinetics;
const {live,wake,isReturnEdge}=input;
const timings={started:performance.now(),cost:[],slices:0,longest:0};
let slice=timings.started;
async function yieldToReader(){
 // Scroll gestures may continue after pointercancel through native
 // momentum. Suspend background uploads until a quiet frame or a
 // positive request to open. The letter remains fully interactive.
 while(input.scrolling?.()&&!renderer.getContext().isContextLost())await new Promise(requestAnimationFrame);
 slice=performance.now();
}
// Yield a real task boundary, not a Promise microtask, so the text viewport
// and a requested change of direction remain responsive on first open.
async function breathe(label){
 const now=performance.now(),ms=now-slice;
 if(input.scrolling?.())return yieldToReader();
 if(label)timings.cost.push([label,Math.round(now-timings.started)]);
 if(ms<(input.handlingPaper()?3:6)&&!navigator.scheduling?.isInputPending?.())return;
 timings.longest=Math.max(timings.longest,Math.round(ms));
 timings.slices++;
 if(window.scheduler?.yield)await window.scheduler.yield();
 else await new Promise(resolve=>setTimeout(resolve,0));
 slice=performance.now();
}

const button=document.querySelector('#toggle');
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=T.VSMShadowMap;
// In this offline Three.js build the directional shadow map is RGBA-packed.
// Measure the gap to nearby blockers to soften only the lifted paper's shadow.
function paperShadows(){
 const chunk=T.ShaderChunk.shadowmap_pars_fragment;
 const sample='shadow = texture2DCompare( shadowMap, shadowCoord.xy, shadowCoord.z );';
 const replacement=`
 vec2 uv = shadowCoord.xy;
 float receptor = shadowCoord.z;
 float blocked = 0.0, depthSum = 0.0;
 for(int i=0;i<7;i++){
  float a=float(i)*2.39996;vec2 offset=vec2(cos(a),sin(a))*sqrt((float(i)+.5)/7.0);
  float z=unpackRGBAToDepth(texture2D(shadowMap,uv+offset*.014));
  if(z<receptor){blocked+=1.0;depthSum+=z;}
 }
 if(blocked>.5){
  float radius=clamp((receptor-depthSum/blocked)*.36,.00053,.020);
  float total=0.0;
  for(int i=0;i<12;i++){float a=float(i)*2.39996+.345;vec2 offset=vec2(cos(a),sin(a))*sqrt((float(i)+.5)/12.0);
   total+=texture2DCompare(shadowMap,uv+radius*offset,receptor);}
  shadow=total/12.0;
 }`;
 if(chunk.includes(sample)){T.ShaderChunk.shadowmap_pars_fragment=chunk.replace(sample,replacement);renderer.shadowMap.type=T.BasicShadowMap}
}
paperShadows();
// Finite paper lantern radii keep the warm bounce smooth near a shop counter.
T.ShaderChunk.lights_pars_begin=T.ShaderChunk.lights_pars_begin.replace("pow( lightDistance, decayExponent ), 0.01","pow( lightDistance, decayExponent ), 0.56");

const scene=new T.Scene(),book=new T.Group();scene.add(book);
const hemiLight=new T.HemisphereLight(0xfff9f0,0xf0e1ce,1.08);scene.add(hemiLight);
const reverseKey=new T.DirectionalLight(0x90d6ed,.57);reverseKey.position.set(1,3,-7);scene.add(reverseKey);
const sun=new T.DirectionalLight(0xc8d9ff,1.22);sun.position.set(-7,7,4);sun.castShadow=true;
const shadowSide=Math.min(innerWidth,innerHeight)<600?1280:1792;
sun.shadow.mapSize.set(shadowSide,shadowSide);Object.assign(sun.shadow.camera,{left:-8,right:8,top:8,bottom:-8});sun.shadow.radius=4.1;sun.shadow.blurSamples=9;sun.shadow.camera.far=30;sun.shadow.camera.updateProjectionMatrix();sun.shadow.normalBias=.009;sun.shadow.bias=-.0003;scene.add(sun);
function canvas2(w,h){let c=document.createElement('canvas');c.width=w;c.height=h;return c.getContext('2d')}
function tex(g){let t=new T.CanvasTexture(g.canvas);t.colorSpace=T.SRGBColorSpace;t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());return t}
function poly(g,points,color,stroke){g.beginPath();points.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));if(color){g.closePath();g.fillStyle=color;g.fill()}if(stroke){g.strokeStyle=stroke;g.stroke()}}
function circ(g,x,y,r,color,stroke){g.beginPath();g.arc(x,y,r,0,tau);if(color){g.fillStyle=color;g.fill()}if(stroke){g.strokeStyle=stroke;g.stroke()}}
function grain(g,n){
 const w=g.canvas.width,h=g.canvas.height;
 const paths=Array.from({length:8},()=>new Path2D());
 for(let i=0;i<n;i++){
  const x=rand()*w,y=rand()*h,base=rand()<.5?0:4;
  const path=paths[base+Math.floor(rand()*4)];
  path.moveTo(x,y);path.lineTo(x+rand()*5,y+rand()*2-1);
 }
 for(let i=0;i<8;i++){
  g.strokeStyle=i<4?'rgba(72,34,23,.13)':'rgba(255,248,219,.2)';
  g.lineWidth=.625+(i%4)*.25;g.stroke(paths[i])
 }
}
const cream='#fff0cf',gold='#eac887',wine='#8f2831',ink='#194340',teal='#42706b',snow='#fff3de';
function textAt(g,s,x,y,size,color,font='Songti SC',weight='normal'){g.textAlign='center';g.fillStyle=color;g.font=weight+' '+size+'px "'+font+'",serif';g.fillText(s,x,y)}
// Printed on three stocks. A window in the red face reveals the recessed
// landscape. Its gilded cut edge and lettering pick up the same key light.
const joints={bridgeGap:0,lightError:0,underpass:1};
const riverBends=[
 [462,710,671,745,695,629],[710,563,666,518,724,463],
 [780,408,877,442,879,353],[882,291,819,260,862,210],
 [899,162,867,134,881,91],[885,74,927,70,931,93],
 [951,152,968,174,930,226],[900,276,963,301,953,365],
 [938,449,1013,414,1011,497],[1010,556,935,573,988,632],
 [1077,727,1405,614,1456,761],[1493,870,1198,866,1090,900],
 [966,942,845,944,724,923],[604,910,459,903,462,804]
];
let waterOutline;
async function inside(){
 const g=canvas2(1680,1050);g.fillStyle='#dae0ea';g.fillRect(0,0,1680,1050);
 for(let j=0;j<12;j++){let y=70+83*j;g.beginPath();g.moveTo(0,y);for(let x=0;x<=1680;x+=15)g.lineTo(x,y+13*Math.sin(x*.009+j)+8*Math.sin(x*.019-j));g.strokeStyle='#b59d7f35';g.stroke()}
 g.lineWidth=2;for(let n of [15,24]){g.strokeStyle='#945f44';g.strokeRect(n,n,1680-2*n,1050-2*n)}
 // Snow-softened paving connects both quays to the shop thresholds.
 for(const points of [[[195,467],[274,514],[415,561],[473,650],[540,723]],
 [[540,723],[623,654],[673,514],[581,434],[544,342]],
 [[1135,679],[1223,650],[1310,625],[1404,659]],
 [[1135,679],[1117,548],[1080,435],[1062,370]],
 [[1360,624],[1450,492],[1423,378],[1385,333]]]){
  for(let seg=1;seg<points.length;seg++){
   const [x,y]=points[seg-1],[xx,yy]=points[seg],d=Math.hypot(xx-x,yy-y),a=Math.atan2(yy-y,xx-x),count=Math.ceil(d/16);
   for(let j=0;j<count;j++){const u=j/count;g.save();g.translate(x+(xx-x)*u,y+(yy-y)*u);g.rotate(a);
    for(let row=-1;row<=1;row++){const bx=(row%2)*4,by=row*11+2*Math.sin(j*.96);
    poly(g,[[bx-6,by-4],[bx+6,by-4],[bx+8,by],[bx+5,by+5],[bx-7,by+4]],j%3?'#b7b3a4':'#c6bfac');poly(g,[[bx-6,by-3],[bx+5,by-4]],null,'#efe8ce')}
    g.restore()}
  }
 }
 // The scalloped banks are block-printed continuously across the fold.
 const pond=new Path2D();pond.moveTo(462,804);for(const segment of riverBends)pond.bezierCurveTo(...segment);pond.closePath();
 waterOutline=pond;
 g.lineWidth=24;g.strokeStyle='#b9905f';g.stroke(pond);g.lineWidth=16;g.strokeStyle=cream;g.stroke(pond);g.fillStyle='#416576';g.fill(pond);g.save();g.clip(pond);
 const deep=g.createLinearGradient(650,460,930,900);deep.addColorStop(0,'#326f70');deep.addColorStop(.42,'#193f52');deep.addColorStop(.75,'#175064');deep.addColorStop(1,'#47857f');g.fillStyle=deep;g.fill(pond);
 for(let i=0;i<710;i++){
 const x=455+rand()*895,y=420+rand()*520,r=1+rand()*4;g.fillStyle=i%2?'#253d473c':'#b8bc9970';g.beginPath();g.ellipse(x,y,r,r*.58,.21,0,tau);g.fill();
 }
 for(let i=0;i<142;i++){let x=445+rand()*905,y=425+rand()*515;g.beginPath();g.moveTo(x,y);g.bezierCurveTo(x+9,y-3,x+15,y+2,x+26+rand()*26,y-2);g.strokeStyle=i%4?'#aecbb744':'#e7cf9b66';g.lineWidth=1.35;g.stroke()}
 g.restore();
 // A trail of pressed plum petals tapers from the garden to the water.
 for(let i=0;i<163;i++){
  const x=1323+Math.sin(i*96.33)*(54+i*.61)-i*1.19,y=404+i*1.26+Math.cos(i*5.96)*62;
  g.beginPath();g.ellipse(x,y,1.5+i%4,1+i%2,i*1.26,0,tau);g.fillStyle=['#ba3e55b0','#f075708f','#a7293d94'][i%3];g.fill();
 }
 // Snow-covered landing stones carry the bridge ends and the two groups of visitors.
 for(let [x,y,rx,ry,a] of [[529,741,100,109,.44],[1120,682,82,62,-.20]]){
 g.save();g.translate(x,y);g.rotate(a);g.beginPath();g.ellipse(0,4,rx,ry,0,0,tau);g.fillStyle='#ccb597';g.fill();g.beginPath();g.ellipse(0,0,rx,ry,0,0,tau);g.fillStyle='#e9e7d6';g.fill();g.restore()}
 for(let i=0;i<320;i++){let x=45+rand()*1590,y=45+rand()*945;if(!g.isPointInPath(pond,x,y)){g.lineWidth=1;poly(g,[[x,y],[x+3+rand()*10,y+1]],null,'#b39b735d')}}
 // Little paired boot prints lead from the tea shop down to the ice.
 for(const [x,y,dx,dy] of [[280,670,11,4],[1310,803,8,-6],[960,448,7,3]]){
 for(let j=0;j<13;j++){const xx=x+j*dx,yy=y+j*dy+5*Math.sin(j*.53)+(j%2)*5;g.beginPath();g.ellipse(xx,yy,4,2.2,-.38,0,tau);g.fillStyle='#93a2a399';g.fill()}}
 // Foil is printed into the corners like an endpaper. Keep the water-facing
 // margins quiet so the snowbank still reads as a shoreline.
 g.save();g.lineJoin='round';g.lineCap='round';
 for(const [cx,cy,sx,sy] of [[30,30,1,1],[1650,30,-1,1],[30,1020,1,-1],[1650,1020,-1,-1]]){
  g.save();g.translate(cx,cy);g.scale(sx,sy);
  for(let k=0;k<3;k++){
   g.strokeStyle=['#aa967398','#c2a574ad','#e4c998dd'][k];g.lineWidth=2.4-k*.40;
   g.beginPath();g.moveTo(1+k*5,89-k*12);g.lineTo(1+k*5,3+k*5);g.lineTo(155-k*21,3+k*5);g.stroke();
  }
  for(let j=0;j<4;j++){const xx=22+j*20,yy=44-5*j;
   g.beginPath();g.moveTo(xx-8,yy+9);g.bezierCurveTo(xx-16,yy+3,xx-7,yy-8,xx+3,yy-4);g.bezierCurveTo(xx+8,yy-16,xx+25,yy-11,xx+17,yy-1);
   g.bezierCurveTo(xx+12,yy+7,xx+2,yy+1,xx+8,yy-3);g.strokeStyle='#b2996e9c';g.lineWidth=2;g.stroke()}
  g.restore();
 }
 g.restore();
 // A tiny two-character vermilion seal in the margin.
 g.save();g.translate(1490,965);g.rotate(-.047);
 g.fillStyle='#ab3c30';g.fillRect(-14,-24,28,48);
 g.strokeStyle='#eac098';g.lineWidth=1.35;g.strokeRect(-12,-22,24,44);
 textAt(g,'安',0,-4,18,'#fff0cd');textAt(g,'康',0,16,18,'#fff0cd');g.restore();
 textAt(g,'愿 新 岁 · 常 团 圆' ,1320,976,31,'#803a31');textAt(g,'二 〇 二 七',234,976,27,'#803a31');
 await breathe('river print');
 stock(g,44000);await breathe('paper stock');
 grain(g,62000);await breathe('paper grain');
 return g;
}
function material(color,map=null,unlit=false){let C=unlit?T.MeshBasicMaterial:T.MeshLambertMaterial;return new C({color,map,side:T.DoubleSide,...(unlit?{}:{flatShading:true})})}
const fibers=canvas2(128,128);fibers.fillStyle='#fffdf6';fibers.fillRect(0,0,128,128);grain(fibers,850);stock(fibers,320);const fiber=tex(fibers);
const mats=new Map();function paper(c){if(c?.isMaterial)return c;if(!mats.has(c))mats.set(c,material(c,fiber));return mats.get(c)}
function mesh(p,geo,mat,x=0,y=0,z=0){let o=new T.Mesh(geo,mat);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;p.add(o);return o}
function group(p,x=0,y=0,z=0){let o=new T.Group();p.add(o);o.position.set(x,y,z);return o}
function box(p,x,y,z,w,h,d,c){return mesh(p,new T.BoxGeometry(w,h,d),typeof c==='string'?paper(c):c,x,y,z)}
function face(p,pts,c){let v=[];for(let i=1;i<pts.length-1;i++)v.push(...pts[0],...pts[i],...pts[i+1]);let b=new T.BufferGeometry();b.setAttribute('position',new T.Float32BufferAttribute(v,3));b.computeVertexNormals();return mesh(p,b,paper(c))}
function rod(p,a,b,r,c,n=5){let A=new T.Vector3(...a),B=new T.Vector3(...b),axis=B.clone().sub(A);let o=mesh(p,new T.CylinderGeometry(r,r,axis.length(),n),paper(c));o.position.copy(A.add(B).multiplyScalar(.5));o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize());return o}
const pages=[group(book),group(book)],pops=[],ins=await inside();
for(let i=0;i<2;i++){let sign=i?1:-1,p=pages[i],x=sign*3;box(p,x,-.086,0,6,.12,7.5,'#e8dac6');box(p,x,-.015,0,5.96,.07,7.46,'#d9b481');
 const half=canvas2(840,1050);half.drawImage(ins.canvas,i*840,0,840,1050,0,0,840,1050);let surf=mesh(p,new T.PlaneGeometry(5.994,7.46),material('white',tex(half)),x,.024,0);surf.rotation.x=-Math.PI/2;
}
// Four exposed stocks follow the exact printed outline. Clip each face at the
// gutter so turning the left leaf cannot pull the right bank out of register.
function cutShore(){
 const rim=new T.CurvePath();let a=new T.Vector2(462,804);
 for(const [bx,by,cx,cy,dx,dy] of riverBends){
  const end=new T.Vector2(dx,dy);rim.add(new T.CubicBezierCurve(a,new T.Vector2(bx,by),new T.Vector2(cx,cy),end));a=end;
 }
 const sections=[],count=336,colors=['#728b8d','#adbbba','#d1d9d0','#e4e6d9'],layers=pages.map(()=>colors.map(()=>[]));
 for(let i=0;i<count;i++){
  const u=i/count,at=rim.getPointAt(u),tangent=rim.getTangentAt(u),ox=tangent.y,oz=-tangent.x;
  const x=(at.x-840)*12/1680,z=(at.y-525)*7.46/1050;
  const bump=.5+.5*Math.sin(u*tau*9+.7)*Math.cos(u*tau*4);
  sections.push([[-.034,.035],[-.015,.056],[.009,.066],[.036+.027*bump,.071+.021*bump],[.087+.051*bump,.029]].map(([offset,y])=>[x+ox*offset,y,z+oz*offset]));
 }
 function addHalf(poly,side,to){
  const keep=[];
  for(let i=0;i<poly.length;i++){
   const a=poly[i],b=poly[(i+1)%poly.length];if(side*a[0]>=0)keep.push(a);
   if(a[0]*b[0]<0){const t=a[0]/(a[0]-b[0]);keep.push([0,a[1]+t*(b[1]-a[1]),a[2]+t*(b[2]-a[2])])}
  }
  for(let j=1;j<keep.length-1;j++)to.push(...keep[0],...keep[j],...keep[j+1]);
 }
 for(let i=0;i<count;i++){const a=sections[i],b=sections[(i+1)%count];
  for(let k=0;k<4;k++){const quad=[a[k],b[k],b[k+1],a[k+1]];for(let j=0;j<2;j++)addHalf(quad,j?1:-1,layers[j][k])}}
 layers.forEach((strips,j)=>strips.forEach((verts,k)=>{const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));geo.computeVertexNormals();mesh(pages[j],geo,material(colors[k]))}));
}
cutShore();
await breathe("bank edges");
for(let i=0;i<2;i++){
 const side=i?1:-1;
 box(pages[i],side*3,-.178,0,5.988,.058,7.49,material('#d9b481',null,true));
 box(pages[i],side*3,-.209,0,5.986,.009,7.487,'#e8dac6');
}
function pop(x,z,delay,angle=0,which=x<0?0:1){let pivot=group(pages[which],x,.03,z),inner=group(pivot);inner.rotation.y=angle;pops.push({pivot,delay});return inner}
function wallInk(name,red){return name==='书舍'?'#e4dfcd':name==='织坊'?'#30473e':red?'#84281f':'#793027'}
function facade(w,h,name,style){
 const g=canvas2(512,384);g.fillStyle=wallInk(name,style);g.fillRect(0,0,512,384);
 for(let i=0;i<120;i++){let x=rand()*512,y=rand()*384;g.fillStyle='#633a291a';g.fillRect(x,y,7+rand()*23,1.3)}
 g.fillStyle='#391f24';for(let x of [10,164,335,490])g.fillRect(x,0,12,384);g.fillRect(0,342,512,16);g.fillRect(0,29,512,13);
 for(let [x,y,w,h] of [[42,104,100,151],[365,104,100,151],[194,109,121,275]]){
 g.shadowColor='#57382988';g.shadowBlur=4;g.shadowOffsetX=3;g.shadowOffsetY=4;g.fillStyle='#68483b';g.fillRect(x-7,y-7,w+14,h+14);g.shadowBlur=g.shadowOffsetX=g.shadowOffsetY=0;g.fillStyle='#f6d9a6';g.fillRect(x-6,y-6,w+5,3);const light=g.createLinearGradient(0,y,0,y+h);light.addColorStop(0,'#ffcf69');light.addColorStop(.62,'#fff4ba');light.addColorStop(1,'#eea75b');g.fillStyle=light;g.fillRect(x,y,w,h);
 g.fillStyle='#4f2920';for(let j=1;j<4;j++)g.fillRect(x+j*w/4-2,y,4,h);for(let yy of [y+18,y+31,y+h*.69,y+h*.8])g.fillRect(x,yy,w,4);if(h>200){g.fillStyle='#94503b';g.fillRect(x,y+h*.63,w,h*.37);g.strokeStyle=gold;g.strokeRect(x+8,y+h*.68,w-16,h*.26)}}
 g.fillStyle='#315552';g.fillRect(176,43,158,52);g.strokeStyle=gold;g.strokeRect(181,48,148,42);textAt(g,name,254,80,31,cream);
 if(name!=='春茶')for(let x of [159,337]){g.fillStyle='#af3436';g.fillRect(x,109,19,216);[...(x<200?'福到万家':'春回大地')].forEach((s,j)=>textAt(g,s,x+9,142+46*j,16,gold))}
 stock(g,8000);grain(g,6500);return material('white',tex(g))}
const lanternHalo=(()=>{
 const c=canvas2(64,64),wash=c.createRadialGradient(32,32,0,32,32,32);
 wash.addColorStop(0,'#ffd18280');wash.addColorStop(.42,'#ff872933');wash.addColorStop(1,'#fa681600');
 c.fillStyle=wash;c.fillRect(0,0,64,64);
 return new T.SpriteMaterial({map:tex(c),depthWrite:false,transparent:true,blending:T.AdditiveBlending});
})();
function lantern(p,x,y,z,r,sky=false){
 let o=group(p,x,y,z);const segments=8;
 let geo=new T.LatheGeometry((sky?[[.55,-.87],[.89,-.55],[1,.65],[.78,.98]]:[[.45,-.87],[.87,-.64],[1,0],[.82,.64],[.45,.85]]).map(([x,y])=>new T.Vector2(x*r,y*r)),segments);
 const colors=sky?['#ffdf9e','#ffad69']:['#f48151','#bf413b'];geo.clearGroups();const per=geo.index.count/segments;for(let i=0;i<segments;i++)geo.addGroup(i*per,per,i%2);mesh(o,geo,colors.map(c=>{const m=material(c,null,true);m.userData.foil=true;return m}));
 for(let sign of [-1,1]){mesh(o,new T.CylinderGeometry(r*.51,r*.52,r*.14,8),paper(gold),0,sign*r*.86,0)}
 if(sky){for(let j=0;j<8;j++){let a=tau*j/8;rod(o,[Math.sin(a)*r*.87,-r*.55,Math.cos(a)*r*.87],[Math.sin(a)*r,r*.65,Math.cos(a)*r],r*.022,'#cc8350')}mesh(o,new T.OctahedronGeometry(r*.25),material('#fff3bd',null,true),0,-r*.82,.01)}
 if(!sky){
  rod(o,[0,-r*.92,0],[0,-r*1.7,0],r*.085,'#c65b37');
  const warm=new T.Sprite(lanternHalo);
  warm.scale.setScalar(r*4.35);warm.position.z=r*.73;o.add(warm);
 }return o}
function spill(p,w,d){
 let g=canvas2(128,128),grad=g.createRadialGradient(64,60,2,64,64,64);grad.addColorStop(0,'#ffb848a8');grad.addColorStop(.52,'#ffcd6680');grad.addColorStop(1,'#ffd47e00');g.fillStyle=grad;g.fillRect(0,0,128,128);
 let m=new T.MeshBasicMaterial({map:tex(g),transparent:true,depthWrite:false});let o=mesh(p,new T.PlaneGeometry(w*1.6,d*1.7),m,0,.016,d*.7);o.rotation.x=-Math.PI/2;o.castShadow=false;return o;
}
function stall(x,z,a){
 let p=pop(x,z,.42,a);p.parent.userData.site=x<0?'花灯':'灯市';p.scale.setScalar(x<0?.895:.79);box(p,0,.26,0,.88,.45,.44,oxblood);box(p,0,.51,0,.98,.08,.54,'#e9c48b');
 for(let xx of [-.42,.42])rod(p,[xx,0,0],[xx,.99,0],.025,'#805341');
 counter(p);const hood=group(p,0,.937,0);
 sweptRoof(hood,.932,.53,.226,null,'摊');
 box(p,0,.831,.239,.986,.103,.039,spruce);
 box(p,0,.779,.26,1.01,.016,.018,rimGold);
 for(let k=-3;k<=3;k++)mesh(p,new T.OctahedronGeometry(.028),brass,k*.137,.832,.269);
 for(let i=0;i<5;i++){let a=(i-2)*.145;mesh(p,new T.OctahedronGeometry(.082),paper(i%2?'#ebaa59':'#d35b46'),a,.605,.121)}
}
// The closed layers fit behind the front cover. Distances are in book units.
// Stock: .018 cut card, .009 appliqué, .024 roof stock. Ink: vermilion, spruce,
// warm gold over pearl-grey snow. Four-bar walls carry each roof deck; the two
// bridge leaves share one spine apex. All moving leaves retain their dimensions.
const HALF=Math.PI/2;
const rigs=[];
const edgeMat=paper('#ab8c74');
function cut(parent,outline,front,thickness=.018,holes=[]){
 const shape=new T.Shape();outline.forEach(([x,y],i)=>i?shape.lineTo(x,y):shape.moveTo(x,y));shape.closePath();
 for(const pts of holes){const hole=new T.Path();pts.forEach(([x,y],i)=>i?hole.lineTo(x,y):hole.moveTo(x,y));hole.closePath();shape.holes.push(hole)}
 const geo=new T.ExtrudeGeometry(shape,{depth:thickness,bevelEnabled:false,curveSegments:1});
 const pos=geo.attributes.position,uv=geo.attributes.uv;
 let xs=outline.map(v=>v[0]),ys=outline.map(v=>v[1]),l=Math.min(...xs),r=Math.max(...xs),b=Math.min(...ys),t=Math.max(...ys);
 for(let i=0;i<pos.count;i++)uv.setXY(i,(pos.getX(i)-l)/(r-l||1),(pos.getY(i)-b)/(t-b||1));
 geo.translate(0,0,-thickness/2);return mesh(parent,geo,[typeof front==='string'?paper(front):front,edgeMat]);
}
const glue=new Map();
function tab(parent,x,z,w,dir=1){
 let p=glue.get(parent);
 if(!p){p=group(parent);glue.set(parent,p)}
 let leaf=cut(p,[[-w/2,0],[w/2,0],[w*.39,.14],[-w*.39,.14]],'#d9c3a5',.012);leaf.rotation.x=dir*Math.PI/2;leaf.position.set(x,.007,z);
 box(p,x,.015,z,w,.007,.018,'#937658');box(p,x,.016,z+.014*dir,w,.006,.009,'#fff0d6')}
function sheetRect(p,w,h,mat,thickness){return cut(p,[[-w/2,0],[w/2,0],[w/2,h],[-w/2,h]],mat,thickness)}
function stock(g,n){
 // Broad changes in pulp density survive the macro view, while individual fibres
 // are visible only when a card fills the frame. Keep this pattern on the stock.
 const m=canvas2(34,34),im=m.createImageData(34,34);
 for(let i=0;i<im.data.length;i+=4){const v=rand();im.data[i]=v<.5?88:251;im.data[i+1]=v<.5?71:243;im.data[i+2]=v<.5?72:217;im.data[i+3]=Math.round(18+rand()*22)}
 m.putImageData(im,0,0);g.save();g.imageSmoothingEnabled=true;g.globalAlpha=.68;g.drawImage(m.canvas,0,0,g.canvas.width,g.canvas.height);g.restore();

 // Long, sparse pulp inclusions sit above a fine, non-directional stock tooth.
 const w=g.canvas.width,h=g.canvas.height;
 const grains=Array.from({length:8},()=>new Path2D());
 for(let i=0;i<n;i++){
  const x=rand()*w,y=rand()*h,len=2+rand()*10,a=rand()*Math.PI;
  const strand=grains[(i%3?0:4)+Math.floor(rand()*4)];
  strand.moveTo(x,y);strand.quadraticCurveTo(x+len*.45,y+.7,x+Math.cos(a)*len,y+Math.sin(a)*len*.47);
 }
 for(let i=0;i<8;i++){
  g.lineWidth=.56+.2125*(i%4);
  g.strokeStyle=i<4?'#533e3616':'#fff9e363';
  g.stroke(grains[i]);
 }
}
// A four-sided folded canopy. Its upper ring fits the next storey or closes
// into a short ridge. All four faces share the same diagonal profiles.
const agedGold=material('#ab783e',null,true),rimGold=material('#d6a059',null,true),brass=material('#fac465',null,true);
// All shared foil swatches must exist before the very first mesh is batched.
const goldLeaf=material('#e9ae55',null,true),bright=material('#fff1ae',null,true);
for(const metal of [agedGold,rimGold,brass,goldLeaf,bright])metal.userData.foil=true;
const dyed=material('white',fiber),foil=material('white',null,true);
foil.onBeforeCompile=program=>{
 program.vertexShader='varying vec3 lacquerNorm, lacquerDir, lacquerWorld;\n'+program.vertexShader.replace('#include <begin_vertex>',`
 #include <begin_vertex>
 lacquerNorm=normalize(normalMatrix*normal);
 lacquerDir=normalize(-(modelViewMatrix*vec4(position,1.)).xyz);
 lacquerWorld=(modelMatrix*vec4(position,1.)).xyz;`);
 program.fragmentShader='varying vec3 lacquerNorm,lacquerDir,lacquerWorld;\n'+program.fragmentShader.replace('#include <opaque_fragment>',`
  vec3 N=normalize(lacquerNorm),V=normalize(lacquerDir);
  float grazing=1.-abs(dot(N,V));
  float glint=pow(abs(dot(N,normalize(V+vec3(-.44,.71,.44)))),12.);
  float brushed=.91+.075*sin(lacquerWorld.x*13.+lacquerWorld.y*7.+V.x*17.);
  outgoingLight*=brushed+.27*grazing+.58*glint;
  outgoingLight+=vec3(.26,.19,.13)*glint;
  #include <opaque_fragment>`);
};
dyed.vertexColors=foil.vertexColors=true;
const spruce=paper('#153c3d'),oxblood=paper('#772721'),lac=paper('#ab3524');
const snowInk=paper('#ecefe5'),turquoise=paper('#32716a');
const flues=[];
function sweptRoof(parent,width,depth,height,above,style){
 const canopy=group(parent),small=style==='摊',over=small?.09:style==='书舍'?.125:.19;
 const X=width/2+over,Z=depth/2+over*.91;
 const A=above?above[0]/2+.018:small?.15:width*(style==='年糕'?.27:.187);
 const B=above?above[2]/2+.013:small?.083:.018;
 const lift=small?.078:above?.12:style==='书舍'?.10:style==='年糕'?.157:.18;
 const V=(edge,t,u,offset=0)=>{
  const x=A+(X-A)*t,z=B+(Z-B)*t,along=u*2-1;
  const y=.026+height*(1-t)**(above?1.65:2.1)+lift*t**2.6*along**4+offset;
  return [[along*x,y,z],[x,y,-along*z],[-along*x,y,-z],[-x,y,along*z]][edge];
 };
 for(let s=0;s<4;s++){
  const N=small?8:s%2?10:16;
  const stops=[0,.18,.38,.565,.74,.88,1];
  for(let n=0;n<N;n++){
   const a=n/N,b=(n+1)/N;
   for(let k=0;k<6;k++){
    const t=stops[k],p=stops[k+1];
    face(canopy,[V(s,t,a),V(s,t,b),V(s,p,b),V(s,p,a)],k>=4?(k===5?spruce:jade):snowInk);
    if(n%2===0)rod(canopy,V(s,t,a,.007),V(s,p,a,.007),n===0?.022:.008,n===0?spruce:k<4?paper('#a6bbbf'):turquoise,5);
    if(n===0)rod(canopy,V(s,t,a,.029),V(s,p,a,.029),.006,rimGold);
   }
   const lip=small?.058:.096;
   face(canopy,[V(s,1,a),V(s,1,b),V(s,1,b,-lip),V(s,1,a,-lip)],coal);
   rod(canopy,V(s,1,a,-.014),V(s,1,b,-.014),small?.008:.012,rimGold);
   rod(canopy,V(s,1,a,-lip),V(s,1,b,-lip),.011,lac);
   // Close the soffit to a small timber ring on the wall plate.
   face(canopy,[V(s,1,a,-lip),V(s,1,b,-lip),V(s,.71,b,-.058),V(s,.71,a,-.058)],oxblood);
   if(n%2===0)rod(canopy,V(s,.72,a,-.067),V(s,1,a,-lip),.014,lac);
  }
  const root=V(s,1,0),[x,y,z]=root,tip=[x*1.065,y+lift*.56,z*1.065];
  rod(canopy,root,tip,.019,rimGold);
  mesh(canopy,new T.OctahedronGeometry(small?.021:.031),brass,...tip);
  rod(canopy,[x,y-.032,z],[x,y-.153,z],.006,rimGold);
  mesh(canopy,new T.OctahedronGeometry(small?.033:.049),brass,x,y-.158,z);
  rod(canopy,[x,y-.185,z],[x,y-.256,z],.012,lac);
 }
 if(!above){
  const y=height+.044;
  box(canopy,0,y,0,A*2+.05,.073,2*B+.065,spruce);
  box(canopy,0,y+.043,0,A*2+.066,.019,B*2+.044,rimGold);
  for(const d of [-1,1]){
   const a=[A*d,y,0],b=[(A+.087)*d,y+.054,0],c=[(A+.121)*d,y+.137,0];
   rod(canopy,a,b,.036,spruce);rod(canopy,b,c,.022,rimGold);
   mesh(canopy,new T.OctahedronGeometry(.028),brass,...c);
  }
  if(style==='听雪'||style==='织坊'){
   rod(canopy,[0,y,0],[0,y+.212,0],.018,rimGold);
   for(let j=0;j<3;j++)mesh(canopy,new T.OctahedronGeometry(.069-j*.016),brass,0,y+.063+j*.06,0);
  }
 }
 if(style==='春茶'||style==='听雪'){
  const vx=style==='春茶'?-.26:-.237,vz=style==='春茶'?-.26:-.235;
  const h=height+.11;
  const flue=group(canopy,vx,0,vz);
  box(flue,0,(h+.056)/2,0,.118,h-.056,.112,'#495753');
  for(const side of [-1,1]){
   box(flue,side*.047,h+.044,0,.021,.094,.092,'#263d40');
   box(flue,0,h+.033,side*.029,.082,.052,.014,'#15282c');
  }
  box(flue,0,h+.083,0,.159,.029,.157,spruce);
  box(flue,0,h+.11,0,.149,.026,.15,'#d6e1dd');
  flues.push(group(flue,0,h+.097,0));
 }
 box(canopy,0,.01,0,width+.046,.024,depth+.046,oxblood);
 batch(canopy);return canopy;
}
// Recessed panels, columns and a continuous bracket band are mounted on the
// front hinge so the side returns can still fold against their own scores.
// Side screens are built on the outside of each articulated wall half.
// Both halves have independent jambs at the central score.
function flank(panel,sign,out,h,d,level,light){
 const trim=group(panel,-sign*d*.50,h*.513,out*.018);
 const a=d*.64,b=h*.42;
 box(trim,0,0,0,a+.063,b+.068,.022,spruce);
 box(trim,0,0,out*.015,a+.028,b+.029,.016,rimGold);
 box(trim,0,0,out*.027,a,b,.014,light);
 for(const k of [-1,0,1])box(trim,k*a*.253,0,out*.041,.014,b,.014,oxblood);
 for(const k of [-1,1]){
  box(trim,0,k*b*.285,out*.04,a,.016,.017,oxblood);
  box(trim,k*(d*.5-.015),0,0,.031,h*.91,.061,lac);
 }
 for(const yy of [-.421,.327,.395]){
  box(trim,0,h*yy,0,d,.037,.046,spruce);
  box(trim,0,h*yy+.017,out*.027,d,.009,.009,rimGold);
 }
 if(level===0){
  box(trim,0,-h*.309,0,d*.69,h*.122,.028,oxblood);
  box(trim,0,-h*.309,out*.019,d*.57,h*.015,.012,rimGold);
 }
 batch(trim);
}
function counter(p){
 for(const k of [-1,1]){
  box(p,k*.422,.273,.232,.037,.418,.038,lac);
  rod(p,[k*.377,.515,.19],[k*.377,.833,.19],.013,oxblood);
  mesh(p,new T.OctahedronGeometry(.063),brass,k*.38,.681,.212);
 }
 for(const y of [.091,.431,.513])box(p,0,y,.24,.89,.022,.02,rimGold);
 box(p,0,.253,.223,.77,.258,.028,spruce);
 for(let j=-2;j<=2;j++){
  const x=j*.143;
  for(const k of [-1,1]){
   rod(p,[x-.07,.253,.242],[x,.253+k*.089,.242],.006,agedGold);
   rod(p,[x+.07,.253,.242],[x,.253+k*.089,.242],.006,agedGold);
  }
  mesh(p,new T.OctahedronGeometry(.021),brass,x,.253,.25);
 }
}

function arcade(front,w,h,name,level){
 const beam=group(front,0,0,.051);
 const doors=group(beam,0,0,-.024);
 for(const side of [-1,1]){
  const x=side*w*.064;
  box(doors,x,h*.166,0,w*.119,h*.204,.028,oxblood);
  box(doors,x,h*.17,.015,w*.096,h*.127,.013,lac);
  for(const k of [-1,1]){
   box(doors,x,h*(.17+k*.062),.027,w*.091,.009,.009,rimGold);
   box(doors,x+k*w*.045,h*.17,.027,.008,h*.128,.008,rimGold);
  }
  box(doors,x,h*.271,.011,w*.124,.023,.031,spruce);
  mesh(doors,new T.OctahedronGeometry(.017),brass,side*.036,h*.224,.041);
  box(doors,x*.083,h*.492,0,.012,h*.43,.022,oxblood);
 }
 box(beam,0,h*.818,-.006,w*.37,h*.157,.028,spruce);
 for(const k of [-1,1]){
  box(beam,0,h*(.818+.074*k),.012,w*.355,.011,.012,rimGold);
  box(beam,k*w*.18,h*.818,.012,.012,h*.153,.012,rimGold);
 }
 for(const side of [-1,1]){
  for(const u of [.462,.158]){
   const x=w*side*u,r=u>.3?.035:.023;
   rod(beam,[x,.038,0],[x,h,0],r,lac,8);
   for(const yy of [.083,h*.762,h*.886])rod(beam,[x,yy,0],[x,yy+.022,0],r+.007,rimGold,8);
   box(beam,x,.044,0,r*2.6,.088,.094,spruce);
   box(beam,x,h-.081,.018,.102,.061,.117,oxblood);
   box(beam,x,h-.042,.054,.155,.038,.158,turquoise);
   box(beam,x,h-.015,.074,.184,.025,.174,rimGold);
  }
  // Slender octagonal silk lamps with caps and knotted tails.
  if(w>1.02&&name!=='年糕'&&name!=='听雪'){
   const x=side*w*.447,y=h*.64,R=level?.054:.069;
   rod(beam,[x,h-.064,.132],[x,y,.132],.007,rimGold);
   mesh(beam,new T.CylinderGeometry(R*.82,R,.157,8),material('#ff8744',null,true),x,y,.132);
   for(let k=0;k<8;k++){
    const u=Math.sin(k*tau/8)*R,v=Math.cos(k*tau/8)*R;
    rod(beam,[x+u,y-.071,.132+v],[x+.82*u,y+.071,.132+.82*v],.0029,'#b3522e',4);
   }
   for(const sy of [-1,1]){
    mesh(beam,new T.CylinderGeometry(R*.9,R*.9,.026,8),rimGold,x,y+sy*.081,.132);
   }
   rod(beam,[x,y-.081,.132],[x,y-.167,.132],.012,lac);
   const aura=new T.Sprite(lanternHalo);aura.position.set(x,y,.186);aura.scale.setScalar(.38);beam.add(aura)
  }
 }
 box(beam,0,h*.923,0,w+.054,.056,.068,spruce);
 box(beam,0,h*.901,.041,w+.048,.012,.016,rimGold);
 box(beam,0,.041,.009,w+.085,.063,.105,coal);
 box(beam,0,.086,.056,w+.065,.014,.013,rimGold);
 if(level){
  const rail=group(beam,0,.103,.13);
  box(rail,0,-.016,-.042,w+.16,.067,.236,spruce);
  box(rail,0,-.012,.083,w+.17,.017,.018,rimGold);
  for(let n=-4;n<=4;n++){
   const x=n*w*.134;
   box(rail,x,.095,.055,.026,.194,.022,oxblood);
   if(n%2===0)mesh(rail,new T.OctahedronGeometry(.03),brass,x,.209,.055);
  }
  for(const y of [.043,.168])box(rail,0,y,.056,w*1.1,.023,.027,lac);
  box(rail,0,.186,.056,w*1.106,.011,.038,rimGold);
 }
 batch(beam);
}

function floorAnchor(x,z,angle,delay,update){
 const base=group(pages[x<0?0:1],x,.035+delay*.037,z);
 base.rotation.y=angle;
 // The cut stays at full scale and both glue tabs stay at floor level.
 rigs.push({delay,apply:v=>update(base,v)});
 return base;
}
function gusset(base,x,z,h,dir){
 // Two rigid strips meet at a scored knee. Both ends stay glued as the wall rises.
 const fixed=group(base,x,.014,z-dir*.33),strips=[group(fixed),group(fixed)],len=(h+.33)/2;
 for(const s of strips){box(s,0,0,len/2,.105,.012,len,'#c5ad85');box(s,-.043,.009,len/2,.011,.004,len,'#eadbc0')}
 fixed.scale.z=dir;tab(base,x,z-dir*.33,.15);
 return angle=>{
  const dz=h*Math.sin(angle)+.33,dy=h*Math.cos(angle),dist=Math.hypot(dz,dy);
  const offset=Math.sqrt(Math.max(0,len*len-dist*dist*.25)),kz=dz*.5-dy/dist*offset,ky=dy*.5+dz/dist*offset;
  strips[0].rotation.x=-Math.atan2(ky,kz);strips[1].position.set(0,ky,kz);strips[1].rotation.x=-Math.atan2(dy-ky,dz-kz)
 }
}
function binding(){
 // Continuing the two spine scores from the outside of the trifold.
 // The centre seam is a blind stitch below the waterline.
 const spines=[];
 for(const x of [-3,3]){
  const scored=group(book,x,.0241,0);
  for(const z of [-3.55,3.55]){
   const y=.010;
   box(scored,0,y,z,.021,.006,.34,'#967351');
   box(scored,.014,y,z,.008,.006,.34,'#f9ead4');
   box(scored,0,-.072,Math.sign(z)*3.75,.025,.14,.008,'#99704c');
   for(const side of [-1,1])box(scored,side*.019,-.075,Math.sign(z)*3.75,.006,.141,.007,'#edd4a8');
  }
  batch(scored);
  spines.push(scored);
 }
 return t=>{for(const spine of spines)spine.position.y=.0241+.002*(1-t)};
}
const poseBinding=binding();

// Paper stock: cut front wall, translucent mulberry tissue, recessed amber diffuser.
// The frame lips and the six fine lattice bars cast their own short shadows.
function windowPaper(p,w,h,level,side,lamplit){
 const g=canvas2(162,228),gradient=g.createRadialGradient(81+16*side,138,3,82,121,143);
 gradient.addColorStop(0,'#fff2c2');gradient.addColorStop(.38,'#ffdd96');gradient.addColorStop(.80,'#eab36e');gradient.addColorStop(1,'#996747');
 g.fillStyle=gradient;g.fillRect(0,0,162,228);stock(g,3100);grain(g,1700);
 const membrane=new T.MeshBasicMaterial({map:tex(g),color:0xffefcf,transparent:true,opacity:.65,depthWrite:false,side:T.DoubleSide});
 const diffuser=new T.MeshBasicMaterial({color:new T.Color(2.65,1.02,.27)});
 lamplit.push({level,side,membrane,diffuser});
 const inner=mesh(p,new T.PlaneGeometry(w,h),diffuser,0,0,-.043);inner.castShadow=false;
 const pane=mesh(p,new T.PlaneGeometry(w,h),membrane,0,0,-.009);pane.castShadow=false;
 for(let k of [-1,1]){box(p,k*w*.5,0,-.001,.021,h+.028,.019,'#815537');box(p,0,k*h*.5,-.001,w+.02,.023,.019,'#926044')}
}
// A scored link accelerates, crosses upright once, then relaxes onto its stop.
function hingeStroke(u){
 const lift=smooth(u/.76);
 const flex=clamp((u-.53)/.47);
 return lift+.092*Math.sin(flex*2.6*Math.PI)*Math.sin(flex*Math.PI)**2*Math.exp(-2.2*flex);
}

// A tea pier, pots, suspended matchstick blinds and a resting shop cat.
const teaSteam=[],catTails=[],windowPlayers=[];
function teaPier(){
 const corner=group(pages[1],4.36,.047,.82);corner.rotation.y=-.48;
 const pier=group(corner,0,0,.48);pier.userData.site='春茶';
 rigs.push({delay:.23,apply:q=>{
  pier.scale.y=.013+.987*smooth(q/.81);pier.scale.z=.14+.86*smooth(q/.68);
 }});
 for(let n=0;n<12;n++){
  const x=(n-5.5)*.149;
  box(pier,x,.173,.46,.145,.045,.88,n%2?'#9c5941':'#a56442');
 }
 for(const z of [.09,.79]){
  box(pier,0,.126,z,1.91,.066,.079,oxblood);
  for(const x of [-.84,-.29,.29,.84]){
   rod(pier,[x,-.028,z],[x,.173,z],.045,'#66392f',8);
  }
 }
 box(pier,0,.171,.902,1.84,.055,.035,spruce);
 box(pier,0,.19,.925,1.87,.013,.013,rimGold);
 for(const dir of [-1,1]){
  for(let n=0;n<3;n++){
   const x=dir*(.58+n*.163);
   box(pier,x,.33,.87,.029,.28,.031,lac);
   mesh(pier,new T.OctahedronGeometry(.036),rimGold,x,.478,.87);
  }
  for(const y of [.27,.43]){
   box(pier,dir*.74,y,.87,.345,.025,.028,lac);
   box(pier,dir*.898,y,.487,.03,.025,.78,lac);
  }
  rod(pier,[dir*.892,.194,.284],[dir*.892,1.21,.284],.025,oxblood);
  rod(pier,[dir*.892,.975,.284],[dir*.892,.993,.284],.035,rimGold);
 }
 const table=group(pier,-.21,.202,.537);
 for(const x of [-.173,.173])for(const z of [-.104,.104])box(table,x,.083,z,.028,.163,.029,oxblood);
 box(table,0,.166,0,.472,.033,.293,'#713822');
 box(table,0,.181,0,.45,.012,.28,rimGold);
 box(table,0,.188,0,.433,.005,.263,'#b56839');
 for(let j=-5;j<=5;j++)box(table,j*.037,.19,0,.003,.002,.254,'#683c2a');
 const pot=group(table,0,.196,0),clay=paper('#96341b');
 mesh(pot,new T.SphereGeometry(.073,12,7),clay,0,.054,0).scale.y=.78;
 mesh(pot,new T.CylinderGeometry(.048,.057,.018,10),clay,0,.111,0);
 mesh(pot,new T.OctahedronGeometry(.019),brass,0,.131,0);
 rod(pot,[-.05,.051,0],[-.106,.101,0],.017,clay);
 mesh(pot,new T.TorusGeometry(.038,.009,5,13),clay,.073,.066,0);
 for(const side of [-1,1]){
  mesh(table,new T.CylinderGeometry(.049,.043,.009,12),paper('#387575'),side*.16,.193,.019);
  mesh(table,new T.CylinderGeometry(.038,.024,.049,12),paper('#fff6dd'),side*.16,.217,.019);
  mesh(table,new T.CylinderGeometry(.032,.032,.004,12),agedGold,side*.16,.243,.019);
  box(pier,side*.363-.21,.278,.528,.156,.154,.14,spruce);
  box(pier,side*.363-.21,.36,.528,.189,.031,.168,lac);
 }
 for(let j=0;j<9;j++){
  const a=mesh(pier,new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({map:teaMist,transparent:true,depthWrite:false,side:T.DoubleSide}),-.21,.532,.54);
  a.castShadow=a.receiveShadow=false;teaSteam.push(a)
 }
 // Cut the tabby markings as contiguous facets of the curved paper back.
 const cat=group(pier,.423,.206,.638);cat.rotation.y=-.41;
 const ginger=paper('#df803e'),socks=paper('#fff2d2'),stripes=paper('#894326');
 const ring=[-1,-.84,-.56,-.264,-.13,.018,.164,.329,.477,.613,.726,.854,.951,1];
 const at=(i,j)=>{
  const a=j*tau/14,u=ring[i],r=Math.sqrt(Math.max(0,1-u*u));
  return [.167*u+.014*r*Math.sin(a*2),.082+.096*r*Math.cos(a),.107*r*Math.sin(a)]
 };
 for(let i=0;i<ring.length-1;i++)for(let j=0;j<14;j++){
  const crest=Math.cos((j+.5)*tau/14);
  const dye=crest<-.44?socks:crest>-.18&&[3,5,7,9].includes(i)?stripes:ginger;
  const pts=[at(i,j),at(i+1,j),at(i+1,j+1),at(i,j+1)];
  if(i===0)pts.pop();if(i===ring.length-2)pts.splice(1,1);
  face(cat,pts,dye)
 }
 const kitty=group(cat,-.121,.13,.039);kitty.rotation.y=-.034;kitty.rotation.z=.14;
 mesh(kitty,new T.IcosahedronGeometry(.102,1),ginger).scale.set(1.075,.936,1);
 for(const d of [-1,1]){
  const e=mesh(kitty,new T.ConeGeometry(.044,.092,4),ginger,d*.066,.089,.007);e.rotation.z=-.21*d;
  face(kitty,[[d*.043,.069,.041],[d*.098,.062,.029],[d*.076,.119,.029]],'#edac88');
  mesh(cat,new T.SphereGeometry(.037,8,5),socks,-.139+d*.043,.032,.111).scale.z=1.26;
  const closed=[[.021*d,.012,.097],[.041*d,.006,.094],[.061*d,.011,.081]];
  rod(kitty,closed[0],closed[1],.0047,coal);rod(kitty,closed[1],closed[2],.0047,coal);
  mesh(kitty,new T.SphereGeometry(.029,8,5),socks,d*.017,-.023,.09);
  for(let j=0;j<2;j++)rod(kitty,[d*.032,-.022-j*.008,.111],[d*.083,-.009-j*.023,.123],.0017,socks,4);
  face(kitty,[[d*.043,.075,.05],[d*.026,.078,.05],[d*.027,.039,.091]],stripes);
 }
 face(kitty,[[-.009,.084,.048],[.009,.084,.048],[0,.042,.092]],stripes);
 mesh(kitty,new T.OctahedronGeometry(.01),paper('#744230'),0,-.014,.121);
 const tail=group(pier,.542,.263,.657);catTails.push(tail);
 const curl=u=>[.058*Math.sin(u*4.8)-.058*u*u,.024*Math.sin(u*3.4)-.028*u,.148*Math.sin(u*1.73)];
 for(let i=0;i<11;i++)rod(tail,curl(i/11),curl((i+1)/11),.021,i>=9?socks:i%3?ginger:stripes,7);
 batch(tail);
 for(const child of [...tail.children])child.userData.movingTail=true;
 const g=canvas2(96,96),shade=g.createRadialGradient(48,48,1,48,48,48);
 shade.addColorStop(0,'#3c1510d4');shade.addColorStop(.54,'#431a1368');shade.addColorStop(1,'#4c1a1500');
 g.fillStyle=shade;g.fillRect(0,0,96,96);
 const under=new T.MeshBasicMaterial({map:tex(g),transparent:true,depthWrite:false});
 for(const [x,z,w,d] of [[.401,.626,.52,.328],[-.213,.522,.75,.382]]){
  const patch=mesh(pier,new T.PlaneGeometry(w,d),under,x,.198,z);
  patch.rotation.x=-HALF;patch.castShadow=patch.receiveShadow=false;
 }
 batch(pier);
}
const teaMist=(()=>{
 const g=canvas2(64,64),grad=g.createRadialGradient(32,32,0,32,32,31);
 grad.addColorStop(0,'#ffffecda');grad.addColorStop(.51,'#fffce980');grad.addColorStop(1,'#eeeeee00');
 g.fillStyle=grad;g.fillRect(0,0,64,64);return tex(g)
})();
function livingWindows(t,reveal){
 for(let i=0;i<teaSteam.length;i++){
  const o=teaSteam[i],f=(t*.38+i/9)%1;
  o.position.set(-.316-.042*f+.072*Math.sin(f*8.2+t*1.35)*f,.482+.64*f,.537+.074*f);
  o.scale.set(.036+.145*f,.095+.26*f,1);
  o.material.opacity=.64*reveal*Math.sin(Math.PI*f)
 }
 for(const tail of catTails)tail.rotation.y=.238*Math.sin(t*2.15)*Math.pow(.5+.5*Math.cos(t*.88),3);
 for(const {person,phase,width,opacity} of windowPlayers){
  const cycle=(t+phase)%14.3,f=clamp(cycle/4.35);
  person.position.x=(f-.5)*width*.62;
  person.position.y=-.038+.004*Math.cos(t*8.5);
  opacity.opacity=.46*smooth(f*6)*smooth((1-f)*6)*reveal;
  person.visible=opacity.opacity>.001;
 }
}
function passer(inset,w,h,phase){
 const p=group(inset,0,0,.002),m=new T.MeshBasicMaterial({color:0x622b14,transparent:true,opacity:0,depthWrite:false});
 const head=mesh(p,new T.CircleGeometry(.042,12),m,0,.048,0);
 const body=mesh(p,new T.PlaneGeometry(.107,.119),m,0,-.052,0);
 const bun=mesh(p,new T.CircleGeometry(.019,9),m,.018,.099,0);
 for(const obj of [body,head,bun]){obj.castShadow=false;obj.renderOrder=2}
 windowPlayers.push({person:p,phase,width:w,opacity:m});
}
function shopDetails(front,w,h,name,i){
 const p=group(front,0,0,.084);
 if(name==='春茶'){
  // Rolled bamboo blinds. Negative space below the valance frames the tea set.
  for(const sign of [-1,1]){
   const x=sign*w*.3;
   const ribbon=canvas2(72,524);
   ribbon.fillStyle='#a72d23';ribbon.fillRect(0,0,72,524);
   ribbon.lineWidth=2;ribbon.strokeStyle='#d39e53';ribbon.strokeRect(3,3,66,518);
   [...(sign<0?'客至茶香':'春来福满')].forEach((v,j)=>textAt(ribbon,v,36,84+j*119,51,'#ffe0a3','Songti SC','bold'));
   const scroll=mesh(p,new T.PlaneGeometry(.071,h*.486),material('white',tex(ribbon),true),w*sign*.16,h*.463,.014);
   for(const d of [-1,1])box(p,w*sign*.16,h*(.463+d*.244),.018,.081,.012,.012,agedGold);
   for(let j=0;j<8;j++){
    const y=h*.872-j*.022;
    rod(p,[x-.216,y,.106],[x+.216,y,.106],.0096,j%2?'#bd8245':'#e1b567',6);
   }
   for(const dx of [-.136,.136])rod(p,[x+dx,h*.885,.119],[x+dx,h*.725,.119],.008,oxblood);
   rod(p,[x-.236,h*.718,.118],[x+.236,h*.718,.118],.025,'#ac6432',8);
  }
 }
 if(name==='年糕'||name==='听雪'){
  for(const dir of [-1,1]){
   const y=h*.66;
   const x=dir*w*.434;
   rod(p,[x,h*.86,.092],[x,h*.86,.236],.018,spruce);
   for(let j=0;j<2;j++)lantern(p,x,y-j*.204,.213,.083);
  }
 }
 if(name==='云锦'){
  for(let j=-1;j<=1;j++){
   const len=.153+.042*Math.cos(j*2.61),x=j*.132;
   const flag=cut(p,[[-.061,0],[.061,0],[.061,-len],[0,-len-.037],[-.061,-len]],j===0?'#ae4439':'#245b56',.018);
   flag.position.set(x,h*.712,.047);
   box(p,x,h*.712-len+.024,.061,.118,.013,.008,rimGold);
   mesh(p,new T.OctahedronGeometry(.021),brass,x,h*.712-len-.043,.05);
  }
 }
}

async function composeHouse(x,z,angle,levels){
 const stages=[],lamplit=[];let base=floorAnchor(x,z,angle,(z<0?.068:.165)+(x>0?.023:0),(_,v)=>{let y=0,dz=0;
   // The storefronts stand on the same moving quays as their steps.
   const quayHeight=z<0?(x>0?.178:x< -3?.12:.091):0;
   const foot=k=>.025+.975*smooth((lastPoseRise-.12)/(.88*k));
   base.position.y=z<0?.041+(quayHeight+.036)*foot(.68):
     x>3?.047+.196*(.013+.987*smooth((lastPoseRise-.23)/(.77*.81))):.044;
   const ignition=.48+.09*Math.sin(x*2.3)+.06*(z>0);
   const warmth=smooth((v-ignition)/.34);
   for(const {level,side,membrane,diffuser} of lamplit){
    const glow=smooth((v-ignition-level*.069-side*.031)/.25);
    const k=(.15+.85*glow)*(1-level*.09+.05*Math.sin(x+side*2+level));
    membrane.color.setRGB(k,k*.86,k*.66);
    diffuser.color.setRGB(2.19*k,.83*k,.19*k);
   }
   stages.forEach((s,i)=>{
    // Adjacent levels nest in a Z. Each front/back pair is a parallelogram:
    // the roof bearer is always exactly at both upper wall hinges.
    const start=i*.159,end=.714+i*.151,u=clamp((v-start)/(end-start)),q=hingeStroke(u*.83);
    // On the outside quays, score towards the river so a flat facade
    // does not project beyond the short edge of the physical page.
    const groundSign=z<-.95||Math.abs(x)>4?1:-1;const a=groundSign*(i%2?-1:1)*(1-q)*1.489;
    s.frame.position.set(0,y,dz);s.front.rotation.x=s.back.rotation.x=a;
    s.applique.scale.z=.077+.923*smooth((q-.12)/.77);
    if(s.brace)s.brace(groundSign*a);
    if(s.lamp)s.lamp.intensity=1.85*q*warmth*(1+.045*Math.sin(elapsed*2.1+base.position.x)+.022*Math.sin(elapsed*4.3+base.position.z));if(s.light)s.light.material.opacity=q*q*warmth*.39;
    for(let j=0;j<s.returns.length;j++){
     const side=j<2?-1:1,isBack=j%2===1;
     const theta=(isBack?side:-side)*smooth((q-.16)/.84)*HALF;
     const ret=s.returns[j],r=K.sideReturn(a,theta),p=ret.position;
     ret.matrixAutoUpdate=false;
     ret.matrix.set(r[0],0,r[3],p.x, r[1],1,r[4],p.y, r[2],0,r[5],p.z, 0,0,0,1);
     ret.matrixWorldNeedsUpdate=true;
     joints.footError=Math.max(joints.footError,Math.abs(r[1]*Math.cos(a)-r[2]*Math.sin(a)));
    }
    y+=s.h*Math.cos(a);dz+=s.h*Math.sin(a);
    s.deck.position.set(0,y+.013,dz);
    const roofQ=smooth((u-.24)/.76),rise=s.peak*roofQ;
    s.canopy.scale.y=.025+.975*roofQ;
    // The next floor sits on a raised paper curb around the lower roof.
    if(s.curb){
     const stand=.024+rise;s.curb.scale.y=stand/s.curbHeight;y+=.020+stand;
    }
   })});

 base.userData.site=levels[0][3];
 for(let [i,L] of levels.entries()){
  const [w,h,d,name,red,peak]=L;let frame=group(base),front=group(frame,0,0,d/2),back=group(frame,0,.012,-d/2),deck=group(base);
  const print=facade(w,h,name,red);const apertures=[-1,1].map(sign=>{const cx=sign*w*.315,cy=h*.533,rx=w*.099,ry=h*.20;return [[cx-rx,cy-ry],[cx-rx,cy+ry],[cx+rx,cy+ry],[cx+rx,cy-ry]]});
  cut(front,[[-w/2,0],[w/2,0],[w/2,h],[-w/2,h]],print,.027,apertures);sheetRect(back,w,h,wallInk(name,red));
  // Applied sign and spring couplets sit one stock thickness above the facade.
  const signboard=box(front,0,h*.815,.019,w*.313,h*.12,.019,spruce);
  const plate=canvas2(176,54);plate.fillStyle='#132f34';plate.fillRect(0,0,176,54);plate.strokeStyle='#d9b87c';plate.lineWidth=2;plate.strokeRect(4,4,168,46);textAt(plate,name,88,40,36,'#ffe4a3');stock(plate,170);
  let lettering=mesh(front,new T.PlaneGeometry(w*.337,h*.129),material('white',tex(plate),true),0,signboard.position.y,.067);
  for(const sign of [-1,1]){const inset=group(front,sign*w*.315,h*.533,.021);
   windowPaper(inset,w*.198,h*.40,i,sign,lamplit);
   if(i===1)passer(inset,w*.17,h*.4,(x>0?1.9:8.2)-sign*1.99);
   // A separate inked mulberry-paper sheet behind the bars. At macro distance
   // the panes disclose tea jars, books and the silhouette of a sleeping cat.
   if(i===0){
    const art=canvas2(144,208);art.fillStyle='#795339b3';art.strokeStyle='#795339b3';art.lineWidth=3.5;
    const fill=(pts)=>poly(art,pts,'#78513dbe');
    if(name==='书舍'||name==='瑞雪'){
     for(let row=0;row<2;row++){let left=9;
      for(let j=0;j<6;j++){let w=6+((j+row)*7%12),height=20+(j*13+row*7)%30;
       art.fillRect(left,155-row*67-height,w,height);art.fillStyle='#deb77988';art.fillRect(left+1,150-row*67-height,w-2,2);art.fillStyle='#795339b3';left+=w+4}
      art.fillRect(0,155-row*67,144,6)}
    }else if(name==='春茶'||name==='年糕'){
     for(let j=0;j<3;j++){let cx=27+j*43,y=172-(j%2)*12;art.beginPath();art.ellipse(cx,y-17,16,18,0,0,tau);art.fill();art.fillRect(cx-9,y-39,18,5);art.fillRect(cx-5,y-44,10,6)}
     art.fillRect(0,175,144,5)
    }else if(sign>0){
     art.beginPath();art.ellipse(77,171,25,14,0,0,tau);art.fill();circ(art,91,151,13,'#77523fc4');fill([[77,150],[80,131],[90,144],[100,132],[103,151]]);
     art.beginPath();art.moveTo(57,173);art.bezierCurveTo(26,171,34,153,45,153);art.stroke();art.fillRect(0,185,144,4)
    }else{for(let j=0;j<4;j++){let y=147-j*18;art.beginPath();art.ellipse(70+j*3,y,24-j*2,9,0,0,Math.PI);art.stroke()}}
    const insert=mesh(inset,new T.PlaneGeometry(w*.175,h*.38),new T.MeshBasicMaterial({map:tex(art),transparent:true,depthWrite:false,side:T.DoubleSide}),0,0,.001);
    insert.castShadow=insert.receiveShadow=false;
   }
   const wood=group(inset,0,0,.011);
   for(let k of [-1,0,1])box(wood,k*w*.049,0,0,.013,h*.391,.012,oxblood);
   for(let j=0;j<4;j++){
    const a=(j-2)*w*.049,b=a+w*.049;
    for(const dir of [-1,1]){
     const y=h*(dir>0?.12:-.15);
     rod(wood,[a,y,.003],[(a+b)/2,y+dir*h*.041,.003],.006,oxblood,4);
     rod(wood,[b,y,.003],[(a+b)/2,y+dir*h*.041,.003],.006,oxblood,4);
    }
   }
   for(const k of [-1,1])box(wood,0,k*h*.207,0,w*.217,.015,.025,rimGold);
   batch(wood);
   for(let ky of [-.12,.09,.148])box(inset,0,h*ky,.007,w*.19,h*.012,.007,'#4c2722')}
  // Shop-specific joinery and wares sit on the hinged front plane.
  if(i===0){
   const frontage=group(front,0,0,.048);
   if(name==='年糕'||name==='春茶'){
    const table=group(frontage,-w*.31,.22,.058);box(table,0,0,0,w*.32,.032,.17,'#83533a');
    for(const side of [-1,1])box(table,side*w*.126,-.09,-.02,.025,.18,.036,'#79533c');
    if(name==='年糕')for(let j=0;j<3;j++){
     mesh(table,new T.CylinderGeometry(.094,.09,.048,12),paper('#c29764'),.03,.04+j*.048,0);
     mesh(table,new T.CylinderGeometry(.096,.094,.012,12),paper('#795e42'),.03,.065+j*.048,0);
    }else for(let j=0;j<3;j++){let u=(j-1)*.132;mesh(table,new T.LatheGeometry([[.032,0],[.042,.01],[.053,.062],[.035,.082],[.032,.102]].map(a=>new T.Vector2(...a)),10),paper(j%2?'#ad805f':'#496d68'),u,.02,0)}
   }
   if(name==='云锦'){for(let j=0;j<3;j++){const bx=(j-1)*.091+w*.31,len=.25+.037*j;
    box(frontage,bx,h*.30-len/2,.051,.087,len,.019,['#49716e','#b8584c','#c5985d'][j]);for(let k=1;k<=2;k++)box(frontage,bx,h*.30-len+k*.034,.064,.075,.012,.008,'#e5c889')}}
   batch(frontage);
  }
  arcade(front,w,h,name,i);shopDetails(front,w,h,name,i);
  let returns=[];for(let sign of [-1,1]){let ret=group(front,sign*w/2,0,-.014);let depth=d*.502;
   // The short side returns fold inward behind the shopfront.
   cut(ret,[[0,0],[-sign*depth,0],[-sign*depth,h],[0,h]],wallInk(name,red));returns.push(ret);
   const mate=group(back,sign*w/2,0,.014);cut(mate,[[0,0],[-sign*depth,0],[-sign*depth,h],[0,h]],wallInk(name,red),.020);
   const sideLight=lamplit[lamplit.length-(sign===1?1:2)].diffuser;
   flank(ret,sign,-1,h,depth,i,sideLight);
   flank(mate,sign,1,h,depth,i,sideLight);
   returns.push(mate)}
  await breathe();
  const canopy=sweptRoof(deck,w,d,peak,levels[i+1],name);
  const applique=group(front);
  for(const child of [...front.children])if(child!==applique&&!returns.includes(child))applique.add(child);
  await pack(applique);
  await breathe();
  const s={frame,front,back,returns,deck,canopy,h,peak,applique};stages.push(s);
  if(levels[i+1]){const [nw,,nd]=levels[i+1],ch=peak+.024;
   s.curb=group(deck);s.curbHeight=ch;
   for(const side of [-1,1]){
    box(s.curb,0,ch/2,side*nd*.5,nw,ch,.018,'#835744');
    box(s.curb,side*nw*.5,ch/2,0,.018,ch,nd,'#84624b');
    box(s.curb,0,ch-.015,side*(nd*.5+.014),nw+.046,.025,.040,'#ba986b')}
   batch(s.curb);
  }
  if(i===0){s.brace=gusset(base,-w*.48,z<-.95?d/2:-d/2,h*.60,z<-.95?1:-1);for(let sign of [-1,1])tab(base,sign*w*.31,d/2,.25);s.light=spill(base,w,d);if(levels.length>1||z>.7){s.lamp=new T.PointLight(0xffc581,0,4.4,2);base.add(s.lamp);s.lamp.position.set(0,h*.54,d*.5+.69)}}
 }
}
// Lantern pavilion. Each octagonal gallery deploys from the preceding drum.
const lacquer=paper('#b43729'),jade=paper('#185956'),coal=paper('#263b42'),frost=paper('#f8f1e2');
// Each chime has a hammered bronze skirt, a lip, a loop and a red silk pendant.
// One instanced set follows the four moving floors.
const chimeHooks=[];
function bindChimes(){
 const stock=new T.Group(),bellMetal=material('#dc9f53',null,true);
 bellMetal.userData.foil=true;
 const profile=[[.014,-.006],[.017,-.021],[.034,-.024],[.041,-.041],[.045,-.079],[.052,-.092],[.061,-.096],[.061,-.104],[.052,-.106],[.047,-.095],[.038,-.071],[.027,-.029]];
 const shell=mesh(stock,new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),10),bellMetal);
 const goldBand=(r,y,m)=>mesh(stock,new T.TorusGeometry(r,.004,4,10),m,0,y,0).rotation.x=HALF;
 goldBand(.053,-.094,bright);goldBand(.042,-.057,rimGold);
 for(let k=0;k<6;k++){
  const a=k*tau/6;
  mesh(stock,new T.OctahedronGeometry(.006),bright,.043*Math.sin(a),-.074,.043*Math.cos(a));
 }
 mesh(stock,new T.TorusGeometry(.016,.0047,5,10),rimGold,0,-.004,0);
 rod(stock,[0,-.07,0],[0,-.153,0],.004,oxblood);
 mesh(stock,new T.OctahedronGeometry(.015),brass,0,-.137,0);
 const pendant=mesh(stock,new T.ConeGeometry(.016,.09,6),lacquer,0,-.188,0);
 batch(stock);
 const models=stock.children.map(o=>{
  const inst=new T.InstancedMesh(o.geometry,o.material,chimeHooks.length);inst.frustumCulled=false;inst.userData.site='月塔';
  inst.castShadow=false;inst.receiveShadow=true;inst.instanceMatrix.setUsage(T.DynamicDrawUsage);
  book.add(inst);return inst
 });
 const scratch=new T.Object3D();
 return (time,q)=>{
  for(const model of models)model.visible=q>.38;
  if(q<=.38)return;
  for(let k=0;k<chimeHooks.length;k++){
   const {floor,x,y,z,angle}=chimeHooks[k],phase=time*3.04+x*3.1+angle;
   const breeze=Math.sin(phase)*.054+.067*Math.sin(.81*phase)*Math.sin(time*.91+z);
   scratch.position.set(x,y,z);
   scratch.rotation.set(.046*Math.sin(phase*.93),angle,breeze+(1-q)*.58*Math.sin(phase*.55));
   scratch.updateMatrix();scratch.matrix.premultiply(floor.matrixWorld);
   for(const model of models)model.setMatrixAt(k,scratch.matrix);
  }
  for(const model of models)model.instanceMatrix.needsUpdate=true;
 }
}
function paperGlow(){
 const g=canvas2(1024,128);
 const light=g.createLinearGradient(0,0,0,128);
 for(const [key,c] of [[0,'#b95c32'],[.16,'#edb87a'],[.53,'#fffdeb'],[.74,'#fff0c8'],[1,'#edaf66']])light.addColorStop(key,c);
 g.fillStyle=light;g.fillRect(0,0,1024,128);
 for(let i=0;i<8;i++){
  const left=i*128;
  const vignette=g.createLinearGradient(left,0,left+128,0);
  vignette.addColorStop(0,'#9d381b82');vignette.addColorStop(.31,'#ffe2b10a');
  vignette.addColorStop(.72,'#ffda920a');vignette.addColorStop(1,'#95361b82');
  g.fillStyle=vignette;g.fillRect(left,0,128,128);
 }
 for(let j=0;j<1430;j++){
  g.fillStyle=j%2?'#80341619':'#63361d18';g.fillRect((j*307.41)%1024,(j*59.213)%128,j%5+.4,.97);
 }
 return tex(g)
}
const windowGlow=paperGlow();

async function pavilion(x,z){
 const storeys=[];
 const aura=new T.PointLight(0xffb569,0,3.9,2);
 const base=floorAnchor(x,z,.16,.048,(_,v)=>{
  let origin={y:0,z:0};
  aura.intensity=2.14*smooth((v-.378)/.442);
  joints.galleryGap=0;
  joints.postError=0;
  storeys.forEach(({floor,cap,h,light},i)=>{
   const course=K.belfry(h,v,i,origin);
   const {cy,sz,rise,top,eave}=course;
   // The window cylinder, frame and posts make a parallel linkage. A
   // full-length post between two level octagons swings around each foot.
   floor.matrixAutoUpdate=false;
   floor.matrix.set(1,0,0,0, 0,cy,0,origin.y, 0,sz,1,origin.z, 0,0,0,1);
   floor.matrixWorldNeedsUpdate=true;
   cap.scale.y=rise;
   cap.position.set(0,course.capY,eave.z);
   cap.updateMatrix();
   const bottom=new T.Vector3().applyMatrix4(floor.matrix);
   const lintel=new T.Vector3(0,.762*h,0).applyMatrix4(floor.matrix);
   const lip=new T.Vector3(0,.762*h,0).applyMatrix4(cap.matrix);
   joints.galleryGap=Math.max(joints.galleryGap,lintel.distanceTo(lip));
   joints.postError=Math.max(joints.postError,Math.abs(lintel.distanceTo(bottom)-h*.762));
   origin=top;
   light.color.setRGB(1.66,.73+.15*Math.sin(i),.258).multiplyScalar(.158+.842*smooth((v-.365-i*.095)/.223));
  });
  joints.towerHeight=origin.y;
 });
 base.userData.site='月塔';base.add(aura);aura.position.set(.07,.89,1.15);
 for(let i=0;i<4;i++){
  const floor=group(base),cap=group(base),r=[.97,.749,.594,.44][i],h=[1.25,.99,.88,.85][i],R=r+.46-i*.03;
  const light=material('#ffbc52',windowGlow,true);storeys.push({floor,cap,h,light});
  function drum(y,r1,r2,d,m){const o=mesh(y>h?cap:floor,new T.CylinderGeometry(r1,r2,d,8),m,0,y,0);o.rotation.y=Math.PI/8}
  drum(.055,r+.18,r+.14,.11,coal);drum(.111,r+.18,r+.18,.025,goldLeaf);
  drum(h*.41,r*.89,r*.91,h*.61,light);
  for(let k=0;k<8;k++){
   const lancet=group(floor);lancet.rotation.y=k*Math.PI/4;
   for(const d of [-1,1]){
    rod(lancet,[0,h*.58,r*.85],[r*.123*d,h*.521,r*.85],.01,coal);
    rod(lancet,[r*.123*d,h*.521,r*.85],[r*.243*d,h*.58,r*.85],.01,coal);
   }
  }
  const V=(a,y,d)=>[Math.sin(a)*d,y,Math.cos(a)*d];
  if(i===0){
   drum(.025,1.17,1.21,.044,paper('#8e9691'));
   drum(.076,1.13,1.16,.051,paper('#c6c5ad'));
  }
  const e=h*.762,top=i===3?.043:r*.74;
  for(let k=0;k<8;k++){
   await breathe();
   const a=k*Math.PI/4-Math.PI/8,b=a+Math.PI/4;
   const front=group(floor);front.rotation.y=(a+b)/2;
   for(let j=-2;j<=2;j++)box(front,j*r*.125,h*.424,r*.838,.018,h*.55,.025,j===0?lacquer:coal);
   for(let yy of [.275,.52,.59])box(front,0,h*yy,r*.84,r*.69,.021,.024,coal);
   rod(floor,V(a,.12,r),V(a,e,r),.046, lacquer,8);
   for(let y of [.144,e-.13,e-.061])rod(floor,V(a,y,r),V(a,y+.035,r),.057,goldLeaf);
   for(let y of [.18,.305])rod(floor,V(a,y,r+.146),V(b,y,r+.146),.022,lacquer);
   rod(floor,V(a,.117,r+.146),V(a,.344,r+.146),.026,lacquer);
   for(let j=0;j<3;j++){
    const s=(j+1)*.25,w=(r+.146),u=(1-s)*Math.sin(a)*w+s*Math.sin(b)*w,v=(1-s)*Math.cos(a)*w+s*Math.cos(b)*w;
    box(floor,u,.242,v,.019,.125,.019,oxblood).rotation.y=a+Math.PI/8;
    if(j===1)mesh(floor,new T.OctahedronGeometry(.027),agedGold,u,.244,v);
   }
   rod(floor,V(a,.322,r+.146),V(b,.322,r+.146),.007,agedGold);
   rod(floor,V(a,e-.143,r),V(b,e-.143,r),.026,spruce);
   rod(floor,V(a,e-.177,r),V(b,e-.177,r),.009,agedGold);
   mesh(floor,new T.OctahedronGeometry(.041),goldLeaf,...V(a,.351,r+.146));
   function roof(t,u,dy=0){
    let angle=a+(b-a)*u,sc=Math.cos(Math.PI/8)/Math.cos((u-.5)*Math.PI/4);
    return V(angle,e+(h-e+(i===3?.29:0))*(1-t)**2+.19*t**3*(2*u-1)**4+dy,(top+(R-top)*t)*sc);
   }
   for(let j=0;j<8;j++){
    const u=j/8,w=(j+1)/8;
    for(let l=0;l<4;l++){
     const t=l/4,m=(l+1)/4;
     face(cap,[roof(t,u),roof(m,u),roof(m,w),roof(t,w)],l===3?jade:frost);
     if(j%2===0)rod(cap,roof(t,u,.009),roof(m,u,.009),j===0?.022:.009,j===0?jade:paper('#b1c8c2'));
    }
    face(cap,[roof(1,u),roof(1,w),roof(1,w,-.095),roof(1,u,-.095)],coal);
    rod(cap,roof(1,u,-.022),roof(1,w,-.022),.012,goldLeaf);
   }
   rod(cap,roof(1,0),V(a,e+.31,R+.09),.024,goldLeaf);
   // Eave brackets and the little bells beneath the upturned corners.
   const capital=group(cap);capital.rotation.y=a;
   box(capital,0,e-.154,r+.055,.143,.056,.146,spruce);
   box(capital,0,e-.106,r+.067,.218,.032,.191,lac);
   box(capital,0,e-.089,r+.082,.235,.016,.214,agedGold);
   for(const d of [-1,1])rod(capital,[0,e-.24,r],[.11*d,e-.135,r+.11],.014,lac);
   rod(cap,roof(1,0,-.08),V(a,e-.07,R),.009,goldLeaf);
   const [x,y,z]=V(a,e-.067,R);
   chimeHooks.push({floor:cap,x,y,z,angle:a});
  }
  if(i===3){
   drum(h+.52,.012,.058,.54,goldLeaf);
   for(let n=0;n<4;n++)drum(h+.32+n*.084,.091-n*.013,.126-n*.018,.046,goldLeaf);
   mesh(cap,new T.OctahedronGeometry(.071),bright,0,h+.78,0);
  }
  await pack(floor);await pack(cap);
 }
 for(const x of [-.57,.57]){tab(base,x,.84,.29);tab(base,x,-.84,.29,-1)}
}
await pavilion(-2.47,-1.84);
await breathe('tower');
const chimes=bindChimes();teaPier();
await breathe();
// Gnarled winter plum. Separate fan folds hold the blossom sprays.
const blossoms=[],petalCount=98;
const fallArt=canvas2(64,64);
fallArt.fillStyle='#ffaba2';fallArt.beginPath();fallArt.moveTo(32,61);fallArt.bezierCurveTo(-21,28,14,-8,32,12);fallArt.bezierCurveTo(51,-8,81,33,32,61);fallArt.fill();
const petals=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({map:tex(fallArt),alphaTest:.4,side:T.DoubleSide}),petalCount);
petals.frustumCulled=false;book.add(petals);
const posePetal=new T.Object3D();
function wind(t,reveal){
 petals.visible=reveal>.14&&!reduced;if(!petals.visible)return;
 for(let i=0;i<petalCount;i++){
  const tree=blossoms[i%5===0?1:0],age=t-tree.start;
  const burst=i>=30,phase=burst?(age-i*.005)/5.15:(i*.618+t*.11)%1;
  let size=0;
  if(phase>=0&&phase<1){
   const u=Math.min(1,phase/.715),s=Math.sin(i*78.66),a=i*3.83+u*9;
   posePetal.position.set(tree.x+tree.k*(1.31*s+.22*Math.sin(a)-1.64*u),.095+tree.k*(2.64+.65*Math.sin(i*15))*(1-u*u),tree.z+tree.k*(.41*Math.cos(i*4)+2.96*u+.25*Math.sin(a)));
   posePetal.rotation.set(a,a*.72,a*.31);
   size=tree.k*(.104+.03*s)*smooth(u*10)*smooth((1-phase)*8)*reveal;
   if(u===1){
    const rest=(phase-.715)/.285,x=posePetal.position.x,z=posePetal.position.z;
    const water=shoreline.isPointInPath(waterOutline,420+x*70,262.5+z*525/7.46);
    posePetal.rotation.set(-HALF,0,a+rest*(water?1.34:0));
    posePetal.position.y=water?.055:.099;
    if(water){
     posePetal.position.x-=.181*rest;posePetal.position.z+=.093*rest;
     for(const wave of touchWaves){
      const dt=t-wave.start,dx=x-(wave.x-840)/140,dz=z-(wave.y-525)*7.46/1050,dist=Math.hypot(dx,dz);
      if(dt>=0&&dt<2.6){const push=.077*Math.exp(-42*(dist-.386*dt)**2)/(dist+.01);posePetal.position.x+=dx*push;posePetal.position.z+=dz*push}
     }
    }
   }
  }
  posePetal.scale.setScalar(size);posePetal.updateMatrix();petals.setMatrixAt(i,posePetal.matrix);
 }
 petals.instanceMatrix.needsUpdate=true;
 for(const tree of blossoms){const dt=t-tree.start;tree.node.rotation.z=dt<1.8?.044*Math.sin(dt*13)*Math.exp(-dt*2.5):0}
}
// Bent petals, shaded sepals and a dusting of pollen. Each corolla is
// a shallow rosette, with a deeper fold at the tip of every petal.
const blossomShapes=[];
function rosette(variant){
 if(blossomShapes[variant])return blossomShapes[variant];
 const verts=[],tones=[];
 function tri(a,b,c,l,m,n){verts.push(...a,...b,...c);for(const v of [l,m,n])tones.push(v,v*.98,v*.975)}
 for(let k=0;k<5;k++){
  const a=tau*k/5,co=Math.cos(a),si=Math.sin(a),curl=.16+.043*Math.sin(k*1.92+variant);
  const p=(x,y,z)=>[co*x-si*y,si*x+co*y,z];
  const start=p(0,0,0),left=p(-.174,.285,.034),right=p(.174,.285,.04),crease=p(0,.324,.071);
  const L=p(-.118,.466,curl),notch=p(0,.434,curl*.76),R=p(.118,.461,curl);
  tri(start,left,crease,.49,.96,.82);tri(start,crease,right,.56,.95,.84);
  tri(left,L,crease,.93,1.18,.88);tri(crease,L,notch,.83,1.19,1.05);
  tri(crease,notch,R,.87,1.08,1.19);tri(right,crease,R,.88,.87,1.1);
 }
 const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));geo.setAttribute('color',new T.Float32BufferAttribute(tones,3));geo.computeVertexNormals();
 return blossomShapes[variant]=geo;
}

async function oldPlum(x,z,scale,mirror){
 let tree;const base=floorAnchor(x,z,0,z<0?.094:.15,(_,v)=>{
  // The trunk and its blossom fan unfold in sequence. The fan is set at
  // a shallow diagonal over the bank so it clears the teahouse eave.
  const lift=hingeStroke(clamp(v*1.33)),bloom=smooth((v-.20)/.57);
  tree.rotation.set((z<0?1:-1)*(1-lift)*1.492,-.29*(1-lift),0,'YXZ');
  tree.scale.z=scale*(.033+.967*bloom);
 });
 tree=group(base);tree.scale.set(scale*mirror,scale,scale);
 const bark=paper('#714b3a'),vein=paper('#af704f'),twig=paper('#6a3735');
 const petal=['#c02d3a','#e55658','#ff8d80','#ffddbb','#ffb691'].map((c,i)=>{
  const m=material(c);m.emissive.copy(m.color).multiplyScalar(.4+i*.05);m.vertexColors=true;return m
 });
 function branch(pts,r){
  for(let j=1;j<pts.length;j++){
   let a=pts[j-1],b=pts[j],f=r*(1-.79*(j-1)/(pts.length-1));
   rod(tree,a,b,f,bark,7);
   rod(tree,[a[0],a[1],a[2]+f],[b[0],b[1],b[2]+f*.87],f*.115,vein);
   if(Math.abs(a[0]-b[0])>.28)rod(tree,[a[0],a[1]+f,a[2]],[b[0],b[1]+f,b[2]],f*.36,frost);
  }
 }
 branch([[0,0,0],[.18,.49,0],[.09,.89,.06],[-.34,1.46,0],[-.39,1.83,.05],[-.07,2.19,0],[.21,2.75,0],[.65,3.21,0]],.179);
 for(const [sx,sy,ex,ey,ez] of [[-.32,1.5,-1.77,2.09,-1.12],[-.36,1.69,-1.71,2.88,-.75],[-.11,2.16,-.62,3.32,.12],[.15,2.67,.67,3.56,0],[.08,2.68,1.41,3.06,-.15],[-.1,2.19,1.74,2.17,.27],[.1,.91,1.26,1.68,.49],[-.33,1.53,-.52,2.56,.83]]){
  const mid=[sx+(ex-sx)*.54,sy+.22*(ey-sy),ez*.45];
  branch([[sx,sy,0],mid,[ex*.88,ey-.25,ez*.92],[ex,ey,ez]],.083);
  for(let k=0;k<8;k++){
   await breathe();
   const knot=[ex*.88,ey-.25,ez*.92],a=k<5?mid:knot,b=k<5?knot:[ex,ey,ez],u=k<5?k/5:(k-5)/2;
   const [ax,ay,az]=a.map((v,j)=>v+(b[j]-v)*u);
   const bx=ax+(rand()-.5)*.66,by=ay+.07+rand()*.34,bz=az+rand()*.66-.33;
   rod(tree,[ax,ay,az],[bx,by,bz],.014,twig);
   for(let n=0;n<10;n++){
    const size=.083+rand()*.127,dx=rand()-.5,dy=rand()-.5;
    const X=bx+dx*.496,Y=by+dy*.383,Z=bz+(rand()-.5)*.51;
    const idx=Math.min(4,Math.floor(rand()*3+(dy+.5)*2));
    if(n===0||n===6){
     rod(tree,[bx,by,bz],[X,Y,Z],.006,twig);
     const bud=mesh(tree,new T.IcosahedronGeometry(.035,0),paper('#c84039'),X,Y,Z);
     bud.scale.y=1.37;continue;
    }
    rod(tree,[bx,by,bz],[X,Y,Z],.0051,twig,4);
    const f=mesh(tree,rosette(n%3).clone(),petal[idx],X,Y,Z);
    f.rotation.set(-rand()*1.23,rand()*2.1-1.05,rand()*5);
    f.scale.setScalar(size);f.updateMatrix();
    const center=new T.Vector3(0,0,.095).applyMatrix4(f.matrix);
    mesh(tree,new T.OctahedronGeometry(size*.091),brass,...center.toArray());
    if(n%3===0)for(let j=0;j<4;j++){
     const filament=new T.Vector3(.121*Math.sin(j*1.57),.121*Math.cos(j*1.57),.158).applyMatrix4(f.matrix);
     mesh(tree,new T.OctahedronGeometry(size*.033),bright,...filament.toArray());
    }
   }
  }
 }
 for(const [x,y,z,d] of [[-1.69,2.03,-1.08,.37],[-1.21,2.23,-.53,.54],[-.81,1.62,.17,.55],[.81,1.91,.16,.56],[1.4,2.04,.24,.34],[.46,2.94,.2,.62]]){
  rod(tree,[x,y,z],[x,y-d,z],.009,goldLeaf);lantern(tree,x,y-d,z,.127);
 }
 await pack(tree);
 const bloom={node:tree,x,z,k:scale,start:-20};blossoms.push(bloom);
 tree.traverse(o=>{if(o.isMesh)o.userData.bloom=bloom});
 tab(base,0,0,.33);
}
await oldPlum(3.82,-1.54,1.065,1);
await oldPlum(-4.84,1.77,.507,-1);

await composeHouse(-4.68,-.81,.53,[[1.36,1.17,.98,'年糕',false,.45],[1.19,.67,.83,'听雪',true,.29]]);
await composeHouse(-3.52,1.03,.26,[[1.65,1.04,1.18,'花灯',true,.42]]);
await composeHouse(4.36,.82,-.48,[[1.74,1.13,1.14,'春茶',false,.44]]);
await composeHouse(1.81,-1.39,-.39,[[1.61,1.04,1.18,'云锦',false,.34],[1.38,.75,.92,'织坊',true,.42]]);
await composeHouse(-.718,-2.39,.16,[[1.16,.89,.78,'书舍',false,.33]]);
const grove=[];
// Bent trunks, asymmetric cloud-pruned boughs. The paper fans roll up
// around the trunk as the leaf closes. Snow is an independent folded skin.
function pine(x,z,h,mirror=1){
 let hinge;
 const back=z<0,dir=back?1:-1,skew=mirror;
 const base=floorAnchor(x,z,Math.sin(x*7)*.32,back?.038:.159,(_,q)=>{
  // The side pines lie on diagonal scores aimed toward the centre.
  // Keep the entire crown above the leaf while it swings upright.
  const tuck=1-hingeStroke(q*(back?1.83:1.13));
  const turn=-dir*Math.sign(x)*(.68*smooth((Math.abs(x)-3.7)/1.58));
  hinge.rotation.order='YXZ';
  hinge.rotation.x=dir*tuck*1.479;
  hinge.rotation.y=turn*tuck;
  hinge.scale.z=.025+.975*smooth((q-.21)/.72);
 });
 hinge=group(base);
 const wood=paper('#624134'),rim=paper('#ad794e');
 const green=[paper('#133f3c'),paper('#235c54'),paper('#317668'),paper('#214d4b')];
 const drift=[paper('#ccdacf'),paper('#fbf5df'),paper('#dce8e4')];
 const tree={hinge,h,w:h*.34,kick:-100,base};grove.push(tree);
 const path=[[0,0,0],[-.062,.19,.025],[-.025,.35,0],[.127,.52,0],[.088,.68,-.04],[.178,.84,0],[.12,.95,0]];
 const at=([a,b,c])=>[a*h*skew,b*h,c*h];
 function stem(A,B,ra,rb){
  const start=new T.Vector3(...at(A)),end=new T.Vector3(...at(B)),axis=end.clone().sub(start);
  const o=mesh(hinge,new T.CylinderGeometry(rb*h,ra*h,axis.length()+.016,7),wood);
  o.position.copy(start.clone().lerp(end,.5));o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize());
  start.z+=ra*h;end.z+=rb*h;rod(hinge,start.toArray(),end.toArray(),.0032*h,rim,4);
 }
 for(let j=1;j<path.length;j++)stem(path[j-1],path[j],.046-j*.005,.041-j*.005);
 for(let j=0;j<4;j++)stem([-.03,.08,0],[.11*Math.cos(j*1.57),0,.11*Math.sin(j*1.57)],.034,.009);
 function cloud(X,Y,Z,w,id){
  const n=14,rings=[];
  for(let j=0;j<n;j++){
   const a=tau*j/n,c=Math.cos(a),s=Math.sin(a),f=.82+.18*Math.cos(j*3.44+id),u=Y+.12*w*c;
   const v=(r,b)=>at([X+c*r*w*f,u+w*b,Z+s*r*w*.64*f]);
   rings.push([v(.04,.28),v(.55,.25+.05*Math.sin(3*a)),v(.94,.08+.045*Math.sin(5*a)),v(1.03,-.07),v(.69,-.23),v(.03,-.25)]);
  }
  for(let j=0;j<n;j++){
   const a=rings[j],b=rings[(j+1)%n];
   for(let k=0;k<5;k++)face(hinge,[a[k],a[k+1],b[k+1],b[k]],k<2?drift[k?2:1]:green[(j+id+k)%4]);
   const start=a[3];
   for(let l=-1;l<=1;l++){
    const end=start.map((val,index)=>val+(a[3][index]-a[0][index])*.165);
    end[1]-=(.05+.055*Math.cos(j*1.9+l))*w*h;
    end[0]+=l*.087*w*h;end[2]-=.042*w*h*l;
    face(hinge,[a[2],end,b[3]],green[(j+l+id+4)%4]);
   }
  }
 }
 const arms=[[2,-.34,.39,.016,.189],[2,.29,.445,.065,.141],[3,.417,.593,-.043,.172],[3,-.192,.596,.13,.172],[4,.094,.705,.164,.147],[4,-.14,.778,-.12,.149],[5,.319,.82,.043,.16],[6,.117,.958,-.025,.196]];
 arms.forEach(([root,a,b,c,r],i)=>{
  const start=path[root],mid=[(start[0]+a)/2,b-.094,c*.76];
  stem(start,mid,.02,.012);stem(mid,[a,b,c],.015,.004);cloud(a,b,c,r,i);
  if(i%2===0||i===7)cloud(a-r*.52,b+r*.152,c+.032,r*.69,i+3);
 });
 batch(hinge);hinge.traverse(o=>{if(o.isMesh)o.userData.pine=tree});
 tab(base,0,0,.18,-dir);
}

function mountain(x,z,w,h,c){
 const angle=rand()*.11-.04,layers=[];
 const base=floorAnchor(x,z,angle,.02+rand()*.028,(_,q)=>{
   const hinges=K.mountainFolds(h,q),fan=.325*smooth(q/.418);
   for(const [i,{frame,wing}] of layers.entries()){
    const joint=hinges[i];
    frame.position.set(0,joint.y,joint.z);
    frame.rotation.x=joint.a;
    wing.rotation.y=fan;
   }
 });
 const g=canvas2(480,480),slope=g.createLinearGradient(0,0,0,480);
 slope.addColorStop(0,'#b7c8bd');slope.addColorStop(.29,c);slope.addColorStop(.63,'#517a78');slope.addColorStop(1,'#789598');g.fillStyle=slope;g.fillRect(0,0,480,480);
 // Broken mineral-ink strokes turn round the faces of each ridge.
 for(let ridge=0;ridge<12;ridge++){const bx=8+ridge*42,by=16+rand()*70,skew=-30+rand()*66;
  for(let j=0;j<18;j++){const sx=bx+rand()*62-27,sy=by+rand()*165;
   const path=new Path2D();path.moveTo(sx,sy);path.bezierCurveTo(sx+skew*.14,sy+22,sx-skew*.52+7,sy+48,sx-skew*.76,sy+72+rand()*88);g.lineWidth=1+rand()*3;
   g.strokeStyle=j%4?'#264f5438':'#dce2cb73';g.stroke(path)}
 }
 for(let i=0;i<57;i++){const px=rand()*480,py=235+52*Math.sin(px*.014)+rand()*96,size=4+rand()*8;poly(g,[[px,py-size],[px-size*.39,py],[px+size*.34,py]],'#345c5c70')}
 stock(g,2200);grain(g,2000);const print=material('white',tex(g));print.emissive.setHex(0x103534);
 const left=[[-.53,0],[-.52,.128],[-.46,.224],[-.435,.312],[-.39,.329],[-.34,.452],[-.302,.455],[-.26,.558],[-.232,.65],[-.19,.679],[-.162,.754],[-.139,.746],[-.113,.846],[-.09,.91],[-.07,.923],[-.055,1],[-.055,0]];
 const right=[[0,0],[0,1],[.028,.966],[.064,.869],[.089,.862],[.117,.768],[.157,.751],[.197,.624],[.215,.64],[.268,.514],[.302,.497],[.349,.407],[.373,.404],[.43,.276],[.48,.247],[.55,.10],[.57,0]];
 const gilt=material('#b6a678',null,true);
 // Trim a convex part of the paper between two parallel scored lines.
 // Preserve the source UV across every score and every white snow cap.
 function limit(points,y,sign){
  const result=[];
  for(let i=0;i<points.length;i++){
   const a=points[i],b=points[(i+1)%points.length];
   if((a[1]-y)*sign>=0)result.push(a);
   if((a[1]-y)*(b[1]-y)<0)result.push([a[0]+(b[0]-a[0])*(y-a[1])/(b[1]-a[1]),y]);
  }
  return result;
 }
 for(let i=0;i<6;i++){
  const frame=group(base),wing=group(frame,-.055*w,0,0);
  const first=i/6,last=(i+1)/6;
  const main=frame;
  function sheet(parent,outline,isRight,mat=print,d=.024){
   const points=limit(limit(outline,first,1),last,-1);
   if(points.length<3)return;
   const pts=points.map(([a,b])=>[a*w,(b-first)*h]);
   const obj=cut(parent,pts,mat,d),{position,uv}=obj.geometry.attributes;
   for(let j=0;j<uv.count;j++){
    uv.setXY(j,position.getX(j)/w+(isRight?.45:.51),first+position.getY(j)/h);
   }
   return obj;
  }
  sheet(main,left,false);sheet(wing,right,true);
  for(const [parent,edge] of [[main,left.slice(1,-1)],[wing,right.slice(1,-1)]]){
   const rim=group(parent);
   for(let k=1;k<edge.length;k++){
    const [x0,y0]=edge[k-1],[x1,y1]=edge[k];
    if(Math.min(y0,y1)>=last||Math.max(y0,y1)<=first||Math.abs(y1-y0)<1e-7)continue;
    const at=y=>[(x0+(x1-x0)*(y-y0)/(y1-y0))*w,(y-first)*h,.018];
    rod(rim,at(clamp(y0,first,last)),at(clamp(y1,first,last)),.006,gilt,4);
   }
   batch(rim);
  }
  function cap(p,pts,ink,depth){const layer=sheet(p,pts,p===wing,paper(ink),.008);if(layer)layer.position.z=depth}
 cap(main,[[-.235,.635],[-.19,.679],[-.162,.754],[-.139,.746],[-.113,.846],[-.09,.91],[-.07,.923],[-.055,1],[-.055,.83],[-.088,.798],[-.102,.744],[-.13,.717],[-.148,.675],[-.177,.672]],'#dedfd0',.019);
 cap(wing,[[0,1],[.028,.966],[.064,.869],[.089,.862],[.117,.768],[.157,.751],[.197,.624],[.127,.698],[.104,.697],[.075,.788],[.055,.77],[.026,.875],[0,.89]],'#d3dacc',.018);
  layers.push({frame,wing});
 }
 tab(base,-w*.23,0,.28);tab(base,0,0,.26);
}

function makeBridge(){
 const run=1.82,beam=1.028,maxBend=.51,arms=[];
 const intrados=[];
 const finalChord=2*beam*Math.cos(maxBend/2),grade=Math.acos(run/finalChord);
 for(const side of [-1,1]){
  const parts=[];
  for(let j=0;j<2;j++){
   let arm=group(book),rails=[],slope=grade+(j?-1:1)*maxBend/2;arm.userData.site='拱桥';
   box(arm,-side*beam/2,0,0,beam,.034,.72,'#e8d7b9');
   for(let k=1;k<8;k++)box(arm,-side*beam*k/8,.019,0,.011,.005,.69,'#baa78b');
   for(const z of [-1,1]){
    const rail=group(arm,0,.021,z*.342);rails.push({rail,z});
    // Vertical posts share exactly the same tip at the kneecap and the crown.
    const pt=(along,up)=>[-side*(along+up*Math.sin(slope)),up*Math.cos(slope)];
    const strip=(points,color,thick=.024)=>cut(rail,points.map(([a,h])=>pt(a,h)),color,thick);
    for(const [y,h,c] of [[.05,.055,'#a44840'],[.28,.052,'#a3493d'],[.33,.016,rimGold],[.345,.011,'#f6eee1']])
     strip([[0,y],[beam,y],[beam,y+h],[0,y+h]],c);
    for(let n=0;n<2;n++){
     let a=n*beam/2,b=(n+1)*beam/2;
     strip([[a+.035,.11],[a+.07,.11],[b-.035,.273],[b-.07,.273]],'#bd793c',.014);
     strip([[a+.035,.273],[a+.07,.273],[b-.035,.11],[b-.07,.11]],'#bd793c',.014)
    }
    for(let n=0;n<=2;n++){if(n===2&&(j===0||side>0))continue;let a=n*beam/2;
     strip([[a-.025,0],[a+.025,0],[a+.025,.38],[a,.422],[a-.025,.38]],'#983d36',.034);
     const [px,py]=pt(a,.404);
     mesh(rail,new T.OctahedronGeometry(.041),material('#efbc6c',null,true),px,py,0);
    }
    // Laminated crown strips show the exposed deck plies beside each fold.
    box(arm,-side*beam/2,-.008,z*.357,beam,.012,.012,'#99785d');
    box(arm,-side*beam/2,.004,z*.359,beam,.008,.009,'#eadcc5');
    if(!j&&z===1){
     // The square lamps hang plumb over the handrail, clear of the two landings.
     const [lx,ly]=pt(.135,.476);
     const lamp=group(rail,lx,ly,z*.032);lamp.rotation.z=side*slope;
     box(lamp,0,0,0,.093,.131,.077,material('#ffbe63',null,true));
     box(lamp,0,.074,0,.136,.018,.099,spruce);
     box(lamp,0,-.072,0,.111,.014,.091,agedGold);
     for(const k of [-1,1])box(lamp,k*.043,0,.041,.01,.141,.01,lac);
     const cap=mesh(lamp,new T.ConeGeometry(.091,.037,4),lac,0,.1,0);
     cap.rotation.y=Math.PI/4;
     mesh(lamp,new T.OctahedronGeometry(.019),rimGold,0,.124,0);
     rod(lamp,[0,-.082,0],[0,-.197,0],.012,lac);
     rod(lamp,[0,-.064,0],[side*.115,-.083,0],.012,spruce);
     const glow=new T.Sprite(lanternHalo);glow.scale.setScalar(.332);glow.position.z=.081;lamp.add(glow)
    }
    const fascia=group(arm,0,-.011,z*.347);rails.push({rail:fascia,z:-z});
    // Map a single arch to the four moving chords in their deployed frames.
    // Project the springing line vertically into each arm to mitre the knees.
    const startAngle=grade+maxBend/2,spring=.345,segments=20;
    const dx=j?beam*Math.cos(startAngle):0,dy=j?beam*Math.sin(startAngle):0;
    const ribs=[],soffit=[];
    for(let n=0;n<=segments;n++){
     const u=n/segments,along=beam*u,x=dx+along*Math.cos(slope);
     const startRise=dy+along*Math.sin(slope);
     const dist=(run-x)/(run-spring);
     const low=-.039+.701*Math.sqrt(Math.max(0,1-dist*dist));
     const depth=Math.max(.029,startRise-low);
     ribs.push(pt(along,-depth));soffit.push(pt(along,-depth+.024));
    }
    intrados.push({fascia,ribs,side,arm});
    cut(fascia,[[0,0],[-side*beam,0],...ribs.slice().reverse()],spruce,.028);
    const edging=cut(fascia,[...ribs,...soffit.slice().reverse()],agedGold,.008);edging.position.z=z*.018;
    for(let k=0;k<segments;k++){
     const a=ribs[k],b=ribs[k+1];rod(fascia,[...a,z*.023],[...b,z*.023],.009,rimGold,5);
     if(k>1&&k<segments-1&&k%4===0)rod(fascia,[...soffit[k],z*.019],[...pt(beam*k/segments,-.01),z*.019],.0051,agedGold,4);
    }
    for(let n=0;n<2;n++){
     const [px,py]=pt(beam*(.25+n*.5),.192);
     const pin=mesh(rail,new T.OctahedronGeometry(.033),agedGold,px,py,z*.019);
     pin.rotation.z=side*slope;
    }
    for(let n=0;n<2;n++){
     const [px,py]=pt(n*beam*.5,.068);
     box(rail,px,py,z*.019,.065,.018,.022,agedGold).rotation.z=side*slope;
    }
   }
   for(const part of rails)batch(part.rail);parts.push({arm,rails})
  }arms.push({side,parts})
 }
 // Each half has two rigid chords. Both feet slide along their own
 // glue tabs. The seam is the sole vertical track for the crown.
 const anchor=new T.Vector3(),foot=new T.Vector3(),crown=new T.Vector3(),origin=new T.Vector3();
 const pulls=[-1,1].map((side,i)=>{
  const rail=group(pages[i],side*run,.044,1.1);
  for(const z of [-.23,.23])box(rail,side*.15,0,z,.69,.013,.105,'#ac9276');
  const sleeve=group(rail,side*.12,.014,0);box(sleeve,0,0,0,.25,.018,.65,'#d1c4ac');
  for(const z of [-.278,.278])box(sleeve,0,.014,z,.27,.018,.045,'#b59a76');
  const tongue=group(pages[i]);box(tongue,side*.23,0,0,.63,.02,.48,'#c6ac88');
  return tongue;
 });
 return t=>{
  pages.forEach(p=>p.updateMatrixWorld(true));
  const lift=smooth((t-.045)/.54),rise=Math.sqrt(finalChord**2-run**2);
  const along=.022+(rise-.022)*lift;
  crown.set(0,.078+along,1.1);
  joints.bridgeGap=0;
  joints.crownY=crown.y;
  const bend=maxBend*lift,chord=2*beam*Math.cos(bend/2);
  for(let i=0;i<arms.length;i++){
   const {side,parts}=arms[i],page=pages[i];anchor.copy(crown);page.worldToLocal(anchor);
   const footX=anchor.x+side*Math.sqrt(Math.max(0,chord**2-(anchor.y-.078)**2));
   pulls[i].position.set(footX,.065,1.1);
   foot.set(footX,.078,1.1).applyMatrix4(page.matrix);origin.copy(foot);
   const heading=Math.atan2(-side*(crown.y-foot.y),-side*(crown.x-foot.x));
   parts.forEach(({arm,rails},j)=>{
    const a=heading-side*(j?-1:1)*bend/2;arm.position.copy(origin);arm.rotation.z=a;
    // Let the fascia clear the stock before the rails lock upright.
    for(const {rail,z} of rails){
     const high=rail.position.y>0;
     const a=high?smooth((t-.27-.025*z-.024*j)/.46):smooth((t-.18)/.39);
     rail.rotation.x=-z*(1-a)*(high?1.477:HALF);
    }
    const start=arm.localToWorld(new T.Vector3());
    joints.bridgeGap=Math.max(joints.bridgeGap,start.distanceTo(origin));
    origin.set(-side*beam,0,0);arm.localToWorld(origin);
   });
   joints.bridgeGap=Math.max(joints.bridgeGap,origin.distanceTo(crown));
  }
  // Sample the real lower edge of each moving fascia. A folded lamp or
  // pitched canopy must clear the rolling intrados, not just the crest.
  const strips=[];
  for(const {fascia,ribs,arm} of intrados){
   fascia.updateWorldMatrix(true,false);
   const edge=ribs.map(([x,y])=>new T.Vector3(x,y,0).applyMatrix4(fascia.matrixWorld));
   strips.push(edge);
  }
  soffitAt=(x,z)=>{
   if(Math.abs(z-1.1)>.399)return 4;
   let bottom=crown.y-.017;
   for(const edge of strips){
    for(let j=1;j<edge.length;j++){
     const a=edge[j-1],b=edge[j];
     if((x-a.x)*(x-b.x)>0)continue;
     const u=(x-a.x)/(b.x-a.x||1);
     bottom=Math.min(bottom,a.y+u*(b.y-a.y)-.012);
    }
   }
   return bottom
  };
 }
}
let soffitAt=()=>4;

// Low stone revetments belong to the moving leaf on their own bank.
function quay(side,x,z,angle,w,d,y){
 const p=group(pages[side],x,.041,z);p.rotation.y=angle;
 const wall=group(p);
 box(wall,0,y/2,0,w,y,d,'#626e6a');
 for(const dir of [-1,1]){
  const blocks=Math.ceil(w/.265);
  for(let k=0;k<blocks;k++){
   const xx=(k+.5)*w/blocks-w/2;
   box(wall,xx,y*.38,dir*d*.5,w/blocks-.012,y*.68,.038,k%3?'#89968e':'#a4a69a');
  }
 }
 box(wall,0,y+.008,0,w+.06,.029,d+.058,'#deded4');
 box(wall,0,y+.028,0,w+.033,.016,d+.036,'#fff7e4');
 batch(wall);
 rigs.push({delay:.12,apply:q=>{wall.scale.y=.025+.975*smooth(q/.68)}});
}
quay(1,1.81,-1.39,-.39,2.12,1.74,.178);
quay(0,-.718,-2.39,.16,1.175,1.02,.091);
quay(0,-4.68,-.81,.53,1.57,1.27,.12);
for(let j=0;j<3;j++){
 quay(1,1.44-j*.045,-.55+j*.111,-.39,.90,.15,.159-j*.054);
}
for(let j=0;j<3;j++)quay(0,-.39+.018*j,-1.74+j*.095,.16,.72,.105,.081-j*.026);

await breathe('houses');
const poseBridge=makeBridge();
await breathe('bridge');
for(const [x,z,w,h,c] of [
 [-4.22,-3.12,3.05,3.38,'#71958b'],[-2.96,-3,2.37,2.74,'#407977'],
 [-1.13,-3.10,2.2,2.23,'#a2b8a9'],[1.52,-3.13,2.68,3.23,'#769e93'],
 [3.4,-3.08,3.13,2.95,'#477f7c'],[4.89,-3.09,1.74,2.46,'#96afa2']
]){mountain(x,z,w,h,c);await breathe()}
for(const args of [[-5.31,-2.47,2.77,1],[-4.55,-2.62,2.26,-1],[-1.35,-2.88,2.42,-1],[5.04,-2.43,2.95,-1],[2.54,-2.78,1.72,1],[5.46,2.36,1.09,-1],[-5.35,2.65,1.03,1]]){pine(...args);await breathe()}
// Die-cut blossom clusters are printed as single sheets, with a folded
// petal, five individually shaded petals and a pollen centre at each bloom.
function plum(x,z,h,mirror){
 const p=pop(x,z,.32,mirror*.12),scale=h/2.05;
 p.scale.setScalar(scale);
 const blossom=[];
 for(let style=0;style<3;style++){
  const g=canvas2(160,160);const tone=['#cf6155','#ed9381','#f2b8a2'][style];
  for(let i=0;i<5;i++){g.save();g.translate(80,80);g.rotate(i*tau/5+.09*style);
   const ink=g.createLinearGradient(0,-64,0,0);ink.addColorStop(0,'#fbe2c4');ink.addColorStop(.27,tone);ink.addColorStop(.8,tone);ink.addColorStop(1,'#99473b');
   g.fillStyle=ink;g.beginPath();g.moveTo(-4,3);g.bezierCurveTo(-11,-10,-33,-32,-23,-48);g.bezierCurveTo(-16,-62,-6,-58,0,-54);g.bezierCurveTo(10,-65,26,-59,27,-44);g.bezierCurveTo(28,-30,9,-7,3,1);g.fill();
   g.lineWidth=1.7;poly(g,[[1,-5],[4,-27],[9,-42]],null,'#a84a4c77');g.restore()}
  for(let j=0;j<9;j++){let a=tau*j/9,len=12+4*Math.sin(j);g.lineWidth=2;poly(g,[[80,80],[80+Math.cos(a)*len,80+Math.sin(a)*len]],null,'#ffdf91');circ(g,80+Math.cos(a)*len,80+Math.sin(a)*len,2.8,'#ffedac')}
  circ(g,80,80,5,'#a66a37');blossom.push(new T.MeshLambertMaterial({map:tex(g),side:T.DoubleSide,alphaTest:.4,emissive:0x331311}));
 }
 function limb(points,width,flowers){
  const curve=new T.CatmullRomCurve3(points.map(([a,b,c])=>new T.Vector3(a*mirror,b,c)));
  const path=curve.getPoints(11),outline=[],edge=[];
  path.forEach((v,i)=>{const r=width*(1-.87*i/11);outline.push([v.x-r,v.y]);edge.unshift([v.x+r,v.y])});
  const stem=cut(p,outline.concat(edge),'#644b42',.031);stem.position.z=points[0][2];
  for(let i=0;i<9;i++){const a=path[i],b=path[i+1];rod(p,[a.x-width*.4,a.y,stem.position.z+.021],[b.x-width*.32,b.y,stem.position.z+.021],width*.12,'#b18d6e',4)}
  for(let j=0;j<flowers;j++){
   const u=.28+.68*(j+rand()*.5)/flowers,at=curve.getPoint(u),side=j%2?-1:1;
   const tx=at.x+(.055+rand()*.09)*side,ty=at.y+.045+rand()*.12;
   rod(p,[at.x,at.y,stem.position.z],[tx,ty,stem.position.z+.032],.009,'#885f4b',4);
   const r=.12+rand()*.105,flower=mesh(p,new T.PlaneGeometry(r,r),blossom[j%3],tx,ty,stem.position.z+.047+.009*j);
   flower.rotation.z=rand()*tau;flower.rotation.y=.16*Math.sin(j);flower.castShadow=false;
   if(j%3===0)mesh(p,new T.IcosahedronGeometry(.031),paper('#ba6253'),tx-.041,ty+.033,stem.position.z+.033)
  }
 }
 limb([[0,0,0],[-.035,.35,0],[-.16,.67,0],[-.045,.99,0],[-.13,1.38,0],[-.025,1.64,0],[.09,1.96,0]],.078,8);
 limb([[-.13,.70,.012],[-.34,.88,0],[-.56,.94,0],[-.70,1.16,0],[-.96,1.28,0],[-1.03,1.51,0]],.048,10);
 limb([[-.04,1.01,.04],[.22,1.21,0],[.46,1.25,0],[.61,1.46,0],[.84,1.54,0]],.047,10);
 limb([[-.59,.99,.036],[-.64,1.25,0],[-.53,1.48,0],[-.60,1.64,0]],.025,6);
 limb([[.38,1.23,.071],[.36,1.49,0],[.46,1.70,0],[.43,1.86,0]],.022,6);
}

plum(2.82,2.22,.886,-1);
await breathe('grove');
function festoon(x1,z1,x2,z2,h){let p=pop(x1,z1,.40);let dx=x2-x1,dz=z2-z1;for(let a of [0,1]){rod(p,[dx*a,0,dz*a],[dx*a,h+.13,dz*a],.042,'#876046');mesh(p,new T.OctahedronGeometry(.08),rimGold,dx*a,h+.15,dz*a)}
 const at=t=>[dx*t,h-.37*Math.sin(t*Math.PI),dz*t];for(let j=0;j<14;j++)rod(p,at(j/14),at((j+1)/14),.014,'#775e46');for(let i=1;i<=7;i++){let [x,y,z]=at(i/8);rod(p,[x,y,z],[x,y-.1,z],.012,ink);lantern(p,x,y-.19,z,i%2?.105:.085)}}
festoon(-5.19,.47,-1.53,-.35,1.51);festoon(2.54,.15,4.83,-.31,1.54);
stall(-2.95,2.39,.14);stall(4.79,-.62,-.28);
// A bamboo-framed carp over the lantern maker's counter. Each transverse
// hoop has a different section; printed silk follows the curved belly.
function carpStandard(){
 const base=group(pages[0],-2.72,.067,2.11),foldingMast=group(base,-.57,0,0),packing=group(foldingMast),mast=group(packing,.57,0,0);base.userData.site='花灯';
 const head=group(mast,-.13,1.77,0);head.rotation.y=-.13;
 const ribs=[[-.57,.083,.055,-.014],[-.48,.18,.10,.005],[-.31,.275,.156,.034],[-.08,.316,.184,.049],[.15,.303,.177,.048],[.34,.242,.144,.062],[.49,.142,.089,.067],[.555,.058,.048,.046]];
 const g=canvas2(680,364),dye=g.createLinearGradient(0,0,0,364);
 for(const [u,c] of [[0,'#913b3d'],[.24,'#d45b3d'],[.51,'#ffa956'],[.76,'#ffe7a1'],[1,'#d49256']])dye.addColorStop(u,c);
 g.fillStyle=dye;g.fillRect(0,0,680,364);
 g.lineCap='round';
 for(let row=0;row<7;row++)for(let col=-1;col<8;col++){
  let x=col*57+(row%2)*27,y=25+row*47;
  g.beginPath();g.moveTo(x+24,y-28);g.quadraticCurveTo(x-35,y,x+24,y+28);
  g.strokeStyle='#a342335f';g.lineWidth=7;g.stroke();g.translate(2,0);g.strokeStyle='#ffe5a0';g.lineWidth=3.4;g.stroke();g.translate(-2,0);
  g.beginPath();g.arc(x+22,y,6,1.8,4.45);g.strokeStyle='#fff2b460';g.lineWidth=2;g.stroke();
 }
 for(const idx of [2,3,4,5]){let x=(ribs[idx][0]+.57)/1.125*680;g.fillStyle='#963c363b';g.fillRect(x,0,3,364)}
 const cheek=g.createLinearGradient(405,0,650,0);cheek.addColorStop(0,'#e77d4000');cheek.addColorStop(.38,'#e68448');cheek.addColorStop(1,'#ffca72');
 g.fillStyle=cheek;g.fillRect(402,0,278,364);g.beginPath();g.moveTo(483,31);g.bezierCurveTo(435,110,421,224,503,291);g.strokeStyle='#9c483e';g.lineWidth=8;g.stroke();g.strokeStyle='#ffdb81';g.lineWidth=3;g.stroke();
 stock(g,2700);grain(g,2800);
 const shellInk=material('white',tex(g),true),points=[],uv=[],indices=[],sides=18;
 for(const [x,ry,rz,cy] of ribs){for(let j=0;j<=sides;j++){
  let a=j*tau/sides;points.push(x,cy+ry*Math.cos(a),rz*Math.sin(a));uv.push((x+.57)/1.125,(1+Math.cos(a))*.5);
 }}
 for(let i=0;i<ribs.length-1;i++)for(let j=0;j<sides;j++){let a=i*(sides+1)+j,b=a+sides+1;indices.push(a,b,a+1,b,b+1,a+1)}
 const skin=new T.BufferGeometry();skin.setAttribute('position',new T.Float32BufferAttribute(points,3));skin.setAttribute('uv',new T.Float32BufferAttribute(uv,2));skin.setIndex(indices);skin.computeVertexNormals();mesh(head,skin,shellInk);
 const tail=group(head,-.54,.006,0);
 function fan(p,shape,root,colors){for(let i=0;i<shape.length-1;i++){
  const pt=(k)=>[shape[k][0],shape[k][1],.025*(k%2)];face(p,[[root[0],root[1],0],pt(i),pt(i+1)],colors[i%colors.length]);
  if(i%2===0)rod(p,[root[0],root[1],.012],pt(i),.006,'#edbe76',4);
 }}
 fan(tail,[[-.12,.165],[-.26,.235],[-.43,.253],[-.36,.147],[-.295,.062],[-.234,-.008],[-.32,-.093],[-.42,-.204],[-.28,-.184],[-.14,-.147],[-.085,-.082]],[.06,0],['#c15140','#e18347','#e9ab61']);
 fan(head,[[-.44,.172],[-.41,.299],[-.49,.389],[-.315,.363],[-.29,.418],[-.16,.379],[-.10,.429],[.05,.357],[.11,.31]],[-.20,.226],['#a54336','#da7548','#eab165']);
 fan(head,[[-.24,-.22],[-.3,-.35],[-.17,-.305],[-.11,-.35],[.055,-.24]],[-.075,-.19],['#b55238','#ec9b55']);
 for(const side of [-1,1]){
  const fin=group(head,.15,-.027,side*.164);fin.rotation.x=side*.23;
  fan(fin,[[0,0],[-.06,-.109],[-.205,-.196],[-.18,-.119],[-.25,-.101],[-.14,-.043]],[.018,.027],['#a4573d','#ebaa62','#ce7848']);
  const eye=group(head,.343,.138,side*.139);eye.rotation.y=side*.28;
  for(const [r,c,z] of [[.081,'#ad6246',0],[.070,'#ffda86',.005],[.056,'#fbecd1',.011],[.036,'#273839',.017],[.011,'#fff1bd',.023]]){
   const o=mesh(eye,new T.CircleGeometry(r,24),material(c,null,true),r<.02?.012:0,r<.02?.012:0,side*z);o.castShadow=false}
  rod(head,[.48,.061,side*.074],[.603,.028,side*.06],.012,'#bf573a',6);rod(head,[.603,.028,side*.06],[.66,.078,side*.07],.008,'#dba05b',6);
 }
 // Brass cap, suspension lines, bamboo ferrules and a silk knot below.
 rod(mast,[-.57,0,-.09],[-.57,2.48,-.09],.029,'#977048');
 for(let j=1;j<=6;j++)box(mast,-.57,j*.36,-.09,.069,.020,.066,'#dbc38c');
 rod(mast,[-.62,2.45,-.09],[.29,2.45,-.09],.026,'#a78350');
 // The two cords pivot under the crossbar; their bottom ends are transformed
 // from the actual moving bamboo hoops rather than painted onto the world.
 const cords=[[-.31,.30], [.15,.343]].map(([x,y])=>{
  const tie=new T.Vector3(x,y,.008),top=new T.Vector3(x-.13,2.45,-.09);
  const cord=mesh(mast,new T.CylinderGeometry(.009,.009,1,5),paper('#e6c68e'));
  return {tie,top,cord};
 });
 const knot=group(head,-.10,-.25,0);mesh(knot,new T.OctahedronGeometry(.044),paper('#b64038'));
 for(let j=-2;j<=2;j++)rod(knot,[j*.009,-.04,0],[j*.014,-.166+.015*Math.cos(j),.01],.007,'#c8513a',4);
 let deployment=0,angle=0,velocity=0,lastDrive=0;
 rigs.push({delay:.39,apply:q=>{
  deployment=smooth(q);foldingMast.rotation.z=(1-deployment)*HALF;packing.rotation.y=-(1-deployment)*HALF;
  // The standard lies along the margin of its own leaf. Its belly expands
  // between the ribs only once the board can accommodate the lantern.

 }});
 const end=new T.Vector3(),axis=new T.Vector3(),up=new T.Vector3(0,1,0);
 return (dt,pageAngle)=>{
  // Follow the change of bearing in world space. A stopped mast leaves the
  // lamp a little momentum on opening, closing, and mid-stroke reversal.
  const drive=foldingMast.rotation.z+pageAngle;
  if(deployment<.001||reduced){angle=0;velocity=0}
  else{
   velocity-=1.35*(drive-lastDrive);
   const steps=Math.max(1,Math.ceil(dt*120)),h=dt/steps;
   for(let n=0;n<steps;n++){velocity+=(-27*angle-3.8*velocity)*h;angle+=velocity*h}
  }
  lastDrive=drive;const swing=angle*deployment;
  head.position.set(-.13+.52*Math.sin(swing),2.45-.554*Math.cos(swing),0);
  head.rotation.z=.62*swing;head.scale.z=.08+.92*deployment;
  tail.rotation.y=.36*swing-.032*velocity*deployment;knot.rotation.z=-.63*swing-.045*velocity*deployment;
  head.updateMatrix();
  for(const {cord,top,tie} of cords){end.copy(tie).applyMatrix4(head.matrix);axis.subVectors(end,top);
   cord.position.copy(top).lerp(end,.5);cord.scale.y=axis.length();cord.quaternion.setFromUnitVectors(up,axis.normalize())}
 };
}

const swayCarp=carpStandard();
await breathe('lantern');

// Low garden wall in front of the little bookshop. The opening is physically
// cut through both stocks; the lane and the warm shop door are visible inside.
function readingGarden(){
 const hinge=group(pages[0],-.63,.058,-1.26),wall=group(hinge);wall.rotation.y=.18;hinge.userData.site='书舍';
 const cx=.13,cy=.49,r=.445;
 const circle=(rad,count=48)=>Array.from({length:count},(_,j)=>[cx+rad*Math.cos(j*tau/count),cy+rad*Math.sin(j*tau/count)]);
 const top=[[-.79,.83],[-.69,.81],[-.58,.79],[-.48,.80],[-.40,.84],[-.31,.91],[-.19,.997],[-.08,1.04],[.10,1.063],[.29,1.042],[.45,.985],[.55,.916],[.63,.89]];
 const contour=[[-.79,0],[.63,0],...top.slice().reverse()];
 const field=canvas2(440,326);field.fillStyle='#fff4d4';field.fillRect(0,0,440,326);
 for(let row=0;row<4;row++)for(let k=-1;k<12;k++){const bx=k*49+(row%2)*23,by=326-12*row;field.fillStyle=['#9b9f95','#a1a599','#92988d'][(row+k+4)%3];field.fillRect(bx,by-10,47,9)}
 stock(field,1800);grain(field,1300);const grille=[[-.70,.36],[-.44,.36],[-.44,.66],[-.70,.66]];
 cut(wall,contour,material('white',tex(field)),.041,[circle(r),grille]);
 cut(wall,circle(r+.035), spruce,.011,[circle(r+.002)]).position.z=.026;
 cut(wall,circle(r+.014),rimGold,.009,[circle(r+.003)]).position.z=.038;
 const window=group(wall,-.57,.51,.015);
 for(const sign of [-1,1]){box(window,sign*.119,0,0,.019,.288,.028,'#91694e');box(window,0,sign*.14,0,.25,.022,.028,'#91694e')}
 for(let j=-1;j<=1;j++){rod(window,[-.105,j*.072,0],[0,j*.072+.071,0],.009,'#9a7556',4);rod(window,[0,j*.072+.071,0],[.105,j*.072,0],.009,'#9a7556',4)}
 for(let i=0;i<top.length-1;i++){const a=top[i],b=top[i+1];
  rod(wall,[...a,.028],[...b,.028],.032,spruce,6);rod(wall,[a[0],a[1]-.017,.059],[b[0],b[1]-.017,.059],.009,rimGold,6);
  rod(wall,[a[0],a[1]+.027,.02],[b[0],b[1]+.027,.02],.017,'#e1e4d8',5)}
 for(const x of [-.755,.606]){box(wall,x,.36,.025,.064,.70,.042,'#bfc2b3');box(wall,x,.066,.036,.082,.13,.052,'#8a9589')}
 rod(wall,[-.102,.916,-.024],[-.102,.713,-.024],.007,agedGold);
 lantern(wall,-.102,.65,-.024,.082);
 // The bookshop's companion is seated just behind the circular cut.
 // A stack of thread-bound books and a letter share the same hinge.
 const ledge=group(hinge,.064,.123,-.189);
 ledge.rotation.y=.18;
 box(ledge,.10,.015,0,.561,.039,.255,'#75432d');
 box(ledge,.10,.04,0,.574,.015,.262,'#bc7c43');
 box(ledge,.10,.032,.13,.571,.009,.008,rimGold);
 const underCat=mesh(ledge,new T.CircleGeometry(.119,18),paper('#774228'),.177,.049,.009);
 underCat.rotation.x=-HALF;underCat.scale.y=.68;
 const stack=group(ledge,-.057,.05,.007);
 for(let j=0;j<3;j++){
  const volume=group(stack,.014*Math.sin(j*3.8),.023+j*.046,0);
  volume.rotation.y=.11-j*.098;
  const binding=['#913d29','#1c5558','#21426a'][j];
  box(volume,0,0,0,.204,.033,.145,'#f3d59a');
  for(const side of [-1,1])box(volume,0,.019*side,0,.216,.007,.155,binding);
  box(volume,-.102,0,0,.012,.044,.155,binding);
  for(let k=0;k<4;k++)box(volume,-.09,.023,(k-1.5)*.041,.041,.003,.004,bright);
 }
 const note=group(stack,.015,.189,.064);note.rotation.x=-.33;note.rotation.z=-.124;
 box(note,0,0,0,.143,.088,.006,'#fff2c2');
 for(const side of [-1,1])rod(note,[side*.07,.043,.004],[0,-.01,.005],.003,agedGold,4);
 mesh(note,new T.CircleGeometry(.015,10),paper('#b8271e'),0,-.01,.009);
 const cat=group(ledge,.178,.048,.015),cream=paper('#fff0cf'),ink=paper('#232733'),rose=paper('#cf6256');
 cat.rotation.y=-.31;
 mesh(cat,new T.IcosahedronGeometry(.108,1),cream,0,.121,-.026).scale.set(.83,1.24,.76);
 for(const side of [-1,1]){
  mesh(cat,new T.IcosahedronGeometry(.058,1),cream,side*.068,.056,-.029);
  mesh(cat,new T.IcosahedronGeometry(.031,1),cream,side*.031,.022,.062).scale.z=1.4;
  rod(cat,[side*.034,.03,.044],[side*.04,.127,.019],.024,cream,7);
 }
 const tail=new T.CatmullRomCurve3([[.068,.066,-.058],[.151,.064,-.021],[.175,.032,.056],[.127,.018,.102],[.07,.026,.115]].map(p=>new T.Vector3(...p)));
 mesh(cat,new T.TubeGeometry(tail,12,.019,6,false),ink);
 mesh(cat,new T.CylinderGeometry(.078,.079,.031,10),paper('#c72920'),0,.19,0);
 mesh(cat,new T.IcosahedronGeometry(.025,1),brass,0,.167,.079);
 const kitten=group(cat,0,.269,.003);
 mesh(kitten,new T.IcosahedronGeometry(.106,1),cream).scale.set(1.1,.894,.945);
 for(const side of [-1,1]){
  const ear=mesh(kitten,new T.ConeGeometry(.057,.112,4),side<0?ink:cream,side*.073,.081,0);
  ear.rotation.z=-side*.26;
  face(kitten,[[side*.047,.065,.047],[side*.107,.057,.04],[side*.084,.119,.027]],rose);
  const eye=mesh(kitten,new T.IcosahedronGeometry(.014,1),ink,side*.044,.005,.085);
  eye.scale.set(.89,1.36,1);
  mesh(kitten,new T.OctahedronGeometry(.005),bright,side*.044-.004,.012,.098);
  mesh(kitten,new T.IcosahedronGeometry(.012,0),rose,side*.071,-.016,.073).scale.set(1.4,.52,.42);
  for(let j=0;j<2;j++)rod(kitten,[side*.047,-.024-j*.008,.087],[side*.125,-.012-j*.033,.08],.0022,'#805843',4);
 }
 face(kitten,[[-.014,-.009,.104],[.014,-.009,.104],[0,-.021,.105]],'#8c3c36');
 batch(kitten);kitten.userData.liveHinge=true;
 batch(ledge);
 rigs.push({delay:.35,apply:q=>{
  ledge.position.y=.008+.115*smooth(q/.61);
  ledge.scale.y=.025+.975*hingeStroke(q);
 }});
 batch(wall);tab(hinge,-.46,0,.28);rigs.push({delay:.32,apply:q=>{wall.rotation.x=(1-hingeStroke(q))*HALF}});
 return t=>{
  const peek=.5+.5*Math.sin(t*.93);
  kitten.rotation.z=-.11+.29*peek;
  kitten.rotation.y=.14-.51*peek;
  kitten.rotation.x=-.14-.12*Math.cos(t*.84);
 };
}
const bookshopCat=readingGarden();
await breathe();
// Low courtyard rails guide the eye from forest to lane without closing
// the two approaches to the bridge. Each fence is one folding paper strip.
function lattice(x,z,width,angle){
 const p=pop(x,z,.39,angle);
 for(let i=0;i<4;i++){const xx=i*width/3;
  box(p,xx,.174,0,.058,.35,.065,oxblood);box(p,xx,.35,0,.086,.036,.09,spruce);mesh(p,new T.OctahedronGeometry(.043),rimGold,xx,.392,0)}
 for(const y of [.10,.265])box(p,width/2,y,0,width,.047,.041,lac);box(p,width/2,.29,0,width,.012,.046,rimGold);
 for(let i=1;i<12;i++){const xx=i*width/12;
 rod(p,[xx-.045,.13,.015],[xx+.045,.235,.015],.013,'#b48d61')}
}
lattice(-5.33,1.91,.89,-.29);lattice(-4.85,-1.75,1.13,.14);
lattice(3.37,-.45,1.19,.11);lattice(4.77,2.46,.66,-.59);
function stoneLamp(x,z,h){
 const p=pop(x,z,.35,.18);p.scale.setScalar(h);
 box(p,0,.037,0,.28,.074,.24,'#838e8b');box(p,0,.09,0,.20,.04,.16,'#a6aaa0');
 box(p,0,.22,0,.094,.24,.1,'#93a19a');box(p,0,.348,0,.21,.03,.18,'#9aa79d');
 box(p,0,.422,0,.159,.13,.14,material('#ffd68b',null,true));
 for(const xx of [-.076,.076])box(p,xx,.42,.076,.018,.15,.018,'#626f68');
 mesh(p,new T.ConeGeometry(.185,.115,4),spruce,0,.555,0).rotation.y=Math.PI/4;
 mesh(p,new T.ConeGeometry(.168,.086,4),paper('#e9ecdf'),0,.586,0).rotation.y=Math.PI/4;
 mesh(p,new T.OctahedronGeometry(.041),rimGold,0,.65,0)
}
// The stone edging and snow share a stepped silhouette beneath the plum.
function snowGarden(x,z){
 const rock=pop(x,z,.35,.15);
 for(let i=0;i<9;i++){
  const xx=(i-4)*.173,high=.1+.15*(1+Math.sin(i*4.61)),w=.15+.064*Math.cos(i*7.8);
  const cap=[[-w,high*.34],[-.69*w,high*.91],[.11*w,high],[.77*w,high*.69],[w,high*.48]];
  const stone=cut(rock,[[-w*.65,0],...cap,[w*.72,.012]],i%2?'#475e61':'#667a78',.086);
  stone.position.set(xx,0,.10*Math.sin(i*1.8));
  const snow=cut(rock,cap.concat([[.41*w,high*.59],[-.04*w,high*.76],[-w*.54,high*.65]]),'#f6eee4',.02);
  snow.position.set(xx,.014,stone.position.z+.06);
 }
}
snowGarden(3.69,-.79);
stoneLamp(2.75,-.41,.84);
stoneLamp(-2.62,1.74,1.07);stoneLamp(2.45,1.64,.95);stoneLamp(-4.72,-.04,.85);
// A candy seller parks beside the lantern shop. Two spoked wheels, handles
// and ruby fruit skewers give the cart a silhouette distinct from the stalls.
{
 const p=pop(-3.65,2.77,.49,-.17);p.parent.userData.site='花灯';
 for(const xx of [-.23,.23]){
  const rim=mesh(p,new T.TorusGeometry(.125,.017,5,16),paper('#77553e'),xx,.138,.049);
  for(let j=0;j<4;j++){let a=j*Math.PI/4;rod(p,[xx-.115*Math.cos(a),.138-.115*Math.sin(a),.058],[xx+.115*Math.cos(a),.138+.115*Math.sin(a),.058],.008,'#b68f5b')}
 }
 box(p,0,.29,0,.57,.16,.18,'#a04536');box(p,0,.38,0,.64,.034,.22,'#d3a06a');
 for(let j=-2;j<=2;j++){let dx=j*.075,top=.68+(2-Math.abs(j))*.06;
  rod(p,[dx*.58,.385,0],[dx*1.55,top+.025,0],.009,'#b99559');
  for(let k=0;k<3;k++){const y=top-k*.073;
   mesh(p,new T.IcosahedronGeometry(.039,1),paper(k%2?'#a3352b':'#c64931'),dx*(.58+.97*(y-.385)/(top-.385)),y,.014)}
 }
 rod(p,[.26,.27,0],[.53,.38,0],.016,'#885c45')
}
// A timber landing joins the foreground bank and the ferry's sweep.
{
 const x=1.28,z=2.95,base=group(pages[1],x,.047,z);base.rotation.y=-.10;
 for(let j=0;j<6;j++){const board=box(base,0,.006,-.029-j*.066,.60,.014,.058,j%2?'#a88a6b':'#96775b');
  box(base,-.175,.015,board.position.z,.18,.006,.041,'#d2c8af')}
 batch(base);
 const posts=pop(x,z,.51,-.1);
 for(const xx of [-.265,.265]){box(posts,xx,.13,0,.059,.26,.062,'#85664c');
  for(let j=0;j<2;j++)box(posts,xx,.19+j*.031,0,.073,.018,.076,'#cfad7a');
  box(posts,xx,.265,0,.07,.022,.073,'#e4e2d0')}
}
function shopPennant(x,z,side,label){
 const p=pop(x,z,.47,side*.21);p.parent.userData.site=label;
 rod(p,[0,0,0],[0,1.27,0],.022,'#86684d');rod(p,[-.035,1.22,0],[side*.37,1.22,.01],.018,'#b3955d');
 const g=canvas2(120,282);g.fillStyle='#a13d35';g.fillRect(0,0,120,282);g.fillStyle='#235348';g.fillRect(8,0,96,282);
 g.strokeStyle='#e7be79';g.lineWidth=2;g.strokeRect(10,9,100,241);
 for(let j=0;j<label.length;j++)textAt(g,label[j],60,78+j*68,52,'#fbe2a4','Songti SC','bold');
 stock(g,650);grain(g,580);const banner=group(p,side*.194,1.16,.016);
 cut(banner,[[-.136,0],[.136,0],[.139,-.57],[.079,-.547],[.011,-.596],[-.056,-.56],[-.125,-.591]],material('white',tex(g),true),.009);
 for(const dx of [-.092,.088])rod(p,[side*.194+dx,1.22,0],[side*.194+dx,1.145,.013],.009,'#ab8550',4);
}
shopPennant(5.09,1.55,-1,'春茶');shopPennant(-5.16,.17,1,'年糕');
await breathe();
// A small sculpted lion-dance lantern at the lantern market (echoing the original lion card gently inside the town).
const lionLanternRig={sway:null};
{
 const p=pop(-2.02,1.62,.44,.22);p.parent.userData.site='花灯';
 box(p,0,.045,0,.22,.09,.22,'#6e5645');
 rod(p,[0,.08,0],[0,1.22,0],.019,'#7e533e');
 rod(p,[-.02,1.20,0],[.26,1.20,.02],.014,'#a9844e');
 const hang=group(p,.24,1.18,.02);lionLanternRig.sway=hang;
 hang.userData.liveHinge=true;
 rod(hang,[0,0,0],[0,-.16,0],.007,'#d8ad62');
 const head=group(hang,0,-.28,0);
 mesh(head,new T.SphereGeometry(.14,14,10),new T.MeshBasicMaterial({color:0xde3b2c}),0,0,0).scale.set(1.06,.92,.95);
 // Warm cream brow & mane tufts
 mesh(head,new T.TorusGeometry(.125,.028,6,14,Math.PI),paper('#faebd0'),0,.03,.06);
 for(const s of [-1,1]){
  mesh(head,new T.SphereGeometry(.036,8,6),new T.MeshBasicMaterial({color:0xfff0c2}),s*.055,.022,.118);
  mesh(head,new T.SphereGeometry(.018,6,4),paper('#231b1a'),s*.055,.02,.142);
  mesh(head,new T.SphereGeometry(.04,7,6),paper('#2c7f70'),s*.108,.098,.02);
 }
 // Golden forehead mirror + glowing nose + silk tassel below
 mesh(head,new T.CircleGeometry(.036,12),new T.MeshBasicMaterial({color:0xffd875}),0,.095,.13);
 mesh(head,new T.SphereGeometry(.026,7,6),paper('#c82e24'),0,-.022,.138);
 rod(head,[0,-.12,0],[0,-.26,0],.008,'#f0bf62');
 mesh(head,new T.ConeGeometry(.03,.095,8),paper('#b9261f'),0,-.28,0);
}
// Small paper figures: padded coats, contrasting scarves and inked faces.
function portrait(p,x,y,z,scale,child=false){
 const head=group(p,x,y,z);head.scale.setScalar(scale);
 mesh(head,new T.SphereGeometry(.095,9,7),paper('#f4bb80'),0,0,0);
 mesh(head,new T.SphereGeometry(.103,10,6,0,tau,0,1.48),paper('#332327'),0,.009,-.012);
 for(const d of [-1,1]){
  mesh(head,new T.SphereGeometry(.011,6,4),coal,d*.039,-.004,.087);
  mesh(head,new T.SphereGeometry(.014,6,4),paper('#dc7653'),d*.059,-.023,.07);
  mesh(head,new T.SphereGeometry(.025,6,4),paper('#3d2626'),d*.085,.019,.012);
 }
 if(child){
  for(const d of [-1,1]){
   mesh(head,new T.SphereGeometry(.042,8,6),paper('#422828'),d*.075,.09,-.012);
   mesh(head,new T.OctahedronGeometry(.025),lac,d*.069,.092,.024)
  }
 }else{
  mesh(head,new T.SphereGeometry(.052,8,5),paper('#342229'),.006,.098,-.059);
  rod(head,[-.09,.102,-.039],[.081,.124,-.039],.008,rimGold);
 }
}
function guest(x,z,c,size,umbrella=false){
 const p=pop(x,z,.48,.12),person=group(p),child=size<1;
 person.scale.setScalar(size);person.rotation.y=x>0?-.64:.53;
 const coat=paper(c),collar=paper(child?'#f7df9e':'#f9e9c8');
 for(let d of [-1,1]){
  box(person,d*.046,.065,0,.056,.13,.079,'#424d4b');
  box(person,d*.047,.018,.024,.067,.038,.124,'#352d2d');
  rod(person,[d*.063,.321,.005],[d*.129,.242,.079],.043,coat,7);
  rod(person,[d*.118,.259,.071],[d*.127,.241,.081],.045,collar,7);
  mesh(person,new T.SphereGeometry(.033,6,4),paper('#e8ac78'),d*.13,.24,.091);
 }
 mesh(person,new T.CylinderGeometry(.071,.131,.235,9),coat,0,.214,0);
 mesh(person,new T.CylinderGeometry(.13,.138,.024,9),collar,0,.102,0);
 mesh(person,new T.CylinderGeometry(.092,.086,.053,10),collar,0,.338,0);
 box(person,-.032,.277,.099,.035,.142,.023,collar).rotation.z=-.18;
 for(let j=0;j<3;j++)mesh(person,new T.OctahedronGeometry(.012),brass,.033,.294-j*.045,.096+j*.01);
 portrait(person,0,.438,0,1,child);
 if(umbrella){
  rod(person,[.123,.235,.098],[.23,.861,.065],.012,'#996439');
  const shade=group(person,.205,.795,.066);shade.rotation.z=-.14;
  const v=(k,y,r)=>[Math.sin(k*tau/16)*r,y,Math.cos(k*tau/16)*r];
  for(let j=0;j<16;j++){
   face(shade,[[0,.079,0],v(j,-.018,.248),v(j+1,-.018,.248)],j%2?'#c13726':'#ce4930');
   face(shade,[v(j,-.018,.248),v(j,-.066,.309),v(j+1,-.066,.309),v(j+1,-.018,.248)],'#ad2926');
   rod(shade,[0,.084,0],v(j,-.018,.248),.004,agedGold);
   rod(shade,v(j,-.066,.309),v(j+1,-.066,.309),.006,brass);
   mesh(shade,new T.OctahedronGeometry(.012),brass,...v(j,-.029,.248))
  }
  mesh(shade,new T.OctahedronGeometry(.035),rimGold,0,.101,0);
 }else if(child){
  rod(person,[-.131,.239,.097],[-.263,.342,.23],.008,oxblood);
  rod(person,[-.263,.342,.23],[-.263,.255,.23],.006,rimGold);
  lantern(person,-.263,.198,.23,.071);
 }
}
guest(-2.24,1.94,'#236064',1.06,true);guest(-1.995,2.24,'#b23432',.77);
guest(2.142,1.39,'#bb3a2e',.86);guest(2.48,1.02,'#305e59',1.06);

// Cut stone toes continue the bridge approaches beyond the inked edge.
function landing(side,x,z,rx,rz){
 const p=group(pages[side],x,.032,z);
 for(let j=0;j<3;j++){
  const o=mesh(p,new T.CylinderGeometry(1,1,.018,24),paper(['#6f8278','#b9ae93','#ebe9da'][j]),0,.009+j*.016,0);
  o.scale.set(rx-j*.019,1,rz-j*.017);
 }
 for(let j=0;j<13;j++){
  const a=j*tau/13;
  const slab=box(p,Math.sin(a)*(rx-.078),.046,Math.cos(a)*(rz-.078),.222,.012,.094,j%2?'#c0bbac':'#d2c8b3');slab.rotation.y=a;
 }
 batch(p);
}
landing(0,-2.17,1.92,.625,.619);landing(1,2.18,1.24,.664,.558);
function nandina(x,z,scale){
 const p=pop(x,z,.44,0);p.scale.setScalar(scale);
 for(let j=0;j<7;j++){
  const a=j*2.394,xx=.236*Math.sin(a),zz=.183*Math.cos(a),yy=.24+j*.048;
  rod(p,[0,0,0],[xx,yy,zz],.008,'#69533b');
  for(let k=0;k<7;k++){
   const sign=k%2?-1:1,f=.4+.08*k;
   const origin=[xx*f,yy*f,zz*f],tip=[xx*f+sign*.144,yy*f+.102,zz*f+Math.sin(k)*.079];
   const mid=[xx*f+sign*.062,yy*f+.077,zz*f+.045];
   const color=['#215846','#47694c','#8c442c','#813529'][(k+j)%4];
   face(p,[origin,mid,tip],color);face(p,[origin,tip,[mid[0],mid[1]-.043,mid[2]-.039]],'#406750');
  }
  for(let k=0;k<5;k++)mesh(p,new T.IcosahedronGeometry(.024,0),paper(k%2?'#eb4330':'#ad221a'),xx+Math.sin(k*2.4)*.037,yy+.014*k,zz+.02*Math.cos(k*3));
 }
}
nandina(2.94,1.14,.79);nandina(-4.38,2.41,.72);nandina(-.98,-.995,.86);
nandina(5.16,1.745,.78);nandina(2.91,-.716,1.14);

// Reeds, snow-capped stones and the little ferry approach print onto each leaf.
for(const [x,z,dir] of [[-2.84,2.68,1],[2.98,2.24,-1],[2.5,2.74,1],[-.98,-.53,1],[1.12,-.21,-1]]){
 const bank=pop(x,z,.48,dir*.16);
 for(let j=0;j<9;j++){let dx=(j-4)*.081,h=.17+.26*(.5+.5*Math.cos(j*2.6));
  cut(bank,[[dx,0],[dx+dir*.045,h*.74],[dx+dir*(.071+.012*j),h],[dx+.025,h*.37]],j%3?'#958462':'#bf9a69',.012);
  if(j%3===0)rod(bank,[dx+.035,h*.64,0],[dx+.075,h+.065,0],.021,'#885b40');
 }
 for(let j=0;j<3;j++){const a=(j-1)*.19,b=.07+.03*(j%2);mesh(bank,new T.IcosahedronGeometry(b,0),paper('#96a6a1'),a,b*.42,.025);mesh(bank,new T.IcosahedronGeometry(b*.9,0),paper('#ebe9da'),a,b*.82,.03)}
}
await breathe('figures');
const skiff=group(pages[1],1.08,.09,2.45),hull=group(skiff);skiff.userData.site='拱桥';
for(let side of [-1,1]){
 const cheek=group(hull,0,0,side*.105);cheek.rotation.x=side*.29;
 cut(cheek,[[-.61,.18],[-.4,.035],[.34,.017],[.61,.17],[.44,.16],[.29,.10],[-.37,.11]],'#824b35',.019);
 cut(cheek,[[-.60,.18],[-.36,.098],[.30,.086],[.60,.17],[.33,.115],[-.36,.127]],'#e1af72',.013).position.z=side*.012;
}
box(hull,0,.067,0,.77,.04,.185,'#6f5340');
for(let x of [-.23,.19])box(hull,x,.119,0,.095,.027,.239,'#b98b60');
// A hand-bent indigo roof: eleven pleats, five split-bamboo hoops,
// covered ends and a warm interior. It travels with the gunwale.
const awning=group(hull,.028,.136,0);
const ends=[-.218,-.112,0,.112,.218];
const arch=(x,n,delta=0)=>{
 const a=n*Math.PI/12;
 return [x,(.198+delta)*Math.sin(a),(.143+delta)*Math.cos(a)]
};
for(let n=0;n<12;n++){
 const a=arch(-.218,n),b=arch(.218,n),c=arch(.218,n+1),d=arch(-.218,n+1);
 face(awning,[a,b,c,d],['#193038','#293b40','#203743','#283f46'][n%4]);
 face(awning,[arch(-.218,n,-.008),arch(-.218,n+1,-.008),arch(.218,n+1,-.008),arch(.218,n,-.008)],'#69422d');
 for(const x of ends){
  const exposed=Math.abs(x)>.20;
  rod(awning,arch(x,n,.003),arch(x,n+1,.003),exposed?.009:.005,
    exposed?'#dfad68':'#b28556',6);
  if(exposed)rod(awning,arch(x,n,-.007),arch(x,n+1,-.007),.007,'#563d32',5);
 }
}
for(const side of [-1,1]){
 box(awning,0,.005,side*.143,.467,.017,.019,'#c99657');
 box(awning,0,-.019,side*.129,.49,.025,.025,'#825034');
}
batch(awning);
const ferryman=group(hull,-.356,.122,-.008);
cut(ferryman,[[-.105,0],[-.077,.18],[.01,.235],[.087,.17],[.13,.03]],'#416966',.06);
portrait(ferryman,0,.26,.008,.724);
mesh(ferryman,new T.ConeGeometry(.145,.096,12),paper('#be975f'),0,.36,0);
 for(let d of [-1,1])rod(ferryman,[d*.063,.182,.031],[.107*d,.118,.108],.028,'#3b6462');
const scull=group(ferryman,0,.13,.07);
rod(scull,[-.13,.16,0],[.33,-.18,.13],.014,'#b38a60');rod(scull,[.31,-.17,.13],[.43,-.26,.17],.026,'#8a684f');
rod(hull,[.306,.123,0],[.306,.494,0],.013,'#b08047');
rod(hull,[.306,.494,0],[.449,.494,0],.012,'#ca914d');
rod(hull,[.425,.491,0],[.425,.441,0],.006,'#fecc75');
const bowLamp=lantern(hull,.425,.357,0,.087);
const ember=mesh(bowLamp,new T.SphereGeometry(.056,9,5),material('#fff3b8',null,true),0,0,.045);
ember.castShadow=ember.receiveShadow=false;
const wick=new T.Sprite(lanternHalo);
wick.position.set(0,0,.12);
wick.scale.setScalar(.543);
bowLamp.add(wick);
const boatPoint=new T.Vector3(),bowPoint=new T.Vector3();
const boatEnvelope=[
 [awning,[-.218,.21,0]],[awning,[.218,.21,0]],[ferryman,[0,.414,0]],
 [bowLamp,[0,.14,0]],[hull,[-.60,.19,0]],[hull,[.60,.18,0]]
];
function course(t,amount){
 const glide=smooth((amount-.369)/.481);
 return {x:.015+glide*(.903+.251*Math.sin(t*.41)),
   z:1.18+glide*(1.081+.087*Math.cos(t*.62)),yaw:-.395+.092*Math.sin(t*.58)}
}
function toWater(x,z){
 return {x:840+(x-(x>=0?.003:-.003))*840/5.994,y:525+z*1050/7.46}
}
function afloat(t,amount){
 const position=course(t,amount),raise=smooth((amount-.206)/.412);
 hull.rotation.x=.031*raise*Math.sin(t*1.7);
 skiff.rotation.y=position.yaw;
 skiff.position.set(position.x,.043+.009*raise,position.z);
 // Fold the little sail-shaped figure into the stern first. The hood and
 // mast stay below the underside of the moving bridge until the bow exits.
 const crouch=1-smooth((amount-.288)/.378);
 ferryman.rotation.x=crouch*1.21;
 ferryman.rotation.z=.038*raise*Math.sin(t*1.7-.4);
 scull.rotation.z=.26*raise*Math.sin(t*1.7);
 scull.rotation.y=.24*raise*Math.cos(t*1.7);
 hull.scale.y=.036+.964*raise;
 awning.scale.y=.117+.883*smooth((amount-.218)/.409);
 skiff.updateWorldMatrix(true,true);
 joints.underpass=Infinity;
 for(const [node,tip] of boatEnvelope){
  boatPoint.set(...tip).applyMatrix4(node.matrixWorld);
  joints.underpass=Math.min(joints.underpass,soffitAt(boatPoint.x,boatPoint.z)-boatPoint.y);
 }
 bowPoint.setFromMatrixPosition(bowLamp.matrixWorld);
 joints.bow=bowPoint.toArray();
}
// Red-gold lotus votives are separate folded petals; a wet paper glint
// beneath each one carries its colour into the same ripples as the firelight.
const votives=[];
function lotus(x,z,r,phase){
 const p=group(pages[x<0?0:1],x,.058,z),flower=group(p),warm=material('#ffd281',null,true);
 for(let ring=0;ring<2;ring++)for(let k=0;k<7;k++){
  const a=tau*(k+ring*.5)/7,petal=group(flower);petal.rotation.y=a;
  const b=group(petal,0,ring*.018,r*(ring?.14:.19));b.rotation.x=ring?.55:.96;
  const width=r*(ring?.42:.51),len=r*(ring?.91:1.05);
  face(b,[[0,0,0],[-width*.81,len*.36,.009],[-width*.68,len*.69,.012],[0,len,.024]],ring?'#f7c781':'#c95d4b');
  face(b,[[0,0,0],[0,len,.024],[width*.81,len*.68,.009],[width,len*.34,0]],ring?'#ed9867':'#eb8c6d');
 }
 mesh(flower,new T.SphereGeometry(r*.28,8,5),warm,0,r*.56,0);
 const gradient=canvas2(96,96),ink=gradient.createRadialGradient(48,48,1,48,48,46);ink.addColorStop(0,'#ffbd6ad9');ink.addColorStop(.4,'#ffc27176');ink.addColorStop(1,'#ed986400');
 gradient.fillStyle=ink;gradient.fillRect(0,0,96,96);
 const glow=mesh(p,new T.PlaneGeometry(r*2.8,r*3.5),new T.MeshBasicMaterial({map:tex(gradient),transparent:true,opacity:.43,depthWrite:false,blending:T.AdditiveBlending}),0,-.010,r*.4);
 glow.castShadow=false;glow.rotation.x=-HALF;glow.renderOrder=3;batch(flower);votives.push({p,flower,x,z,phase});
}
lotus(-.90,2.46,.124,1.1);lotus(-1.19,2.35,.092,2.4);lotus(1.97,2.08,.128,.3);
function driftLotus(t,q){
 for(const {p,flower,x,z,phase} of votives){const wave=Math.sin(t*.70+phase);
 p.position.set(x+.035*wave,.066,z+.021*Math.cos(t*.47+phase));flower.rotation.set(.077*wave,t*.08+phase,.059*Math.cos(t*.85+phase));p.visible=q>.01;p.scale.y=.05+.95*q}
}
await breathe('skiff');
const procession=group(pages[0],-1.74,.075,.07),dragon=[];
for(let i=0;i<8;i++){
 const node=group(procession,(i-3.5)*.195,0,.009*i);
 const lift=.72+.10*Math.sin(i*1.02)+.14*(i/7)**4;
 const width=i===0?.21:.30;
 cut(node,[[-width*.6,0],[-width*.51,.107],[0,.155],[width*.54,.096],[width*.66,-.03],[0,-.077]],i%2?'#bc4836':'#cc5b38',.032);
 cut(node,[[-width*.52,.014],[-width*.31,.068],[0,.016],[width*.27,.064],[width*.55,.02],[width*.34,-.023],[0,-.04]],'#f6c167',.014).position.z=.028;
 cut(node,[[-.080,.105],[-.118,.22],[-.022,.161],[.031,.233],[.061,.125]],'#e8a742',.017);
 if(i===7){
 cut(node,[[-.14,.13],[-.22,.28],[-.05,.23],[-.14,.39],[.035,.26],[.08,.17],[.19,.185],[.26,.13],[.21,.068],[.07,.081],[.09,.032],[.235,.021],[.19,-.042],[.034,-.052],[-.08,.035]],'#b74334',.046).position.z=.04;
 cut(node,[[-.085,.18],[-.13,.25],[-.008,.21],[.054,.24],[.091,.156],[.211,.158],[.23,.122],[.083,.124]],'#ffd47b',.015).position.z=.08;
 const eye=mesh(node,new T.CircleGeometry(.047,12),material('#fff0ad',null,true),.038,.15,.084);mesh(node,new T.CircleGeometry(.022,10),paper('#292f32'),eye.position.x+.01,.155,.087);
 cut(node,[[.08,.04],[.12,.01],[.08,-.135],[.05,-.069],[.028,-.122],[.021,-.014]],'#d68048',.015).position.z=.06;
 }
 if(i===7){
  for(const side of [-1,1]){
   rod(node,[.2,.12,.096],[.28,.18+side*.045,.098],.009,'#ffcf78');
   rod(node,[.28,.18+side*.045,.098],[.326,.167+side*.06,.10],.007,'#ffcf78');
  }
  cut(node,[[.12,.085],[.166,.082],[.14,.044]],'#ffe9b2',.01).position.z=.09;
 }
 // Lamplight glows through the coloured front sheet, leaving the cut edges dark.
 node.traverse(o=>{
  if(!Array.isArray(o.material))return;
  const face=o.material[0].clone();
  face.emissive.copy(face.color).multiplyScalar(.52);
  o.material[0]=face;
 });
 batch(node);let pole;
 if(i===1||i===4||i===6){pole=rod(procession,[node.position.x,.2,.007],[node.position.x,lift,.007],.015,'#a67e4a');
 const puppet=group(procession,node.position.x,0,.045);
 box(puppet,-.048,.08,0,.056,.15,.075,'#414c52');box(puppet,.045,.072,0,.06,.14,.08,'#424957');
 cut(puppet,[[-.099,.114],[-.085,.253],[-.04,.303],[.05,.299],[.091,.261],[.103,.115]],i===4?'#3b7772':'#b34b39',.075);
 portrait(puppet,0,.356,.018,.711);
 for(let d of [-1,1]){
  rod(puppet,[d*.067,.248,.02],[d*.015,.306,.053],.029,'#ba4429');
  mesh(puppet,new T.OctahedronGeometry(.024),paper('#efae79'),d*.015,.301,.052)
 }
 box(puppet,0,.396,.025,.145,.026,.132,'#b63229');batch(puppet);
 }
 dragon.push({node,lift,pole});await breathe();
}
function dance(t,open){
 const rise=smooth((open-.46)/.54);
 procession.rotation.x=(1-rise)*HALF;
 procession.position.x=-1.74+.032*Math.sin(t*1.13)*rise;
 procession.rotation.y=-.14*rise;
 dragon.forEach(({node,lift,pole},i)=>{const phase=t*2.25-i*.68,bob=.084*Math.sin(phase);
 node.position.y=lift+bob;node.rotation.z=.13*Math.cos(phase);
 if(pole){pole.position.y=(lift+bob+.2)/2;pole.scale.y=(lift+bob-.2)/(lift-.2)}
 });}

// Freeze only the geometry fixed to a particular hinge. Build the final
// attributes into typed buffers once, without expanding indexed meshes into
// clones and three temporary arrays for every tree, tile, or bell.
function* segments(root){
 root.updateWorldMatrix(true,true);
 const inverse=root.matrixWorld.clone().invert(),sets=new Map(),old=[];
 root.traverse(o=>{
  if(!o.isMesh||o.children.length||o.isInstancedMesh||o.userData.movingTail)return;
  for(let ancestor=o.parent;ancestor&&ancestor!==root;ancestor=ancestor.parent)
   if(ancestor.userData.liveHinge)return;
  const materials=Array.isArray(o.material)?o.material:[o.material];
  if(materials.some(m=>m.transparent||m.isShaderMaterial))return;
  const source=o.geometry;
  const m4=new T.Matrix4().multiplyMatrices(inverse,o.matrixWorld);
  const m3=new T.Matrix3().getNormalMatrix(m4);
  const groups=Array.isArray(o.material)?source.groups:
   [{start:0,count:source.index?.count||source.attributes.position.count,materialIndex:0}];
  for(const {start,count,materialIndex} of groups){
   const m=materials[materialIndex];
   let key=m;
   if(m.map===fiber&&m.isMeshLambertMaterial&&!m.emissive.getHex())key=dyed;
   if(m.userData.foil)key=foil;
   const batch=sets.get(key)||{parts:[],size:0};
   batch.parts.push({m,m4,m3,source,start,count});
   batch.size+=count;
   sets.set(key,batch);
  }
  old.push(o);
 });
 yield;
 const v=new T.Vector3();
 for(const [mat,{parts,size}] of sets){
  const p=new Float32Array(size*3),n=new Float32Array(size*3),t=new Float32Array(size*2);
  const c=mat.vertexColors?new Float32Array(size*3):null;
  let index=0,last=0;
  for(const {m,m4,m3,source,start,count} of parts){
   const {position,normal,uv,color}=source.attributes;
   for(let k=start;k<start+count;k++,index++){
    const i=source.index?source.index.getX(k):k;
    v.fromBufferAttribute(position,i).applyMatrix4(m4).toArray(p,index*3);
    if(normal)v.fromBufferAttribute(normal,i).applyNormalMatrix(m3).toArray(n,index*3);
    if(uv){t[2*index]=uv.getX(i);t[2*index+1]=uv.getY(i)}
    if(c){
     if(color)v.fromBufferAttribute(color,i).toArray(c,index*3);
     else m.color.toArray(c,index*3);
    }
   }
   if(index-last>16384){yield;last=index}
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(p,3));
  g.setAttribute('normal',new T.BufferAttribute(n,3));
  g.setAttribute('uv',new T.BufferAttribute(t,2));
  if(c)g.setAttribute('color',new T.BufferAttribute(c,3));
  mesh(root,g,mat);
 }
 for(const o of old){o.removeFromParent();o.geometry.dispose()}
}
function batch(root){for(const _ of segments(root)){}}
async function pack(root){for(const _ of segments(root))await breathe()}
for(const {pivot} of pops){
 await pack(pivot);const relief=group(pivot);for(const obj of [...pivot.children])if(obj!==relief)relief.add(obj);
 // Compress the original illustrative relief only once, when cutting the fixed prop.
 pivot.userData.relief=relief;relief.scale.z=.047;const tabBase=group(pivot.parent,pivot.position.x,.044,pivot.position.z);
 tab(tabBase,0,0,.20,pivot.position.z>1?1:-1);
 pivot.position.y=.082;
}
// The print coordinates are shared with the two inner leaves. Moving ink is
// clipped to the scalloped shoreline, so neither half bridges the real hinge.
await breathe('markets');
// Tabs on a common foot never move separately. Keep one batch per foot,
// preserving the transformations and the shop that receives a tap.
for(const part of glue.values()){
 batch(part);
 part.traverse(o=>{if(o.isMesh)o.castShadow=false});
}
glue.clear();
// Scored pieces are non-indexed extrusions. Store their two inks per
// vertex so the front and edge need only one draw and one shadow pass.
book.traverse(o=>{
 const mats=o.material,g=o.geometry;
 if(!Array.isArray(mats)||!g||g.index||!g.groups.length||
    mats.some(m=>m.map!==fiber||!m.isMeshLambertMaterial||m.transparent||m.emissive.getHex()))return;
 const colours=new Float32Array(g.attributes.position.count*3);
 for(const {start,count,materialIndex} of g.groups){
  const tint=mats[materialIndex].color;
  for(let i=start;i<start+count;i++)tint.toArray(colours,i*3);
 }
 g.setAttribute('color',new T.BufferAttribute(colours,3));g.clearGroups();
 o.material=dyed;
});
await breathe('tabs');
const inkLayers=[];
for(const [i,left,right] of [[0,450,840],[1,840,1490]]){
 const top=i?60:405,bottom=955,g=canvas2(right-left,bottom-top),map=tex(g);
 map.generateMipmaps=false;map.minFilter=T.LinearFilter;
 const w=(right-left)*5.994/840,h=(bottom-top)*7.46/1050;
 const layer=mesh(pages[i],new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false}),
 (i?3:-3)+((left+right)/2-(i*840+420))*5.994/840,.034,((top+bottom)/2-525)*7.46/1050);
 layer.rotation.x=-HALF;layer.castShadow=false;
 inkLayers.push({layer,g,map,left,top});
}
function koi(g,x,y,angle,phase,n){
 g.save();g.translate(x,y);g.rotate(angle);const beat=Math.sin(phase),tail=beat*5;
 g.fillStyle='#152e4280';g.beginPath();g.ellipse(2,5,23,6,0,0,tau);g.fill();
 poly(g,[[-11,0],[-24,tail-4],[-31,tail-8],[-28,tail+1],[-31,tail+7],[-22,tail+4]],'#e6a16b');
 poly(g,[[0,2],[-8,12],[5,7],[10,1]],'#d39260');poly(g,[[-1,-2],[-8,-10],[8,-5]],'#dbad81');
 g.save();g.beginPath();g.ellipse(1,0,20,6.8,.03*beat,0,tau);g.fillStyle=n%3?'#ebcc95':'#e78c42';g.fill();g.clip();
 for(const [a,b,r] of [[-10,2,5],[3,-3,6],[15,2,4]])circ(g,a,b,r,n%3===2?'#925646':'#ba5037');
 g.restore();circ(g,15,-2.5,1.25,'#392e33');g.restore();
}
const swimmers=[[795,862,97,29,.23,0],[881,827,110,26,.18,2],[1036,853,82,28,.43,4.45],[1161,753,48,17,.28,5],[825,519,65,24,.16,4]];
let lastInk=-1;
function animatePond(t,rise){
 const {x:bx,y:by}=toWater(bowPoint.x,bowPoint.z);
 const frame=K.waterKey(t,rise,bx,by);
 if(frame===lastInk)return;
 lastInk=frame;
 const reflectionX=(bx-840)*5.994/840+(bx>=840?.003:-.003);
 const reflectionZ=(by-525)*7.46/1050;
 joints.lightError=Math.hypot(reflectionX-bowPoint.x,reflectionZ-bowPoint.z);
 joints.water=[reflectionX,reflectionZ];
 const fish=swimmers.map(([x,y,rx,ry,s,p])=>{
   const a=t*s+p;
   let fx=x+rx*Math.cos(a),fy=y+ry*Math.sin(a),alarm=0;
   for(const wave of touchWaves){const age=t-wave.start;if(age<0||age>3)continue;
    const dx=fx-wave.x,dy=fy-wave.y,dist=Math.hypot(dx,dy),push=Math.max(0,1-dist/130)*Math.sin(Math.PI*age/3)**2;
    fx+=dx/(dist+1)*push*22;fy+=dy/(dist+1)*push*14;alarm+=push*3;
   }
   return {x,y,rx,ry,s,p,fx,fy,a,alarm};
 });
 const near=fish.reduce((a,f)=>Math.hypot(f.fx-bx,f.fy-by)<Math.hypot(a.fx-bx,a.fy-by)?f:a);
 const distance=Math.hypot(near.fx-bx,near.fy-by);
 const split=smooth((78-distance)/57)*smooth((rise-.48)/.37);
 const carpAngle=Math.atan2(near.fy-by,near.fx-bx);
 joints.carpDistance=distance;
 joints.wake=split;
 for(const {g,map,left,top} of inkLayers){
  g.clearRect(0,0,g.canvas.width,g.canvas.height);g.save();g.translate(-left,-top);g.clip(waterOutline);
  // A lantern reflected in rippled water breaks into broad amber bands
  // near its foot and narrow, offset slivers toward the viewing edge.
  for(const [cx,cy,reach,width] of [[664,716,169,32],[1015,685,180,40],[1170,739,112,26],[810,460,158,22],[1346,708,129,37],[920,304,142,16],[696,519,113,18]]){
   const glow=g.createRadialGradient(cx,cy,1,cx,cy,reach);glow.addColorStop(0,'#ffd89152');glow.addColorStop(.46,'#eeae6029');glow.addColorStop(1,'#dc8c4c00');
   g.save();g.translate(cx,cy);g.scale(.31,1);g.translate(-cx,-cy);g.fillStyle=glow;g.fillRect(cx-reach,cy-reach,2*reach,2*reach);g.restore();
   for(let row=0;row<32;row++){const f=row/32,y=cy+reach*f,phase=t*1.6+row*.85;
    const drift=Math.sin(phase)*4+Math.sin(row*2.3+t*.7)*f*13,len=width*(.22+.78*Math.sin(row*1.6+t*.8)**2)*(1-.63*f);
    g.lineWidth=1+(1-f)*3;g.strokeStyle='rgba(255,203,123,'+((1-f)*(.23+.42*Math.sin(phase*.55)**2))+')';
    g.beginPath();g.moveTo(cx-len+drift,y);g.quadraticCurveTo(cx+drift,y-2,cx+len+drift,y+1);g.stroke();
   }
  }
  // Flecks of the paper moon break around the blade and the skiff.
  const moonlight=smooth((t%showPeriod-11.7)/1.12)*smooth((17.6-t%showPeriod)/2.2);
  g.save();g.globalAlpha=.48*(1-moonlight)*smooth((progress-.69)/.28);
  for(let j=0;j<39;j++){
   const y=707+j*4,x=813+9*Math.sin(t*.64+j*.31)+Math.cos(j*6.8+t)*7;
   const width=(9+16*Math.sin(j*2.41+t)**2)*(1-j/54);
   g.strokeStyle=j%3?'#ffe9b875':'#c0dbe69a';g.lineWidth=1.2+1.3*Math.sin(j+t)**2;
   g.beginPath();g.moveTo(x-width,y);g.quadraticCurveTo(x,y+1.8,x+width,y-.8);g.stroke();
  }
  g.restore();
  if(progress>.8)for(let i=0;i<3;i++){
   const age=(t*.54+i/3)%1,then=t-age/.54;
   const at=course(then,rise),{x,y}=toWater(at.x,at.z);
   g.beginPath();g.ellipse(x,y,66+age*42,14+age*23,.38-.11*Math.sin(then*.58),.13,3.02);
   g.strokeStyle='rgba(217,232,225,'+(.46*(1-age)*smooth((progress-.8)/.2))+')';g.lineWidth=1.7;g.stroke();
  }
  for(let j=0;j<2;j++){
   const progress=(t*1.7/tau+j/2+.28)%1,u=t-progress*tau/1.7;
   const at=course(u,rise),{x,y}=toWater(at.x,at.z);
   g.beginPath();g.ellipse(x+16,y+33,4+progress*64,2+progress*39,-.1,.15,6.05);
   g.strokeStyle='rgba(203,239,223,'+(.55*(1-progress)**2)+')';g.lineWidth=1.8;g.stroke()
  }
  // Live skiff bow-lantern reflection on the water: splits into two shimmering
  // crescents whenever a swimming carp glides across the circular glow.
  g.save();g.translate(bx,by);
  g.globalAlpha=smooth((rise-.22)/.36);
  const poolR=34+4*Math.sin(t*1.9);
  const bowGlow=g.createRadialGradient(0,0,2,0,0,poolR*1.45);
  bowGlow.addColorStop(0,'rgba(255,214,126,'+(.68*(1-.45*split))+')');
  bowGlow.addColorStop(.52,'rgba(244,162,74,'+(.30*(1-.3*split))+')');
  bowGlow.addColorStop(1,'rgba(220,120,56,0)');
  g.fillStyle=bowGlow;g.beginPath();g.ellipse(0,0,poolR*1.45,poolR*.82,0,0,tau);g.fill();
  for(let j=0;j<15;j++){
   const tail=j/15,py=7+j*3.31,wave=j*.93+t*2.16;
   const dx=(3+tail*5)*Math.sin(wave)+split*8*Math.sin(j);
   const len=(1-tail)*(11+9*Math.sin(wave*2)**2);
   g.strokeStyle='rgba(255,210,112,'+((1-tail)*(.54-.21*split))+')';
   g.lineWidth=1.6+1.2*(1-tail);
   g.beginPath();g.moveTo(dx-len,py);g.quadraticCurveTo(dx,py+1.9,dx+len,py-.66);g.stroke();
  }
  g.rotate(carpAngle);
  if(split>.04){
   // Fracture the golden circle into two offset crescent halves around the carp path
   const gap=6+split*18;
   for(const half of [-1,1]){
    g.save();g.translate(0,half*gap*.55);
    g.fillStyle='rgba(255,220,138,'+(.52+.18*Math.sin(t*3.2+half))+')';
    g.beginPath();
    g.ellipse(0,0,poolR*.74,poolR*.28,0,half>0?.12:Math.PI+.12,half>0?Math.PI-.12:tau-.12);
    g.fill();g.restore();
   }
  }else{
   g.fillStyle='rgba(255,224,148,.62)';
   g.beginPath();g.ellipse(0,0,poolR*.56,poolR*.32,0,0,tau);g.fill();
  }
  g.restore();
  for(const {x,y,rx,ry,s,p,a,fx,fy,alarm} of fish){
   koi(g,fx,fy,Math.atan2(ry*Math.cos(a),-rx*Math.sin(a)),t*4+p+alarm,p);
   const life=(t+p)%4/4,old=a-life*4*s;
   g.beginPath();g.ellipse(x+rx*Math.cos(old),y+ry*Math.sin(old),4+life*37,2+life*13,0,.35,5.9);
   g.strokeStyle='rgba(160,209,204,'+(.42*(1-life))+')';g.lineWidth=1.6;g.stroke();
  }
  for(let i=0;i<112;i++){const y=430+(i*73%486),base=[600,805,1035,1220][i%4];
   const x=base+(i*67%127)-63+Math.sin(y*.043+t*1.1)*9+Math.sin(t*.7+i)*4;
   const pulse=.5+.5*Math.sin(i*7+t*1.72),warm=i%4!==1;
   g.strokeStyle=warm?'rgba(255,183,100,'+(.08+.49*pulse)+')':'rgba(183,228,232,'+(.1+.34*pulse)+')';
   g.lineWidth=1.2+pulse*2.4;g.beginPath();g.moveTo(x,y);g.quadraticCurveTo(x+8,y-2,x+7+(i%23)*pulse,y-.4);g.stroke();
  }
  paintWaves(g,t);g.restore();map.needsUpdate=true;
 }
}
// Raycast each folded page independently, then recover continuous print UVs.
const touchWaves=[],pondRay=new T.Raycaster();
const clumpCount=180,shedPosition=new Float32Array(clumpCount*3),shedSize=new Float32Array(clumpCount),shedState=[];
const shedGeo=new T.BufferGeometry();shedGeo.setAttribute('position',new T.BufferAttribute(shedPosition,3));shedGeo.setAttribute('dustSize',new T.BufferAttribute(shedSize,1));
const shedMaterial=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{pixels:{value:1}},vertexShader:`
attribute float dustSize;uniform float pixels;void main(){vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;gl_PointSize=max(0.,dustSize)*pixels/max(1.,-mv.z);}`,
fragmentShader:`void main(){float r=length(gl_PointCoord-.5);if(r>.49)discard;gl_FragColor=vec4(.9,.94,.97,1.-smoothstep(.23,.5,r));}`});
const shedCloud=new T.Points(shedGeo,shedMaterial);shedCloud.frustumCulled=false;book.add(shedCloud);let shedCursor=0;
let lastTap=null,nearest;
function pick(e){
 if(e===lastTap)return nearest;
 lastTap=e;
 const rect=canvas.getBoundingClientRect();pondRay.setFromCamera(new T.Vector2((e.clientX-rect.left)/rect.width*2-1,1-2*(e.clientY-rect.top)/rect.height),cam);
 const visible=[];book.traverseVisible(o=>{if(o.isMesh&&!o.material.transparent)visible.push(o)});
 nearest=pondRay.intersectObjects(visible,false)[0];return nearest
}
function shakePine(e){
 if(progress<.94||reduced)return false;
 const first=pick(e),tree=first?.object.userData.pine;
 // Give the spaces between cut petals the same hit area as their branch.
 const bloom=first?.object.userData.bloom || blossoms.find(b=>{
  for(const [x,y,z,r] of [[-1.39,2.31,.1,.77],[-.76,2.95,.02,.72],[.1,3.15,0,.81],[1.08,2.84,.12,.71],[1.24,2.04,.39,.67],[0,2.38,.28,.68]]){
   const center=new T.Vector3(x,y,z).applyMatrix4(b.node.matrixWorld);
   const radius=r*b.k;
   if(pondRay.ray.distanceToPoint(center)<radius&&(!first||first.distance>pondRay.ray.origin.distanceTo(center)-radius-.35))return true;
  }
  return false;
 });
 if(bloom&&(!inspection.enabled||first?.object.userData.bloom)){bloom.start=elapsed;smallSound("leaves",bloom.x/8);return true}
 if(!tree)return false;
 tree.kick=elapsed;smallSound("leaves",tree.base.position.x/8);
 for(let n=0;n<(reduced?14:55);n++){
  const tier=Math.floor(rand()*5),height=(.24+tier*.137)*tree.h;
  const a=rand()*tau,r=tree.w*(1-tier*.16)*(.36+.6*rand());
  shedState[shedCursor]={start:elapsed+rand()*.26,x:tree.base.position.x+Math.cos(a)*r,y:height+.05,z:tree.base.position.z+Math.sin(a)*r,dx:(rand()-.5)*.85,dz:(rand()-.42)*.49,size:1.2+rand()*3.8,phase:rand()*tau};
  shedCursor=(shedCursor+1)%clumpCount;
 }return true;
}
function animatePines(t,open){
 for(const tree of grove){const a=t-tree.kick;
 tree.hinge.rotation.z=open*(a>=0&&a<1.7?Math.sin(a*16)*Math.exp(-a*3.2)*(reduced?.025:.13):0)}
 let active=false;
 for(let i=0;i<clumpCount;i++){const flake=shedState[i],a=flake?t-flake.start:-1;
 if(a<0||!flake||a>2.4){shedPosition[i*3+1]=-100;continue}
 const height=flake.y-.3*a-1.3*a*a;if(height<.04){shedPosition[i*3+1]=-100;continue}
 active=true;shedPosition.set([flake.x+flake.dx*a+.075*Math.sin(a*5+flake.phase)*a,height,flake.z+flake.dz*a],i*3);shedSize[i]=flake.size;
 }
 shedCloud.visible=active&&open>.98;if(active){shedMaterial.uniforms.pixels.value=innerHeight*renderer.getPixelRatio()*.033;shedGeo.attributes.position.needsUpdate=true;shedGeo.attributes.dustSize.needsUpdate=true}
}
function touchPond(e){
 if(progress<.95||reduced)return;
 const occluder=pick(e);
 for(const {layer,g,left,top} of inkLayers){
 const hit=pondRay.intersectObject(layer,false)[0];if(!hit||occluder&&occluder.distance<hit.distance-.026)continue;
 const x=left+hit.uv.x*g.canvas.width,y=top+(1-hit.uv.y)*g.canvas.height;
 if(g.isPointInPath(waterOutline,x,y)){smallSound("water",(x-840)/900);touchWaves.push({x,y,start:elapsed});if(touchWaves.length>6)touchWaves.shift();return true;}
 }
}
function paintWaves(g,t){
 for(const wave of touchWaves){const age=t-wave.start;if(age<0||age>2.6)continue;
 for(let n=0;n<3;n++){let rad=age*54-n*10;if(rad<=0)continue;
 g.beginPath();g.ellipse(wave.x,wave.y,rad,rad*.77,.09,.1,6.28);
 g.strokeStyle='rgba(211,231,214,'+(.68*(1-age/2.6)*(1-n*.23))+')';g.lineWidth=2.5-n*.4;g.stroke()}}
}
// Tissue is darkest at its crown. The flame lights the lower belly through the
// fibres; seam lines, a folded rim and the crossed wick cradle stay in silhouette.
function wishLamp(i){
 const g=canvas2(256,192),wash=g.createLinearGradient(0,0,0,192);
 for(const [t,c] of [[0,'#af261b'],[.17,'#e9581c'],[.45,'#ffaf51'],[.78,'#ffe991'],[1,'#d4491c']])wash.addColorStop(t,c);
 g.fillStyle=wash;g.fillRect(0,0,256,192);
 for(let j=0;j<8;j++){let x=j*32;g.fillStyle=j%2?'#75412c17':'#ffe2ab16';g.fillRect(x,0,32,192);poly(g,[[x,0],[x+2,78],[x-1,191]],null,'#9d633f99');}
 stock(g,2200);grain(g,1900);textAt(g,['福','安','春'][i%3],84,108,45,'#9c4a3688');
 const o=group(book),r=[.164,.23,.319,.212,.119,.168][i];
 const aura=new T.Sprite(lanternHalo.clone());aura.scale.setScalar(r*5.96);
 aura.position.set(0,-r*.49,.01);aura.material.opacity=.44;o.add(aura);
 const geo=new T.LatheGeometry([[.49,-1.15],[.65,-.95],[.97,-.30],[1,.61],[.88,1.07],[.7,1.2],[.01,1.24]].map(([x,y])=>new T.Vector2(x*r,y*r)),16);
 const skin=mesh(o,geo,material('white',tex(g),true));skin.castShadow=false;
 const ring=mesh(o,new T.TorusGeometry(.5*r,.043*r,4,16),paper('#915c45'),0,-1.13*r,0);ring.rotation.x=HALF;
 for(const a of [0,HALF])rod(o,[-.48*r*Math.cos(a),-1.12*r,-.48*r*Math.sin(a)],[.48*r*Math.cos(a),-1.12*r,.48*r*Math.sin(a)],.034*r,'#76503c');
 const wick=mesh(o,new T.SphereGeometry(.17*r,8,5),material('#fff4b4',null,true),0,-1.04*r,0);
 return {o,skin,wick,r};
}
const floating=Array.from({length:6},(_,i)=>wishLamp(i));
function liftLanterns(t,reveal){
 floating.forEach(({o,skin,wick},i)=>{let f=(t*(.049+.002*i)+i*.163+.08)%1,a=t*.67+i*2.7;
  o.visible=reveal>.003;if(!o.visible)return;
  const height=4.41+.645*Math.max(0,14.03*innerHeight/innerWidth-10.58);
  o.position.set([-4.94,3.61,-4.17,4.92,-1.54,1.63][i]+.54*Math.sin(i+f*4.8)+.09*Math.sin(a),1.18+f*height+.06*Math.sin(a*.81),-2.5+.42*Math.cos(f*5+i));
  o.rotation.set(.082*Math.sin(a*.63),i+.38*Math.sin(a*.32),.14*Math.cos(a)+.055*Math.sin(a*1.8));
  const nearBurst=smooth((t%showPeriod-11.8)/1.2)*smooth((17.4-t%showPeriod)/2);
  const size=(.07+.93*smooth((Math.abs(o.position.x-.12)-.79)/.72))*reveal*smooth(f/.11)*smooth((1-f)/.13)*(1-.68*nearBurst*smooth((2.6-Math.abs(o.position.x))/.95));o.scale.setScalar(size);
  skin.scale.set(1+.027*Math.sin(a),1-.018*Math.sin(a),1+.021*Math.cos(a));
  const heat=.95+.04*Math.sin(t*6+i)+.018*Math.sin(t*10+i);skin.material.color.setRGB(heat,heat*.97,heat*.91);wick.scale.y=1.6+.4*Math.sin(t*7+i);
 });
}
const chimneySmoke=[];
const smokeMap=(()=>{const g=canvas2(96,96);for(let j=0;j<14;j++){let x=43+13*Math.sin(j*2.4),y=46+13*Math.cos(j*1.7),s=17+j%8;
 const grad=g.createRadialGradient(x,y,0,x,y,s);grad.addColorStop(0,'#d5d2c233');grad.addColorStop(1,'#afbed000');g.fillStyle=grad;g.fillRect(0,0,96,96)}return tex(g)})();
for(const anchor of flues){
 for(let j=0;j<6;j++){const sprite=new T.Sprite(new T.SpriteMaterial({map:smokeMap,transparent:true,depthWrite:false}));book.add(sprite);chimneySmoke.push({sprite,anchor,j})}
}
function villageLife(t,reveal,open){
 liftLanterns(t,reveal);
 for(const {sprite,anchor,j} of chimneySmoke){
  const f=(t*.205+j/6)%1,{x,y,z}=sprite.position.setFromMatrixPosition(anchor.matrixWorld);
  sprite.visible=reveal>.01;sprite.position.set(x+.52*f*f+.07*Math.sin(t*1.3+f*6)*f,y+.85*f,z+.12*f);
  sprite.scale.setScalar(.118+.47*f);sprite.material.rotation=f*1.3;sprite.material.opacity=reveal*.345*Math.sin(Math.PI*f);
 }
 afloat(t,open);
 if(lionLanternRig.sway){
  lionLanternRig.sway.rotation.z=reveal*(.072*Math.sin(t*1.62+.8)+.021*Math.sin(t*2.4));
  lionLanternRig.sway.rotation.x=reveal*.038*Math.cos(t*1.38+.18);
 }
}

const flakes=new Float32Array(250*3),seeds=Array.from({length:250},()=>[rand()*14-7,rand()*8,rand()*8-4,rand()]);let flakeGeo=new T.BufferGeometry();flakeGeo.setAttribute('position',new T.BufferAttribute(flakes,3));let dot=canvas2(32,32);{const halo=dot.createRadialGradient(16,16,0,16,16,14);halo.addColorStop(0,'#ffffff');halo.addColorStop(.42,'#f3f1e6ce');halo.addColorStop(1,'#e6efff00');dot.fillStyle=halo;dot.fillRect(0,0,32,32)};let snowMat=new T.PointsMaterial({alphaTest:.035,sizeAttenuation:false,size:2,color:0xfff5df,map:tex(dot),transparent:true,depthWrite:false});let falling=new T.Points(flakeGeo,snowMat);falling.frustumCulled=false;scene.add(falling);
// Each star is a ballistic trajectory with air drag. Samples behind its head
// form a cooling trail. A whole shell (including its ascending comet) is one draw.
// Burst times in seconds from the start of the score, including a quiet tail.
// A paper moon and wisps of ink echo the lantern printed on the cover.
const moonArt=canvas2(512,512);
{
 const g=moonArt,halo=g.createRadialGradient(256,256,94,256,256,255);
 halo.addColorStop(0,'#ffd29188');halo.addColorStop(.21,'#ffad583d');halo.addColorStop(.57,'#ffcd8014');halo.addColorStop(1,'#ffca7500');
 g.fillStyle=halo;g.fillRect(0,0,512,512);
 const goldWash=g.createLinearGradient(200,160,303,355);
 goldWash.addColorStop(0,'#fffae0');goldWash.addColorStop(1,'#ffc580');
 circ(g,256,256,95,goldWash);g.save();g.clip();
 for(let i=0;i<5400;i++) {g.fillStyle=i%2?'#ac6a3721':'#fff8da52';g.fillRect(160+(i*71.13)%193,160+(i*17.79+i*i*.035)%193,1+i%4,1)}
 g.restore();
 g.lineWidth=1.4;circ(g,256,256,101,null,'#ffdf95b0');
 for(const [x,y,w] of [[69,296,144],[111,302,131],[300,215,136],[336,222,83]]){
  g.fillStyle='#ffe7b4c4';g.beginPath();g.roundRect(x,y,w,1.8,1);g.fill();
 }
}
const moon=new T.Sprite(new T.SpriteMaterial({map:tex(moonArt),transparent:true,depthWrite:false}));
book.add(moon);
const showPeriod=18.8;
const shellTypes=[
 {beat:1.70,x:-4.05,y:3.48,z:-4.72,speed:1.16,drag:1.42,gravity:.34,count:68,kind:2},
 {beat:4.32,x:3.86,y:3.87,z:-3.80,speed:1.68,drag:1.25,gravity:.34,count:91,kind:1},
 {beat:5.00,x:2.77,y:4.29,z:-3.98,speed:1.08,drag:1.15,gravity:.24,count:54,kind:2,ring:true},
 {beat:8.12,x:-3.20,y:3.83,z:-2.91,speed:2.06,drag:1.18,gravity:.48,count:128,kind:0},
 {beat:11.51,x:-3.79,y:3.38,z:-3.39,speed:1.45,drag:1.10,gravity:.36,count:83,kind:1},
 {beat:11.86,x:3.67,y:3.68,z:-3.36,speed:1.58,drag:1.10,gravity:.36,count:88,kind:1},
 {beat:12.81,x:-.95,y:4.00,z:-1.61,speed:3.18,drag:1.15,gravity:.86,count:206,kind:0,finale:true},
 {beat:13.26,x:-.99,y:4.08,z:-1.64,speed:1.59,drag:1.08,gravity:.41,count:76,kind:1,ring:true}
];
function makeShell(spec){
 const vel=[],stars=[],params=[],coords=[],steps=spec.petal?21:29;
 for(let i=-1;i<spec.count;i++){
  const y=1-2*(i+.5)/spec.count,rad=Math.sqrt(Math.max(0,1-y*y)),angle=i*2.399963+rand()*.18,inner=i%5===0;
  const speed=spec.speed*(inner?.53:1)*(.83+.26*rand()),life=(spec.finale?3.56:spec.kind===0?2.43:1.77)*(.78+.34*rand());
  const rgb=new T.Color(i===-1?'#ffd298':inner?['#f79d80','#ffaf69','#ffcb95'][spec.kind]:['#ffcf85','#ff988b','#9fddd2'][spec.kind]);
  const count=i<0?112:steps;
  // A flower of light drawn by the reader. Two staggered layers leave
  // distinct gaps between the five outer petals, with golden stamens.
  let blossom;
  if(spec.petal&&i>=0){
   const outer=i<100;
   const a=outer?tau*i/100:tau*(i-100)/32+.18;
   const tip=.5+.5*Math.cos(a*5);
   const length=spec.speed*(outer?.49+.51*Math.sqrt(tip):.27+.074*Math.cos(a*8))*(.969+.06*rand());
   const spin=a+Math.PI*.5;
   blossom=[Math.cos(spin)*length,Math.sin(spin)*length,(rand()-.5)*length*.33];
   rgb.set(outer?tip>.78?'#ffe5af':spec.petal:'#ffb549');
  }
  let seed=rand();for(let j=0;j<count;j++){
   if(blossom)vel.push(...blossom);
   else if(spec.ring){
    const a=tau*i/spec.count;vel.push(Math.cos(a)*speed,Math.sin(a)*speed*.85,Math.sin(a)*speed*.49);
   }else vel.push(rad*Math.cos(angle)*speed,y*speed,rad*Math.sin(angle)*speed);
   stars.push(rgb.r,rgb.g,rgb.b);params.push(j/(count-1),life,seed,i<0?1:0);coords.push(0,0,0);
  }
 }
 const geometry=new T.BufferGeometry();for(const [n,a,d] of [['position',coords,3],['velocity',vel,3],['starColor',stars,3],['trail',params,4]])geometry.setAttribute(n,new T.Float32BufferAttribute(a,d));
 const uniforms={age:{value:0},dragRate:{value:spec.drag},gravity:{value:spec.gravity},
   down:{value:new T.Vector3(0,-1,0)},scalePx:{value:1},visibility:{value:0},spread:{value:1}};
 const mat=new T.ShaderMaterial({uniforms,transparent:true,blending:T.AdditiveBlending,depthWrite:false,
 vertexShader:`
 attribute vec3 velocity,starColor;attribute vec4 trail;uniform float age,dragRate,gravity,scalePx,visibility,spread;uniform vec3 down;
 varying vec3 tint;varying float alpha;
 void main(){
 float u=trail.x,seed=trail.z,rocket=trail.w;
 float sampleAge=age-u*mix(mix(.48,.86,seed),.285,rocket);vec3 p;float fade;
 if(rocket>.5){float k=clamp((sampleAge+1.0),0.,1.);p=vec3(-.23*(1.-k),-2.4*(1.-k)*(1.-.42*k),.04*sin(k*5.));
 fade=step(-1.,sampleAge)*(1.-step(0.,sampleAge))*smoothstep(-1.,-.79,sampleAge);}
 else{float t=max(0.,sampleAge);p=velocity*(1.-exp(-dragRate*t))/dragRate;
 p+=down*(gravity*t*t*.5);p.x+=.046*t*t;fade=step(0.,sampleAge)*(1.-smoothstep(trail.y*.48,trail.y,t));
 fade*=mix(1.,.60+.40*sin(t*18.+seed*52.),smoothstep(.65,1.5,t));}
 alpha=visibility*fade*pow(1.-u,1.55)*mix(.97,.30,rocket);tint=mix(starColor,vec3(1.,.94,.74),.58*(1.-u)*exp(-max(age,0.)*2.));
 vec4 mv=modelViewMatrix*vec4(p*spread,1.);gl_Position=projectionMatrix*mv;
 gl_PointSize=clamp(scalePx/(-mv.z)*mix(5.1,1.55,u),1.25,14.);
 }`,
 fragmentShader:`varying vec3 tint;varying float alpha;void main(){float d=length(gl_PointCoord-.5)*2.;if(d>1.)discard;float glow=exp(-4.8*d*d);gl_FragColor=vec4(tint*2.33,alpha*glow);}`});
 const o=new T.Points(geometry,mat);o.position.set(spec.x,spec.y,spec.z);o.frustumCulled=false;book.add(o);return {o,spec,uniforms};
}
const shells=[];
for(const spec of shellTypes){shells.push(makeShell(spec));await breathe()}
// Two independent clocks share a single piece of geometry. Tapping near
// the end of the looping show must not restart the reader's own flower.
const wish=makeShell({x:0,y:0,z:0,kind:1,count:132,gravity:.23,speed:1.68,drag:1.39,
 petal:{A:'#ff817f',B:'#ff6536',C:'#76f7df'}[folio.id]});
const echo=new T.Points(wish.o.geometry,wish.o.material.clone());
echo.frustumCulled=false;book.add(echo);
const wishes=[wish,{o:echo,spec:wish.spec,uniforms:echo.material.uniforms}];
for(const piece of wishes){piece.born=-Infinity;piece.o.visible=false;shells.push(piece)}
function flowerAt(x,y){
 if(reduced||!target||inspection.enabled||inspection.amount>.02)return;
 const older=wishes[0].born<=wishes[1].born?0:1;
 if(elapsed-wishes[1-older].born<.42||elapsed-wishes[older].born<1.68)return;
 const shell=wishes[older];
 const depth=cam.position.distanceTo(focus)+2.25;
 const h=2*depth*Math.tan(cam.fov*Math.PI/360);
 shell.o.position.set((x-.5)*h*cam.aspect,(.5-y)*h,-depth).applyMatrix4(cam.matrixWorld);
 shell.o.quaternion.copy(cam.quaternion);
 shell.uniforms.down.value.set(0,-1,0).applyQuaternion(cam.quaternion.clone().invert());
 shell.uniforms.spread.value=Math.min(1,cam.aspect)*h*.147;
 shell.born=elapsed-.024;
 wake();
}
// Mirror the same moving stars about the surface. Rendering this subset in a
// separate target lets the paper pond refract their image without duplicating
// the entire town or tinting the bank, bridge deck and boat.
const mirrorScene=new T.Scene(),underWater=new T.Group();mirrorScene.add(underWater);
underWater.scale.y=-1;underWater.position.y=.08;
for(const shell of shells){
 const reflection=new T.Points(shell.o.geometry,shell.o.material);
 reflection.frustumCulled=false;reflection.position.copy(shell.o.position);
 underWater.add(reflection);shell.reflection=reflection;
}
const reflectedSky=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false});
const shoreline=canvas2(840,525);shoreline.scale(.5,.5);shoreline.fillStyle='white';shoreline.fill(waterOutline);
const sparkWater=new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,
 uniforms:{sky:{value:reflectedSky.texture},mask:{value:tex(shoreline)},clock:{value:0}},
 vertexShader:`varying vec4 clip;varying vec3 water;
 void main(){vec4 w=modelMatrix*vec4(position,1.);water=w.xyz;clip=projectionMatrix*viewMatrix*w;gl_Position=clip;}`,
 fragmentShader:`uniform sampler2D sky,mask;uniform float clock;varying vec4 clip;varying vec3 water;
 void main(){
 vec2 uv=clip.xy/clip.w*.5+.5;vec2 p=water.xz;
 float bank=texture2D(mask,vec2(.5+p.x/12.,.5-p.y/7.46)).a;if(bank<.01)discard;
 float f=sin(p.y*35.+p.x*3.+clock*2.5)+.45*sin(p.y*72.-p.x*5.-clock*3.);
 float swell=sin(p.y*11.+clock*1.8+p.x*.81);
 uv.x+=.009*f+.004*swell;uv.y+=.008*sin(p.y*27.+clock*2.+p.x*.65);
 vec3 c=texture2D(sky,uv).rgb*.46;
 c+=texture2D(sky,uv+vec2(.0045*f,.0075)).rgb*.23;
 c+=texture2D(sky,uv-vec2(.005*f,.009)).rgb*.24;
 float band=.41+.59*smoothstep(-.65,.75,swell+.41*f);
 gl_FragColor=vec4(min(c,vec3(3.))*band,.74*bank);}`});
const waterMirror=mesh(book,new T.PlaneGeometry(12,7.46),sparkWater,0,.039,0);waterMirror.rotation.x=-HALF;
waterMirror.castShadow=waterMirror.receiveShadow=false;waterMirror.renderOrder=2;
const burstLight=new T.PointLight(0xffcc89,0,19,2);book.add(burstLight);
let mirrorActive=false;
function playFireworks(t,reveal){
 const cue=t%showPeriod;mirrorActive=false;
 const narrow=smooth((1.1-innerWidth/innerHeight)/.6);
 const extra=Math.max(0,14.03*innerHeight/innerWidth-10.58);
 moon.visible=reveal>0;moon.position.set(-.19+narrow*2.28,3.36+extra*.343-1.04*(1-reveal),-4.12);
 moon.scale.setScalar(3.26+narrow*3.23);
 // The moon sits on a more distant plane than the town. Preserve that
 // depth in the two vertical views that have sky above their rooflines.
 const bridge=inspection.site==='拱桥';
 if(bridge||inspection.site==='月塔'){
  const u=narrow*smooth(inspection.amount)*smooth((progress-.48)/.52);
  moon.position.x+=((bridge?.22:-1.02)-moon.position.x)*u;
  moon.position.y+=((bridge?2.46:5.1)-moon.position.y)*u;
  moon.scale.setScalar(moon.scale.x+((bridge?2.49:2.77)-moon.scale.x)*u);
 }
 moon.material.opacity=reveal*(.989-(.84-.78*narrow)*smooth((cue-11.7)/1.12)*smooth((17.6-cue)/2.2));
 let sum=0,weightedX=0,weightedY=0,weightedZ=0;
 for(const piece of shells){
  const {o,spec,uniforms,reflection}=piece;
  if(spec.petal){
   if(!target||reduced||t<piece.born)piece.born=-Infinity;
   reflection.quaternion.copy(o.quaternion);
  }else{
   const central=spec.beat>12;
   const tier=central?.323:spec.x>0?.153:.30;
   o.position.set(spec.x*(1-.16*narrow)+(central?.89:0),spec.y-.43+(central?.29:0)+extra*tier,spec.z);
   uniforms.spread.value=1+narrow*(spec.finale?.48:.64);
  }
  const age=spec.petal?t-piece.born:cue-spec.beat;
  reflection.position.copy(o.position);
  o.visible=reveal>.01&&age>=(spec.petal?0:-1)&&age<(spec.finale?4.6:3.1);
  reflection.visible=o.visible;if(!o.visible)continue;
  mirrorActive=true;uniforms.age.value=age;uniforms.visibility.value=reveal;
  uniforms.scalePx.value=Math.min(innerHeight,innerWidth*1.58)*renderer.getPixelRatio()*.034*(1+narrow*.68)*(spec.finale?1.08:spec.z<-4?.88:.91);
  if(age<0)continue;
  const strength=(spec.finale?88:spec.ring?5:10)*reveal;
  const pulse=strength*(1-Math.exp(-age*18))*(.69*Math.exp(-age*2.25)+.31*Math.exp(-age*.94));
  sum+=pulse;weightedX+=o.position.x*pulse;weightedY+=o.position.y*pulse;weightedZ+=o.position.z*pulse;
 }
 burstLight.intensity=sum;
 if(sum>.001)burstLight.position.set(weightedX/sum,weightedY/sum,weightedZ/sum);
}
const oldClear=new T.Color();
function renderSparkWater(t,reveal){
 waterMirror.visible=mirrorActive&&reveal>.90;
 if(!waterMirror.visible)return;
 const resolution=Math.min(.7,1280/innerWidth,880/innerHeight);
 const w=Math.max(1,Math.round(innerWidth*resolution)),h=Math.max(1,Math.round(innerHeight*resolution));
 if(reflectedSky.width!==w||reflectedSky.height!==h)reflectedSky.setSize(w,h);
 const oldAlpha=renderer.getClearAlpha();renderer.getClearColor(oldClear);
 renderer.setClearColor(0x000000,0);renderer.setRenderTarget(reflectedSky);
 // Scale the reflected stars to this render target, independently of the
 // display density. Their apparent size should not grow on a Retina panel.
 const ratio=resolution/(.7*renderer.getPixelRatio());
 for(const shell of shells)if(shell.o.visible)shell.uniforms.scalePx.value*=ratio;
 renderer.render(mirrorScene,cam);renderer.setRenderTarget(null);
 for(const shell of shells)if(shell.o.visible)shell.uniforms.scalePx.value/=ratio;
 renderer.setClearColor(oldClear,oldAlpha);
 sparkWater.uniforms.clock.value=t;
}
// Render the village from below its reflecting plane. The water itself is
// the oblique near plane, cutting the printed stock out of this pass.
const mirrorCam=new T.PerspectiveCamera(),riverImage=new T.WebGLRenderTarget(2,2);
// Below the bridge the reflection is smaller than a quarter of the
// display. Omit individual splinters and translucent overlays there.
const reflectionLayer=3;
mirrorCam.layers.set(reflectionLayer);
scene.traverse(obj=>{
 if(obj.isLight){obj.layers.enable(reflectionLayer);return}
 if(!obj.isMesh||obj.material?.transparent)return;
 const g=obj.geometry;
 if(!g.boundingSphere)g.computeBoundingSphere();
 const r=g.boundingSphere.radius;
 if(r>.28||obj.isInstancedMesh)obj.layers.enable(reflectionLayer);
 if((!obj.isInstancedMesh&&r<.176)||obj.material===foil)obj.castShadow=false;
});
const riverMat=new T.ShaderMaterial({
 transparent:true,depthWrite:false,
 uniforms:{sceneMap:{value:riverImage.texture},bank:{value:sparkWater.uniforms.mask.value},time:{value:0},strength:{value:0},taps:{value:Array.from({length:6},()=>new T.Vector3(0,0,-1))}},
 vertexShader:sparkWater.vertexShader,
 fragmentShader:`uniform sampler2D sceneMap,bank;
 uniform float time,strength;uniform vec3 taps[6];varying vec4 clip;varying vec3 water;
 void main(){
 vec2 p=water.xz;
 float mask=texture2D(bank,vec2(.5+p.x/12.,.5-p.y/7.46)).a;
 if(mask<.01)discard;
 vec2 uv=clip.xy/clip.w*.5+.5;uv.x=1.-uv.x;
 float a=p.y*61.+time*2.5+1.8*sin(p.x*4.+time*.7);
 float b=p.y*143.-time*3.1+p.x*4.;
 float r=sin(a)+sin(b)*.4;
 vec2 bend=vec2(r*.0038,.003*sin(a*.56+p.x)+.0017*cos(b));
 for(int i=0;i<6;i++){
  float age=taps[i].z;if(age<0.||age>2.6)continue;
  vec2 d=p-taps[i].xy;float l=length(d),q=l-age*.386;
  bend+=normalize(d+.00001)*sin(q*59.)*exp(-q*q*31.)*(2.6-age)*.004;
 }
 vec3 image=texture2D(sceneMap,uv+bend).rgb;
 image=mix(image,texture2D(sceneMap,uv+bend*1.55+vec2(.002,0.)).rgb,.29);
 float edge=.41+.13*cos(a+.8*sin(b))+.045*sin(b);
 gl_FragColor=vec4(image*vec3(.83,.92,1.)+vec3(.004,.016,.023),mask*edge*strength);
 }`
});
const reflectionSheet=mesh(book,new T.PlaneGeometry(12,7.46),riverMat,0,.038,0);
reflectionSheet.rotation.x=-HALF;reflectionSheet.castShadow=reflectionSheet.receiveShadow=false;
reflectionSheet.renderOrder=1;
let previousEye=new T.Vector3(),mirrorTime=-100;
const mira=new T.Vector3(),planeClip=new T.Plane(),cp=new T.Vector4(),corner=new T.Vector4();
function riverLight(t,f){
 reflectionSheet.visible=false;
 if(f<.985){mirrorTime=-100;return}
 riverMat.uniforms.strength.value=smooth((f-.985)/.015)*.88;
 riverMat.uniforms.time.value=t;
 riverMat.uniforms.taps.value.forEach((p,i)=>{const wave=touchWaves[i];if(wave)p.set((wave.x-840)/140,(wave.y-525)*7.46/1050,t-wave.start);else p.z=-1});
 const w=Math.min(819,Math.round(innerWidth*.56)),h=Math.min(809,Math.round(innerHeight*.56));
 if(w!==riverImage.width||h!==riverImage.height){riverImage.setSize(w,h);mirrorTime=-100}
 if(t>=mirrorTime&&t-mirrorTime<.106&&
    (previousEye.distanceToSquared(cam.position)<.000025||t-mirrorTime<.053)){
  reflectionSheet.visible=true;return
 }
 mirrorTime=t;previousEye.copy(cam.position);
 mirrorCam.position.copy(cam.position);mirrorCam.position.y=.076-cam.position.y;
 cam.getWorldDirection(mira);mira.y*=-1;
 mirrorCam.lookAt(mira.add(mirrorCam.position));mirrorCam.updateMatrixWorld();
 mirrorCam.projectionMatrix.copy(cam.projectionMatrix);
 planeClip.set(new T.Vector3(0,1,0),-.047).applyMatrix4(mirrorCam.matrixWorldInverse);
 cp.set(planeClip.normal.x,planeClip.normal.y,planeClip.normal.z,planeClip.constant);
 const e=mirrorCam.projectionMatrix.elements;
 corner.set((Math.sign(cp.x)+e[8])/e[0],(Math.sign(cp.y)+e[9])/e[5],-1,(1+e[10])/e[14]);
 cp.multiplyScalar(2/cp.dot(corner));e[2]=cp.x;e[6]=cp.y;e[10]=cp.z+1;e[14]=cp.w;
 mirrorCam.projectionMatrixInverse.copy(mirrorCam.projectionMatrix).invert();
 const save=renderer.shadowMap.autoUpdate;renderer.shadowMap.autoUpdate=false;
 const skip=[waterMirror,falling,shedCloud,shadow,waterGarden.stage,...shells.map(s=>s.o),...inkLayers.map(i=>i.layer)];
 const state=skip.map(o=>o.visible);skip.forEach(o=>o.visible=false);
 renderer.setRenderTarget(riverImage);renderer.render(scene,mirrorCam);renderer.setRenderTarget(null);
 skip.forEach((o,i)=>o.visible=state[i]);renderer.shadowMap.autoUpdate=save;
 reflectionSheet.visible=true;
}

// Layered mineral pigments on the table. A glancing light at the far
// horizon and soft pools of lantern light fade into the dark cloth.
await breathe('river shaders');
const tableOpen={value:0},mistSize={value:new T.Vector2()},silkTime={value:0};
const atmosphere={value:null},viewShift={value:new T.Vector2()};
let upright;
function fitLandscape(){
 renderer.getDrawingBufferSize(mistSize.value);
 const aspect=innerWidth/innerHeight;
 if(upright===(aspect<.86))return;
 upright=aspect<.86;
 const ink=new T.CanvasTexture(window.XinsuiDusk.landscape(aspect));
 ink.minFilter=T.LinearFilter;
 ink.generateMipmaps=false;
 atmosphere.value?.dispose();
 atmosphere.value=ink;
}
fitLandscape();
const waterGarden=window.XinsuiDusk.waterLights(T,scene,folio,K,lanternHalo);
await breathe('dusk');
const lapis=new T.MeshLambertMaterial({color:0xffffff,map:fiber});
lapis.onBeforeCompile=program=>{
 program.uniforms.uOpen=tableOpen;
 Object.assign(program.uniforms,{uMistSize:mistSize,uLandscape:atmosphere,uWind:silkTime,uShift:viewShift});
 program.vertexShader='varying vec3 clothAt;\n'+program.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n clothAt=(modelMatrix*vec4(position,1.)).xyz;');
 program.fragmentShader='uniform float uOpen,uWind;uniform vec2 uMistSize,uShift;uniform sampler2D uLandscape;\nvarying vec3 clothAt;\n'+program.fragmentShader.replace('#include <color_fragment>',`
 #include <color_fragment>
 vec3 warmPaper=vec3(0.955,0.925,0.875);
 vec3 nightCloth=vec3(0.082,0.212,0.278);
 diffuseColor.rgb*=mix(warmPaper,nightCloth,uOpen);
 `).replace('#include <opaque_fragment>',`
 vec2 st=clothAt.xz;
 vec2 moonDist=(st-vec2(0.,-7.4))*vec2(.148,.178);
 float moonglow=exp(-dot(moonDist,moonDist));
 vec2 lower=(st-vec2(-1.,.32))*vec2(.156,.212);
 float underglow=exp(-dot(lower,lower));
 float waterfold=sin(st.x*1.17+st.y*.78)+sin(st.y*1.64-st.x*.58)*.63;
 vec2 uvNight=(gl_FragCoord.xy/uMistSize-.5)*.958+.5+uShift;
 float stream=smoothstep(.005,.13,.53-uvNight.y);
 float ripple=sin(uvNight.y*370.+uWind*.97+sin(uvNight.x*24.-uWind*.25))+.4*sin(uvNight.y*846.+uWind*1.5);
 uvNight.x+=.007*ripple*stream;
 uvNight.y+=.001*stream*cos(uvNight.x*7.+uWind+uvNight.y*123.);
 vec3 wash=texture2D(uLandscape,uvNight).rgb;
 vec3 pigment=pow(wash,vec3(1.97))*vec3(.80,.79,.79);
 float incidence=clamp(dot(outgoingLight,vec3(1.45,2.0,.95)),.18,1.);
 pigment*=.57+.43*incidence;
 pigment+=underglow*vec3(.024,.012,.006);
 pigment+=vec3(.001,.007,.011)*stream*(1.+.34*ripple);
 // Catch the last amber light before the folds reach their stops.
 float amber=4.*uOpen*(1.-uOpen);
 outgoingLight=mix(vec3(.84,.61,.385),pigment,smoothstep(0.,.94,uOpen));
 outgoingLight+=vec3(.17,.047,.006)*amber*(1.-abs(uvNight.y-.51));
 #include <opaque_fragment>`);
};

let shadow=mesh(scene,new T.PlaneGeometry(640,640),lapis,0,-.221,0);shadow.rotation.x=-Math.PI/2;shadow.castShadow=false;
let progress=0,target=0,elapsed=0,yaw=0,pitch=0,drag=null,zoom=1;
const motion=matchMedia('(prefers-reduced-motion: reduce)');
let reduced=motion.matches;
const updateMotion=()=>{
 reduced=motion.matches;wake();
 hint.textContent=reduced?'点楼近看':'点楼近看 · 点梅落花';
 if(reduced){hushFire();shedState.length=0;touchWaves.length=0;for(const tree of blossoms)tree.node.rotation.z=0}
};
motion.addEventListener?.('change',updateMotion);
const soundButton=document.querySelector('#sound'),foley=new PaperFoley({volume:.78,spacing:.58,spacingJitter:.035});
// One distance and stereo bearing per shell; ascent, report and cinders
// share that propagation delay. The existing flap retains its own paper bus.
const shellCues=shellTypes.flatMap((s,id)=>{
 const range=Math.hypot(s.x*.6,s.z+1.2),distance=clamp(range/4.5);
 const delay=.085+.43*distance;
 return ['rise','report','embers'].map((part,j)=>({s,id,part,distance,time:s.beat+delay+[-.98,0,.27][j]}));
});
const fireBuffers=new Map(),fireVoices=new Set();let lastEar=0;
function fireSample(ctx,c){
 const key=c.id+c.part;if(fireBuffers.has(key))return fireBuffers.get(key);
 const {s,part,distance}=c,large=!!s.finale,sr=24000;
 const duration=part==='rise'?.92:part==='report'?(large?2.45:1.5):(large?3.1:1.45);
 const buf=ctx.createBuffer(1,Math.ceil(duration*sr),sr),data=buf.getChannelData(0);
 let seed=7127+c.id*431+c.part.length*381,r=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
 let lp=0,grit=0,phase=0;
 if(part==='embers'){
  const count=large?85:18+c.id*2;
  for(let k=0;k<count;k++){
   const pos=Math.floor(r()**.87*(duration-.10)*sr),level=(.016+.12*r()**2)*(1-.65*pos/data.length);
   const decay=.0025+.011*r();let smoothNoise=0;
   for(let j=0;j<decay*sr*5;j++){smoothNoise+=(r()*2-1-smoothNoise)*(.88-distance*.48);data[pos+j]+=level*smoothNoise*Math.exp(-j/(sr*decay))*Math.min(1,j/4)}
  }
 }else for(let i=0;i<data.length;i++){
  const t=i/sr,n=r()*2-1;lp+=(n-lp)*(.17-distance*.083);grit+=(n-grit)*.019;
  if(part==='rise'){
   const u=t/duration;phase+=tau*(430+360*u+185*Math.sin(Math.PI*u)+55*Math.sin(u*9+c.id))/sr;
   data[i]=Math.sin(Math.PI*u)**1.35*(.036*Math.sin(phase)+.013*Math.sin(phase*2.01)+.14*lp)*(.65+.35*u);
  }else{
   const rumble=(large?51:78)+74*Math.exp(-t/.075);phase+=tau*rumble/sr;
   const onset=Math.min(1,t/.004),bass=large?.45:.24;
   data[i]=onset*(bass*Math.sin(phase)*Math.exp(-t/(large?.33:.20))+
    (.34+.26*(1-distance))*lp*Math.exp(-t/.095)+grit*(large?1.5:1)*Math.exp(-t/(large?.58:.34)));
  }
 }
 if(part==='report'){const gap=Math.floor((.138+.09*distance)*sr);for(let i=data.length-1;i>=gap;i--)data[i]+=.22*data[i-gap]}
 fireBuffers.set(key,buf);return buf;
}
function hushFire(immediate=false){
 if(!foley.ctx)return;const now=foley.ctx.currentTime;
 for(const v of fireVoices){v.vol.gain.cancelScheduledValues(now);v.vol.gain.setTargetAtTime(.00001,now,.016);v.src.stop(immediate?now:now+.09)}
 fireVoices.clear();
}
function hearFire(t,enabled){
 const prev=lastEar;lastEar=t;
 const ctx=foley.ctx;if(!enabled||!ctx||ctx.state!=='running'||foley.muted||document.hidden||t<=prev)return;
 for(const c of shellCues){const when=Math.floor((t-c.time)/showPeriod)*showPeriod+c.time;
  if(when<=prev||when>t||t-when>.24)continue;
  const src=ctx.createBufferSource(),pan=ctx.createStereoPanner(),vol=ctx.createGain();
  src.buffer=fireSample(ctx,c);pan.pan.value=clamp(c.s.x/6,-.78,.78);
  vol.gain.value=(c.s.finale?.93:c.s.ring?.42:.65)*(1-.38*c.distance);
  src.connect(vol);vol.connect(pan);pan.connect(foley.chain.master);
  const voice={src,vol};fireVoices.add(voice);src.onended=()=>{fireVoices.delete(voice);src.disconnect();vol.disconnect();pan.disconnect()};
  src.start(ctx.currentTime+.004,Math.max(0,t-when));
 }
}
// Short, spatially placed responses use the same master mute as the card.
const sounds=new Map();
function smallSound(kind,pan,when){
 const ctx=foley.ctx;
 if(!ctx||foley.muted||when==null&&(suspended()||ctx.state!=='running'))return;
 const at=when??ctx.currentTime+.004;
 if((sounds.get(kind)??-1)+.19>at)return;
 sounds.set(kind,at);
 function ping(hz,hzEnd,decay,level,delay){
  const src=ctx.createOscillator(),vol=ctx.createGain(),lr=ctx.createStereoPanner(),t=at+delay;
  src.frequency.setValueAtTime(hz,t);
  if(hzEnd!==hz)src.frequency.exponentialRampToValueAtTime(hzEnd,t+decay*.37);
  vol.gain.setValueAtTime(.00001,t);vol.gain.exponentialRampToValueAtTime(level,t+.004);
  vol.gain.exponentialRampToValueAtTime(.00001,t+decay);
  lr.pan.value=clamp(pan,-.69,.69);src.connect(vol);vol.connect(lr);lr.connect(foley.chain.master);
  const voice={src,vol};fireVoices.add(voice);
  src.onended=()=>{fireVoices.delete(voice);src.disconnect();vol.disconnect();lr.disconnect()};
  src.start(t);src.stop(t+decay+.012)
 }
 if(kind==='water'){
  ping(410,905,.208,.033,0);ping(590,1260,.17,.017,.087);ping(178,132,.19,.023,.006)
 }else if(kind==='bell'){
  for(const [f,d,v] of [[1046,2.29,.032],[1051,1.24,.018],[1945,.98,.013],[2738,.49,.008],[3822,.31,.004]])ping(f,f,d,v,0);
  ping(1569,1569,1.08,.009,.179);
 }else if(kind==='tea'){
  ping(1408,1408,.38,.015,0);ping(2325,2325,.26,.008,0);ping(1408,1408,.23,.005,.096);
 }else{
  let seed=1319;const rate=24000,buf=ctx.createBuffer(1,rate*.79,rate),a=buf.getChannelData(0);
  let low=0,mid=0;
  for(let j=0;j<a.length;j++){
   const u=j/a.length;
   const n=(seed=(Math.imul(1664525,seed)+1013904223)>>>0)/2147483648-1;
   low+=.14*(n-low);mid+=.46*(n-mid);
   a[j]=(mid-low)*Math.pow(Math.sin(u*Math.PI),1.4)*(.56+.19*Math.sin(u*20)+.19*Math.cos(u*39));
  }
  const src=ctx.createBufferSource(),lr=ctx.createStereoPanner(),vol=ctx.createGain();src.buffer=buf;
  lr.pan.value=pan;vol.gain.value=.085;src.connect(vol);vol.connect(lr);lr.connect(foley.chain.master);
  const voice={src,vol};fireVoices.add(voice);
  src.onended=()=>{fireVoices.delete(voice);src.disconnect();vol.disconnect();lr.disconnect()};src.start(at)
 }
}

// Prefer the user's sound setting. Pause all sources behind the still preview
// and while the page is hidden. A resumed card keeps the previous visual cue.
let gesture=0,contextLost=false;
const suspended=()=>contextLost||document.hidden;
const soundAvailable=false;foley.setMuted(true);
if(!soundAvailable)soundButton.hidden=true;
function applyMute(muted){
 foley.setMuted(muted);if(muted){++gesture;hushFire()}
 soundButton.textContent=muted?'声音 · 关':'声音 · 开';
 soundButton.setAttribute('aria-pressed',String(!muted))
}
function wakeAudio(){
 if(!soundAvailable||foley.muted||suspended())return Promise.resolve(false);
 try{
  const ctx=foley.unlock();
  return (ctx.state==='running'?Promise.resolve():ctx.resume()).then(()=>!suspended()&&!foley.muted&&ctx.state==='running').catch(()=>false)
 }catch{return Promise.resolve(false)}
}
soundButton.onclick=()=>{
 applyMute(!foley.muted);
 if(!foley.muted)wakeAudio().then(on=>{if(!on&&!suspended()&&!foley.muted)applyMute(true)})
};
function voiceGesture(open){
 const serial=++gesture;
 wakeAudio().then(ok=>{
  if(ok&&serial===gesture&&!suspended()&&!foley.muted)foley.flap({up:!!open,size:open?.78:.95,pan:open?-.23:.12})
 }).catch(()=>{})
}
function synchronizePage(){
 wake();
 if(suspended()){
  ++gesture;drag=null;touches.clear();pinch=null;lastTap=null;nearest=null;
  hushFire(true);
  for(const voice of foley.voices)try{voice.source?.stop()}catch{}
  foley.voices.length=0;
  if(foley.ctx?.state==='running')foley.ctx.suspend().catch(()=>{});
  return
 }
 if(foley.ctx&&!foley.muted)wakeAudio()
}

button.onclick=()=>{if(live())input.close()};
// Explore one building while keeping its local orbit pivot fixed.
const home=document.querySelector('#home'),hint=document.querySelector('#hint');
const viewpoints={
 '春茶':[4.02,.96,1.39,2.834,-.07,-.061], '花灯':[-3.11,1.04,1.66,3.33],
 '年糕':[-4.48,1.41,-.71,4.02,.224,.124], '月塔':[-2.42,2.2,-1.75,5.99],
 '灯市':[3.73,2.22,-1.21,4.92], '云锦':[1.73,1.42,-1.15,4.08],
 '书舍':[-.49,.689,-1.48,2.30,.165,-.068], '拱桥':[.06,.63,1.49,4.73]
};
function focusSite(name){
 const view=viewpoints[name];
 if(view&&inspection.amount<=.02){
  inspection.site=name;
  visit(...view);
 }
}
const inspection={point:new T.Vector3(),amount:0,enabled:false,width:0,yaw:0,pitch:0,zoom:1};
function returnHome(){
 wake();inspection.enabled=false;home.hidden=true;hint.hidden=!target;
}
function visit(x,y,z,span,turn=0,tilt=0){
 if(progress<.99||!target||inspection.amount>.02)return;
 if(x===-2.42)smallSound('bell',-.26);
 if(x===4.02)smallSound('tea',.43);
 wake();inspection.point.set(x,y,z);inspection.enabled=true;inspection.width=span;
 home.hidden=false;hint.hidden=true;inspection.zoom=1;inspection.yaw=turn;inspection.pitch=tilt;
}
home.onclick=returnHome;
window.addEventListener('keydown',e=>{
 if(live()&&e.key==='Escape'&&!e.repeat&&inspection.enabled)returnHome();
});
function lookCloser(e){
 if(progress<.99||!target)return;
 if(inspection.enabled){returnHome();return}
 const selected=pick(e)?.object;
 if(!selected&&e.clientY<innerHeight*.433){
  flowerAt(e.clientX/innerWidth,e.clientY/innerHeight);return
 }
 // A tap on the exposed table below the foot of the book closes it.
 // Printed water, the shops and the inspection gesture retain priority.
 if(!selected&&e.clientY>innerHeight*.68){input.close();return}
 for(let item=selected;item;item=item.parent){
  if(!item.userData.site)continue;
  focusSite(item.userData.site);return
 }
}

const wideView={get yaw(){return yaw},set yaw(v){yaw=v},get pitch(){return pitch},set pitch(v){pitch=v},get zoom(){return zoom},set zoom(v){zoom=v}};
function controls(){return inspection.enabled?inspection:wideView}
document.addEventListener('visibilitychange',synchronizePage);
window.addEventListener('pagehide',()=>{if(!document.hidden){++gesture;hushFire(true)}});
window.addEventListener('pageshow',synchronizePage);
canvas.addEventListener('webglcontextlost',()=>{contextLost=true;synchronizePage()});
canvas.addEventListener('webglcontextrestored',()=>{
 contextLost=false;shadowStamp=-1;mirrorTime=-100;lastInk=-1;
 invalidate();synchronizePage()
});
window.addEventListener('keydown',e=>{
 if(suspended()||e.ctrlKey||e.metaKey||e.altKey)return;
 if(!live()||canvas.inert)return;
 if(!target)return;
 if(!inspection.enabled&&/^Digit[1-7]$/.test(e.code)){
  focusSite(['月塔','年糕','花灯','拱桥','春茶','云锦','书舍'][Number(e.code.slice(-1))-1]);return
 }
 const v=controls();
 switch(e.key){
  case 'f':case 'F':if(!e.repeat)flowerAt(.33,.177);break;
  case 'ArrowLeft':v.yaw=Math.max(-.65,v.yaw-.064);break;
  case 'ArrowRight':v.yaw=Math.min(.65,v.yaw+.064);break;
  case 'ArrowUp':v.pitch=Math.min(.32,v.pitch+.047);break;
  case 'ArrowDown':v.pitch=Math.max(-.24,v.pitch-.047);break;
  case '+':case '=':v.zoom=Math.min(1.65,v.zoom*1.075);break;
  case '-':v.zoom=Math.max(innerWidth/innerHeight<.9?.61:.9,v.zoom/1.075);break;
  case '0':v.zoom=1;v.yaw=v.pitch=0;break;
  default:return;
 }
 wake();e.preventDefault()
});
const touches=new Map();let pinch=null;
function distance(){let [a,b]=touches.values();return Math.hypot(a.x-b.x,a.y-b.y)}
canvas.onpointerdown=e=>{
 // Do NOT block pointerdown inside the right return edge: normal taps must still exit close-up or pick right-side sites!
 if(!live()||suspended()||e.button!==0)return;
 if(foley.ctx&&foley.ctx.state!=='running'&&!foley.muted)wakeAudio();
 if(touches.size>=2){drag=null;return}
 touches.set(e.pointerId,{x:e.clientX,y:e.clientY});canvas.setPointerCapture(e.pointerId);
 if(touches.size===2){pinch={distance:Math.max(1,distance()),zoom:controls().zoom};drag=null;return}
 drag={x:e.clientX,y:e.clientY,yaw:controls().yaw,pitch:controls().pitch,moved:false,fromReturnEdge:isReturnEdge(e.clientX),swipingReturn:false}};
canvas.onpointermove=e=>{if(target&&touches.has(e.pointerId))wake();if(!touches.has(e.pointerId))return;touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
 if(pinch&&touches.size===2&&target){controls().zoom=clamp(pinch.zoom*distance()/pinch.distance,innerWidth/innerHeight<.9?.61:.9,1.65);return}
 if(!drag)return;let dx=e.clientX-drag.x,dy=e.clientY-drag.y;
 if(Math.hypot(dx,dy)>6)drag.moved=true;
 // If a horizontal left swipe begins inside the return zone, yield to the letter-return gesture instead of rotating camera.
 if(drag.fromReturnEdge&&dx<-20&&Math.abs(dx)>Math.abs(dy)*1.3){drag.swipingReturn=true;return}
 if(drag.swipingReturn)return;
 if(drag.moved&&target){controls().yaw=clamp(drag.yaw-dx/innerWidth*2,-.65,.65);controls().pitch=clamp(drag.pitch+dy/innerHeight,-.24,.32)}};
canvas.onpointerup=e=>{
 if(!touches.delete(e.pointerId))return;
 if(live()&&!suspended()&&drag&&!drag.moved&&target){
   if(inspection.enabled)returnHome();
   else if(!shakePine(e)&&!touchPond(e))lookCloser(e);
   wake();
 }
 drag=null;pinch=null
};
canvas.onpointercancel=canvas.onlostpointercapture=e=>{if(touches.delete(e.pointerId)){drag=null;pinch=null}};
canvas.onwheel=e=>{if(live()&&target){wake();e.preventDefault();controls().zoom=clamp(controls().zoom*Math.exp(-e.deltaY*.00072),innerWidth/innerHeight<.9?.61:.9,1.65)}};
// The bridge and front shop windows are in the sharp band. Haze accumulates
// beyond that band toward the rear paper mountains, in the moonlight colour.
const lens=new PaperPost(renderer,scene,cam,{taps:17,maxBlur:15,depthWeight:.58,ramp:.28,focusBand:.21,nearGain:.96,farGain:1.17,
 exposure:.91,contrast:1.04,saturation:.94,tint:[.99,.99,1.025],shadowTint:'#344270',shadowLift:.042,
 falloff:.11,falloffTint:.025,edgeLine:.22,edgeLinePx:.95,edgeLineColor:'#837680',ao:.95,aoRadius:.34,aoBias:.018,aoTint:'#525a83',
 haze:'#67758b',hazeStart:2.1,hazeEnd:7,hazeAmount:.17,vignette:.24,vignetteColor:'#111a32',chroma:.12,grain:.008,sharpen:.15});


const cHemiDay=new T.Color(0xfff9f0),cHemiNight=new T.Color(0x91a8ed);
const cGroundDay=new T.Color(0xf0e1ce),cGroundNight=new T.Color(0x917b99);
const cSunDay=new T.Color(0xfffaf2),cSunNight=new T.Color(0xc8d9ff);
const cRevDay=new T.Color(0xffeede),cRevNight=new T.Color(0x90d6ed);
const cVigDay=new T.Color('#d8c7b0'),cVigNight=new T.Color('#111a32');
const cHazeDay=new T.Color('#efe4d4'),cHazeNight=new T.Color('#67758b');
const cShadDay=new T.Color('#b89f86'),cShadNight=new T.Color('#344270');
const cMix=new T.Color();
let lastMood=-1;
function syncAtmosphere(t){
 const m=clamp(t);
 if(Math.abs(m-lastMood)<.001)return;
 lastMood=m;
 tableOpen.value=m;
 hemiLight.color.lerpColors(cHemiDay,cHemiNight,m);
 hemiLight.groundColor.lerpColors(cGroundDay,cGroundNight,m);
 hemiLight.intensity=1.08+(.78-1.08)*m;
 sun.color.lerpColors(cSunDay,cSunNight,m);
 sun.intensity=1.08+(1.22-1.08)*m;
 reverseKey.color.lerpColors(cRevDay,cRevNight,m);
 reverseKey.intensity=.42+(.57-.42)*m;
 lens.o.exposure=.982+(.973-.982)*m;
 lens.o.contrast=1.01+(1.04-1.01)*m;
 lens.o.saturation=.98+(1.01-.98)*m;
 lens.o.tint=[1.01+(.99-1.01)*m,1.0+(.99-1.0)*m,.985+(1.025-.985)*m];
 lens.o.shadowLift=.018+(.042-.018)*m;
 lens.o.vignette=.046+(.205-.046)*m;
 lens.o.hazeAmount=.045+(.075-.045)*m;
 lens.o.vignetteColor='#'+cMix.lerpColors(cVigDay,cVigNight,m).getHexString();
 lens.o.haze='#'+cMix.lerpColors(cHazeDay,cHazeNight,m).getHexString();
 lens.o.shadowTint='#'+cMix.lerpColors(cShadDay,cShadNight,m).getHexString();
 lens.apply();
 document.body.classList.toggle('is-open',t>.35);
}
syncAtmosphere(0);

let shadowStamp=-1,lastRise=-1,lastPoseRise=0,warmed=false;
const focus=new T.Vector3(),stockFocus=new T.Vector3();
const {band,mix}=K;
const fold=(t,delay)=>clamp((t-delay)/(1-delay));

function invalidate(){
 fitLandscape();
 waterGarden.fit();
 shadowStamp=lastRise=lastInk=lastMood=-1;
 mirrorTime=-100;
 warmed=false;
 lens.setSize(innerWidth,innerHeight);
 renderer.shadowMap.enabled=true;
 renderer.shadowMap.needsUpdate=true;
 wake();
}

function orbit(pose,dt){
 // Even when the viewer leaves a close-up, the exit stays on its current
 // axis until the moving fold has brought it back to the printed centre.
 const q=pose.q,r=inspection,view=band(q,.48,1);
 const destination=r.enabled?1:0;
 r.amount=reduced?destination:r.amount+clamp(destination-r.amount,-dt/.74,dt/.94);
 const near=smooth(r.amount)*view,aspect=innerWidth/innerHeight;
 const reach=Math.max(r.width,r.width*.91/aspect)/r.zoom;
 const span=mix(pose.span/mix(1,zoom,view),reach,near);
 stockFocus.set(...pose.pivot);
 focus.copy(stockFocus).lerp(r.point,near);
 if(r.site==='拱桥')focus.y+=.49*near*pose.narrow;
 // Clear the foreground bridge rail when looking through the moon gate.
 const overRail=r.site==='书舍'?.16*(1-pose.narrow):0;
 const elevation=Math.max(.31,pose.pitch+pitch*view+near*(r.pitch-pitch+overRail+(r.point.x< -4?.072:-.196)));
 const az=pose.yaw+yaw*view+near*(r.yaw-yaw+(r.point.x>2?-.384:r.point.x< -4?-.17:r.point.x< -3?.13:-.065));
 const cameraPose={...pose,distance:mix(pose.distance,span/(2*Math.tan(13*Math.PI/180)),view)};
 folio.aim(cam,cameraPose,focus,span,elevation,az);
 lens.focus.copy(stockFocus);
 lens.focus.y=.035+1.03*pose.rise;
 lens.focus.z+=.51*pose.rise;
 lens.focus.lerp(r.point,near);
 lens.o.maxBlur=.65+(4.25-near*1.56)*band(q,.52,1);
 lens.o.focusBand=.30+.14*near;
 lens.bandScale=Math.min(1,aspect/1.08+.18);
 viewShift.value.set(.03*yaw*view,.028*pitch*view);
 if(q<=.48){r.enabled=false;r.amount=0;yaw=pitch=0;zoom=1}
}

const footA=new T.Vector3(),footB=new T.Vector3();
function render(pose,dt,reducedMotion,goal,output=null){
 if(suspended()||!innerWidth||!innerHeight)return;
 reduced=reducedMotion;
 progress=pose.q;
 target=goal===1?1:0;
 button.setAttribute('aria-expanded',String(!!target));
 const t=pose.rise;
 syncAtmosphere(pose.day);
 lens.grade.uniforms.uCloth.value=band(progress,.185,.507);
 if(!target){drag=pinch=null;touches.clear()}
 if(progress<.36)elapsed=0;
 else if(!reduced)elapsed+=dt*band(progress,.54,.89);
 const life=reduced?0:elapsed;
 silkTime.value=life;
 if(Math.abs(t-lastRise)>1e-6){
  lastPoseRise=t;
  joints.footError=0;
  for(const {delay,apply} of rigs)apply(fold(t,delay));
  for(const {pivot,delay} of pops){
   const dir=pivot.position.z>1?-1:1;
   const lift=smooth(fold(t,delay));
   pivot.rotation.x=dir*(1-lift)*HALF;
   pivot.userData.relief.scale.z=.031+.969*smooth(lift);
  }
  poseBinding(t);
  poseBridge(t);
  lastRise=t;
 }
 orbit(pose,dt);
 footA.set(-6,-.21,3.75).project(cam);
 footB.set(6,-.21,3.75).project(cam);
 lens.grade.uniforms.uForeEdge.value.set(footA.x,footA.y,footB.x,footB.y).multiplyScalar(.5).addScalar(.5);
 const glints=inspection.site==='拱桥'?.62:0;
 lens.grade.uniforms.uStream.value.set(life,band(progress,.64,.99)*(1-(1-glints)*smooth(inspection.amount)));
 const reveal=band(progress,.602,.954);
 waterGarden.draw(life,reveal,inspection.amount);
 chimes(life,t);
 livingWindows(life,reveal);
 wind(life,reveal);
 bookshopCat(life);
 dance(life,t);
 villageLife(life,reveal,t);
 animatePond(life,t);
 falling.visible=!reduced&&reveal>.01;
 if(falling.visible){
  snowMat.size=clamp(innerWidth/480,1.3,2.9);
  snowMat.opacity=.48*reveal;
  seeds.forEach(([x,y,z,k],i)=>{
   flakes[i*3]=x+.17*Math.sin(y+life*.6);
   flakes[i*3+1]=((y-life*(.28+k*.4))%8+8)%8;
   flakes[i*3+2]=z;
  });
  flakeGeo.attributes.position.needsUpdate=true;
 }
 driftLotus(life,t);
 swayCarp(dt,0);
 animatePines(life,t);
 hearFire(elapsed,target&&!reduced);
 playFireworks(life,reveal);
 riverLight(life,t);
 renderSparkWater(life,reveal);
 const changes=t<1||shadowStamp<0||elapsed-shadowStamp>.129||elapsed<shadowStamp;
 renderer.shadowMap.autoUpdate=changes;
 if(changes)shadowStamp=t===1?elapsed:-1;
 lens.render(0,output);
}

// The first draw allocates a large number of vertex buffers. Submit the
// real objects in small groups to the existing scene target, leaving the
// default framebuffer and the letter's camera alone between submissions.
async function primeStock(){
 const parts=[],camera=cam.clone(),gpu=renderer.getContext();
 const next=async()=>{
  if(contextLost)throw Error('context lost');
  await new Promise(resolve=>requestAnimationFrame(resolve));
  if(input.scrolling?.())await yieldToReader();
  slice=performance.now();
 };
 const saved=renderer.shadowMap.autoUpdate;
 // The attachment format must match the scene. A tiny scratch target
 // avoids resolving an entire multisampled screen on every partial batch.
 const rt=new T.WebGLRenderTarget(8,8,{type:T.HalfFloatType,samples:lens.rtScene.samples});
 const reset=()=>{renderer.setRenderTarget(null);renderer.shadowMap.autoUpdate=saved};
 scene.traverse(o=>{
  if(!o.geometry&&!o.isSprite)return;
  parts.push([o,o.layers.mask,o.frustumCulled]);
  o.layers.mask=0;
 });
 const restore=([obj,mask,cull])=>{obj.layers.mask=mask;obj.frustumCulled=cull};
 try{
  renderer.initTexture(atmosphere.value);
  await next();
  for(const target of [lens.rtScene,lens.rtDof,rt]){
   renderer.initRenderTarget(target);
   await next();
  }
  camera.position.set(0,12,19);camera.lookAt(0,0,0);camera.updateMatrixWorld();
  const start=performance.now();
  let lo=0;
  while(lo<parts.length){
   let hi=lo,budget=0;
   do{
    const [item,mask]=parts[hi++];
    item.layers.mask=mask;
    item.frustumCulled=false;
    budget+=1+(item.geometry?.attributes?.position?.count||0)/1150;
   }while(hi<parts.length&&budget<(lo===0?7:102));
   renderer.shadowMap.autoUpdate=false;
   renderer.setRenderTarget(rt);
   renderer.render(scene,camera);
   reset();
   for(let i=lo;i<hi;i++)parts[i][0].layers.mask=0;
   lo=hi;
   gpu.flush();
   await next();
  }
  timings.upload=Math.round(performance.now()-start);
 }finally{
  reset();rt.dispose();
  parts.forEach(restore);
 }
}

// Warm through the actual reflection, paper shadows and post-processing
// without showing the town in front of the letter.
async function warm(){
 if(warmed||suspended())return;
 const textures=new Set();
 scene.traverse(obj=>{
  const mats=Array.isArray(obj.material)?obj.material:[obj.material];
  for(const m of mats)if(m?.map?.image&&!m.map.isRenderTargetTexture)textures.add(m.map);
 });
 await breathe('stock ready');
 if(renderer.compileAsync&&renderer.extensions.has('KHR_parallel_shader_compile')){
  // Shader jobs can run on the GPU while the reader remains in the document.
  const at=performance.now();
  const shaders=renderer.compileAsync(scene,cam);
  await breathe('compiler submitted');
  for(const texture of textures){renderer.initTexture(texture);await breathe()}
  await shaders;
  timings.compile=Math.round(performance.now()-at);
  slice=performance.now();
 }
 await primeStock();
 await breathe('warm-up');
 const buffer=new T.WebGLRenderTarget(2,2);
 try{
  elapsed=1.85;
  const pose=K.frame(innerWidth,innerHeight,1,folio.id);
  orbit(pose,0);
  riverLight(elapsed,1);
  await new Promise(requestAnimationFrame);
  if(input.scrolling?.())await yieldToReader();
  render(pose,0,false,1,buffer);
  // The offscreen plate and the display use different output colour spaces.
  // Compile the display variant too, without drawing over the letter. A
  // new program on the first visible frame can interrupt the paper roll.
  renderer.setRenderTarget(null);
  await new Promise(requestAnimationFrame);
  if(contextLost)throw Error('context lost');
  const screenStart=performance.now();
  await renderer.compileAsync(lens.quad,lens.quadCam);
  timings.screen=Math.round(performance.now()-screenStart);
  timings.cost.push(['ready',Math.round(performance.now()-timings.started)]);
  warmed=true;
 }finally{
  renderer.setRenderTarget(null);
  buffer.dispose();
  target=progress=elapsed=0;shadowStamp=lastRise=lastInk=-1;mirrorTime=-100;
  lastEar=0;syncAtmosphere(0);
 }
}
function inspect(){
 return {preparation:timings,inspectionEnabled:inspection.enabled,focus:focus.toArray(),joints:{...joints},
  skiffX:skiff.position.x,skiffZ:skiff.position.z,returnEdgeWidth:Math.max(92,Math.round(innerWidth*.22)),
  flowers:wishes.filter(s=>s.o.visible).length,time:elapsed};
}
return {render,warm,inspect,invalidate,inspecting:()=>inspection.enabled,
 adjusting:()=>live()&&(touches.size>0||inspection.amount!==Number(inspection.enabled))};
};
