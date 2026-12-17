import{r as j,j as T}from"./iframe-DtZpDb82.js";import{c as $}from"./compiler-runtime-Dz_Zktya.js";import{a as mt}from"./motion-C2GgtDZe.js";import{c as bt}from"./createReactComponent-CZSWVu0H.js";import{I as wt}from"./IconChevronRight-BeAypqJ4.js";import{I as yt}from"./IconChevronLeft-C6KG_zFr.js";import{I as Rt}from"./IconCopy-C-kjkKX6.js";import{I as Bt}from"./IconCheck-BicfniYH.js";import"./preload-helper-PPVm8Dsz.js";const Et=[["path",{d:"M6.979 3.074a6 6 0 0 1 4.988 1.425l.037 .033l.034 -.03a6 6 0 0 1 4.733 -1.44l.246 .036a6 6 0 0 1 3.364 10.008l-.18 .185l-.048 .041l-7.45 7.379a1 1 0 0 1 -1.313 .082l-.094 -.082l-7.493 -7.422a6 6 0 0 1 3.176 -10.215z",key:"svg-0"}]],At=bt("filled","heart-filled","HeartFilled",Et),Y=""+new URL("app-icon-BjBVthVc.png",import.meta.url).href,St=""+new URL("pendrake-wordmark-DT08rCWt.png",import.meta.url).href,Ut=`#version 300 es
precision mediump float;

layout(location = 0) in vec4 a_position;

uniform vec2 u_resolution;
uniform float u_pixelRatio;
uniform float u_imageAspectRatio;
uniform float u_originX;
uniform float u_originY;
uniform float u_worldWidth;
uniform float u_worldHeight;
uniform float u_fit;
uniform float u_scale;
uniform float u_rotation;
uniform float u_offsetX;
uniform float u_offsetY;

out vec2 v_objectUV;
out vec2 v_objectBoxSize;
out vec2 v_responsiveUV;
out vec2 v_responsiveBoxGivenSize;
out vec2 v_patternUV;
out vec2 v_patternBoxSize;
out vec2 v_imageUV;

vec3 getBoxSize(float boxRatio, vec2 givenBoxSize) {
  vec2 box = vec2(0.);
  // fit = none
  box.x = boxRatio * min(givenBoxSize.x / boxRatio, givenBoxSize.y);
  float noFitBoxWidth = box.x;
  if (u_fit == 1.) { // fit = contain
    box.x = boxRatio * min(u_resolution.x / boxRatio, u_resolution.y);
  } else if (u_fit == 2.) { // fit = cover
    box.x = boxRatio * max(u_resolution.x / boxRatio, u_resolution.y);
  }
  box.y = box.x / boxRatio;
  return vec3(box, noFitBoxWidth);
}

void main() {
  gl_Position = a_position;

  vec2 uv = gl_Position.xy * .5;
  vec2 boxOrigin = vec2(.5 - u_originX, u_originY - .5);
  vec2 givenBoxSize = vec2(u_worldWidth, u_worldHeight);
  givenBoxSize = max(givenBoxSize, vec2(1.)) * u_pixelRatio;
  float r = u_rotation * 3.14159265358979323846 / 180.;
  mat2 graphicRotation = mat2(cos(r), sin(r), -sin(r), cos(r));
  vec2 graphicOffset = vec2(-u_offsetX, u_offsetY);


  // ===================================================

  float fixedRatio = 1.;
  vec2 fixedRatioBoxGivenSize = vec2(
  (u_worldWidth == 0.) ? u_resolution.x : givenBoxSize.x,
  (u_worldHeight == 0.) ? u_resolution.y : givenBoxSize.y
  );

  v_objectBoxSize = getBoxSize(fixedRatio, fixedRatioBoxGivenSize).xy;
  vec2 objectWorldScale = u_resolution.xy / v_objectBoxSize;

  v_objectUV = uv;
  v_objectUV *= objectWorldScale;
  v_objectUV += boxOrigin * (objectWorldScale - 1.);
  v_objectUV += graphicOffset;
  v_objectUV /= u_scale;
  v_objectUV = graphicRotation * v_objectUV;

  // ===================================================

  v_responsiveBoxGivenSize = vec2(
  (u_worldWidth == 0.) ? u_resolution.x : givenBoxSize.x,
  (u_worldHeight == 0.) ? u_resolution.y : givenBoxSize.y
  );
  float responsiveRatio = v_responsiveBoxGivenSize.x / v_responsiveBoxGivenSize.y;
  vec2 responsiveBoxSize = getBoxSize(responsiveRatio, v_responsiveBoxGivenSize).xy;
  vec2 responsiveBoxScale = u_resolution.xy / responsiveBoxSize;

  #ifdef ADD_HELPERS
  v_responsiveHelperBox = uv;
  v_responsiveHelperBox *= responsiveBoxScale;
  v_responsiveHelperBox += boxOrigin * (responsiveBoxScale - 1.);
  #endif

  v_responsiveUV = uv;
  v_responsiveUV *= responsiveBoxScale;
  v_responsiveUV += boxOrigin * (responsiveBoxScale - 1.);
  v_responsiveUV += graphicOffset;
  v_responsiveUV /= u_scale;
  v_responsiveUV.x *= responsiveRatio;
  v_responsiveUV = graphicRotation * v_responsiveUV;
  v_responsiveUV.x /= responsiveRatio;

  // ===================================================

  float patternBoxRatio = givenBoxSize.x / givenBoxSize.y;
  vec2 patternBoxGivenSize = vec2(
  (u_worldWidth == 0.) ? u_resolution.x : givenBoxSize.x,
  (u_worldHeight == 0.) ? u_resolution.y : givenBoxSize.y
  );
  patternBoxRatio = patternBoxGivenSize.x / patternBoxGivenSize.y;

  vec3 boxSizeData = getBoxSize(patternBoxRatio, patternBoxGivenSize);
  v_patternBoxSize = boxSizeData.xy;
  float patternBoxNoFitBoxWidth = boxSizeData.z;
  vec2 patternBoxScale = u_resolution.xy / v_patternBoxSize;

  v_patternUV = uv;
  v_patternUV += graphicOffset / patternBoxScale;
  v_patternUV += boxOrigin;
  v_patternUV -= boxOrigin / patternBoxScale;
  v_patternUV *= u_resolution.xy;
  v_patternUV /= u_pixelRatio;
  if (u_fit > 0.) {
    v_patternUV *= (patternBoxNoFitBoxWidth / v_patternBoxSize.x);
  }
  v_patternUV /= u_scale;
  v_patternUV = graphicRotation * v_patternUV;
  v_patternUV += boxOrigin / patternBoxScale;
  v_patternUV -= boxOrigin;
  // x100 is a default multiplier between vertex and fragmant shaders
  // we use it to avoid UV presision issues
  v_patternUV *= .01;

  // ===================================================

  vec2 imageBoxSize;
  if (u_fit == 1.) { // contain
    imageBoxSize.x = min(u_resolution.x / u_imageAspectRatio, u_resolution.y) * u_imageAspectRatio;
  } else if (u_fit == 2.) { // cover
    imageBoxSize.x = max(u_resolution.x / u_imageAspectRatio, u_resolution.y) * u_imageAspectRatio;
  } else {
    imageBoxSize.x = min(10.0, 10.0 / u_imageAspectRatio * u_imageAspectRatio);
  }
  imageBoxSize.y = imageBoxSize.x / u_imageAspectRatio;
  vec2 imageBoxScale = u_resolution.xy / imageBoxSize;

  v_imageUV = uv;
  v_imageUV *= imageBoxScale;
  v_imageUV += boxOrigin * (imageBoxScale - 1.);
  v_imageUV += graphicOffset;
  v_imageUV /= u_scale;
  v_imageUV.x *= u_imageAspectRatio;
  v_imageUV = graphicRotation * v_imageUV;
  v_imageUV.x /= u_imageAspectRatio;

  v_imageUV += .5;
  v_imageUV.y = 1. - v_imageUV.y;
}`,rt=1920*1080*4;class Tt{parentElement;canvasElement;gl;program=null;uniformLocations={};fragmentShader;rafId=null;lastRenderTime=0;currentFrame=0;speed=0;currentSpeed=0;providedUniforms;mipmaps=[];hasBeenDisposed=!1;resolutionChanged=!0;textures=new Map;minPixelRatio;maxPixelCount;isSafari=Mt();uniformCache={};textureUnitMap=new Map;ownerDocument;constructor(t,s,o,r,a=0,n=0,e=2,c=rt,u=[]){if(t?.nodeType===1)this.parentElement=t;else throw new Error("Paper Shaders: parent element must be an HTMLElement");if(this.ownerDocument=t.ownerDocument,!this.ownerDocument.querySelector("style[data-paper-shader]")){const p=this.ownerDocument.createElement("style");p.innerHTML=It,p.setAttribute("data-paper-shader",""),this.ownerDocument.head.prepend(p)}const d=this.ownerDocument.createElement("canvas");this.canvasElement=d,this.parentElement.prepend(d),this.fragmentShader=s,this.providedUniforms=o,this.mipmaps=u,this.currentFrame=n,this.minPixelRatio=e,this.maxPixelCount=c;const l=d.getContext("webgl2",{antialias:!1,depth:!1,stencil:!1,...r});if(!l)throw new Error("Paper Shaders: WebGL is not supported in this browser");this.gl=l,this.initProgram(),this.setupPositionAttribute(),this.setupUniforms(),this.setUniformValues(this.providedUniforms),this.setupResizeObserver(),visualViewport?.addEventListener("resize",this.handleVisualViewportChange),this.setupIntersectionObserver(),this.setSpeed(a),this.parentElement.setAttribute("data-paper-shader",""),this.parentElement.paperShaderMount=this,this.ownerDocument.addEventListener("visibilitychange",this.handleDocumentVisibilityChange)}initProgram=()=>{const t=Ct(this.gl,Ut,this.fragmentShader);t&&(this.program=t,this.gl.useProgram(t))};setupPositionAttribute=()=>{const t=this.gl.getAttribLocation(this.program,"a_position"),s=this.gl.createBuffer();this.gl.bindBuffer(this.gl.ARRAY_BUFFER,s);const o=[-1,-1,1,-1,-1,1,-1,1,1,-1,1,1];this.gl.bufferData(this.gl.ARRAY_BUFFER,new Float32Array(o),this.gl.STATIC_DRAW),this.gl.enableVertexAttribArray(t),this.gl.vertexAttribPointer(t,2,this.gl.FLOAT,!1,0,0)};setupUniforms=()=>{const t={u_time:this.gl.getUniformLocation(this.program,"u_time"),u_pixelRatio:this.gl.getUniformLocation(this.program,"u_pixelRatio"),u_resolution:this.gl.getUniformLocation(this.program,"u_resolution")};Object.entries(this.providedUniforms).forEach(([s,o])=>{if(t[s]=this.gl.getUniformLocation(this.program,s),o instanceof HTMLImageElement){const r=`${s}AspectRatio`;t[r]=this.gl.getUniformLocation(this.program,r)}}),this.uniformLocations=t};renderScale=1;parentWidth=0;parentHeight=0;parentDevicePixelWidth=0;parentDevicePixelHeight=0;devicePixelsSupported=!1;intersectionObserver=null;isInViewport=!0;resizeObserver=null;setupResizeObserver=()=>{this.resizeObserver=new ResizeObserver(([t])=>{if(t?.borderBoxSize[0]){const s=t.devicePixelContentBoxSize?.[0];s!==void 0&&(this.devicePixelsSupported=!0,this.parentDevicePixelWidth=s.inlineSize,this.parentDevicePixelHeight=s.blockSize),this.parentWidth=t.borderBoxSize[0].inlineSize,this.parentHeight=t.borderBoxSize[0].blockSize}this.handleResize()}),this.resizeObserver.observe(this.parentElement)};setupIntersectionObserver=()=>{const t=this.ownerDocument.defaultView;t?.IntersectionObserver&&(this.intersectionObserver=new t.IntersectionObserver(([s])=>{this.isInViewport=s?.isIntersecting??!0,this.updateCurrentSpeed()}),this.intersectionObserver.observe(this.parentElement))};handleVisualViewportChange=()=>{this.resizeObserver?.disconnect(),this.setupResizeObserver()};handleResize=()=>{let t=0,s=0;const o=Math.max(1,window.devicePixelRatio),r=visualViewport?.scale??1;if(this.devicePixelsSupported){const d=Math.max(1,this.minPixelRatio/o);t=this.parentDevicePixelWidth*d*r,s=this.parentDevicePixelHeight*d*r}else{let d=Math.max(o,this.minPixelRatio)*r;if(this.isSafari){const l=kt(this.ownerDocument);d*=Math.max(1,l)}t=Math.round(this.parentWidth)*d,s=Math.round(this.parentHeight)*d}const a=Math.sqrt(this.maxPixelCount)/Math.sqrt(t*s),n=Math.min(1,a),e=Math.round(t*n),c=Math.round(s*n),u=e/Math.round(this.parentWidth);(this.canvasElement.width!==e||this.canvasElement.height!==c||this.renderScale!==u)&&(this.renderScale=u,this.canvasElement.width=e,this.canvasElement.height=c,this.resolutionChanged=!0,this.gl.viewport(0,0,this.gl.canvas.width,this.gl.canvas.height),this.render(performance.now()))};render=t=>{if(this.hasBeenDisposed)return;if(this.program===null){console.warn("Tried to render before program or gl was initialized");return}const s=t-this.lastRenderTime;this.lastRenderTime=t,this.currentSpeed!==0&&(this.currentFrame+=s*this.currentSpeed),this.gl.clear(this.gl.COLOR_BUFFER_BIT),this.gl.uniform1f(this.uniformLocations.u_time,this.currentFrame*.001),this.resolutionChanged&&(this.gl.uniform2f(this.uniformLocations.u_resolution,this.gl.canvas.width,this.gl.canvas.height),this.gl.uniform1f(this.uniformLocations.u_pixelRatio,this.renderScale),this.resolutionChanged=!1),this.gl.drawArrays(this.gl.TRIANGLES,0,6),this.currentSpeed!==0?this.requestRender():this.rafId=null};requestRender=()=>{this.rafId!==null&&cancelAnimationFrame(this.rafId),this.rafId=requestAnimationFrame(this.render)};setTextureUniform=(t,s)=>{if(!s.complete||s.naturalWidth===0)throw new Error(`Paper Shaders: image for uniform ${t} must be fully loaded`);const o=this.textures.get(t);o&&this.gl.deleteTexture(o),this.textureUnitMap.has(t)||this.textureUnitMap.set(t,this.textureUnitMap.size);const r=this.textureUnitMap.get(t);this.gl.activeTexture(this.gl.TEXTURE0+r);const a=this.gl.createTexture();this.gl.bindTexture(this.gl.TEXTURE_2D,a),this.gl.texParameteri(this.gl.TEXTURE_2D,this.gl.TEXTURE_WRAP_S,this.gl.CLAMP_TO_EDGE),this.gl.texParameteri(this.gl.TEXTURE_2D,this.gl.TEXTURE_WRAP_T,this.gl.CLAMP_TO_EDGE),this.gl.texParameteri(this.gl.TEXTURE_2D,this.gl.TEXTURE_MIN_FILTER,this.gl.LINEAR),this.gl.texParameteri(this.gl.TEXTURE_2D,this.gl.TEXTURE_MAG_FILTER,this.gl.LINEAR),this.gl.texImage2D(this.gl.TEXTURE_2D,0,this.gl.RGBA,this.gl.RGBA,this.gl.UNSIGNED_BYTE,s),this.mipmaps.includes(t)&&(this.gl.generateMipmap(this.gl.TEXTURE_2D),this.gl.texParameteri(this.gl.TEXTURE_2D,this.gl.TEXTURE_MIN_FILTER,this.gl.LINEAR_MIPMAP_LINEAR));const n=this.gl.getError();if(n!==this.gl.NO_ERROR||a===null){console.error("Paper Shaders: WebGL error when uploading texture:",n);return}this.textures.set(t,a);const e=this.uniformLocations[t];if(e){this.gl.uniform1i(e,r);const c=`${t}AspectRatio`,u=this.uniformLocations[c];if(u){const d=s.naturalWidth/s.naturalHeight;this.gl.uniform1f(u,d)}}};areUniformValuesEqual=(t,s)=>t===s?!0:Array.isArray(t)&&Array.isArray(s)&&t.length===s.length?t.every((o,r)=>this.areUniformValuesEqual(o,s[r])):!1;setUniformValues=t=>{Object.entries(t).forEach(([s,o])=>{let r=o;if(o instanceof HTMLImageElement&&(r=`${o.src.slice(0,200)}|${o.naturalWidth}x${o.naturalHeight}`),this.areUniformValuesEqual(this.uniformCache[s],r))return;this.uniformCache[s]=r;const a=this.uniformLocations[s];if(!a){console.warn(`Uniform location for ${s} not found`);return}if(o instanceof HTMLImageElement)this.setTextureUniform(s,o);else if(Array.isArray(o)){let n=null,e=null;if(o[0]!==void 0&&Array.isArray(o[0])){const c=o[0].length;if(o.every(u=>u.length===c))n=o.flat(),e=c;else{console.warn(`All child arrays must be the same length for ${s}`);return}}else n=o,e=n.length;switch(e){case 2:this.gl.uniform2fv(a,n);break;case 3:this.gl.uniform3fv(a,n);break;case 4:this.gl.uniform4fv(a,n);break;case 9:this.gl.uniformMatrix3fv(a,!1,n);break;case 16:this.gl.uniformMatrix4fv(a,!1,n);break;default:console.warn(`Unsupported uniform array length: ${e}`)}}else typeof o=="number"?this.gl.uniform1f(a,o):typeof o=="boolean"?this.gl.uniform1i(a,o?1:0):console.warn(`Unsupported uniform type for ${s}: ${typeof o}`)})};getCurrentFrame=()=>this.currentFrame;setFrame=t=>{this.currentFrame=t,this.lastRenderTime=performance.now(),this.renderUnlessAnimating()};setSpeed=(t=1)=>{this.speed=t,this.updateCurrentSpeed()};updateCurrentSpeed=()=>{this.setCurrentSpeed(this.ownerDocument.hidden||!this.isInViewport?0:this.speed)};setCurrentSpeed=t=>{this.currentSpeed=t,this.rafId===null&&t!==0&&(this.lastRenderTime=performance.now(),this.rafId=requestAnimationFrame(this.render)),this.rafId!==null&&t===0&&(cancelAnimationFrame(this.rafId),this.rafId=null)};setMaxPixelCount=(t=rt)=>{this.maxPixelCount=t,this.handleResize()};setMinPixelRatio=(t=2)=>{this.minPixelRatio=t,this.handleResize()};setUniforms=t=>{this.setUniformValues(t),this.providedUniforms={...this.providedUniforms,...t},this.renderUnlessAnimating()};renderUnlessAnimating=()=>{this.rafId===null&&this.render(performance.now())};handleDocumentVisibilityChange=()=>{this.updateCurrentSpeed()};dispose=()=>{this.hasBeenDisposed=!0,this.rafId!==null&&(cancelAnimationFrame(this.rafId),this.rafId=null),this.gl&&this.program&&(this.textures.forEach(t=>{this.gl.deleteTexture(t)}),this.textures.clear(),this.gl.deleteProgram(this.program),this.program=null,this.gl.bindBuffer(this.gl.ARRAY_BUFFER,null),this.gl.bindBuffer(this.gl.ELEMENT_ARRAY_BUFFER,null),this.gl.bindRenderbuffer(this.gl.RENDERBUFFER,null),this.gl.bindFramebuffer(this.gl.FRAMEBUFFER,null),this.gl.getError()),this.gl.getExtension("WEBGL_lose_context")?.loseContext(),this.resizeObserver&&(this.resizeObserver.disconnect(),this.resizeObserver=null),this.intersectionObserver&&(this.intersectionObserver.disconnect(),this.intersectionObserver=null),visualViewport?.removeEventListener("resize",this.handleVisualViewportChange),this.ownerDocument.removeEventListener("visibilitychange",this.handleDocumentVisibilityChange),this.uniformLocations={},this.canvasElement.remove(),delete this.parentElement.paperShaderMount}}function st(i,t,s){const o=i.createShader(t);return o?(i.shaderSource(o,s),i.compileShader(o),i.getShaderParameter(o,i.COMPILE_STATUS)?o:(console.error("An error occurred compiling the shaders: "+i.getShaderInfoLog(o)),i.deleteShader(o),null)):null}function Ct(i,t,s){const o=i.getShaderPrecisionFormat(i.FRAGMENT_SHADER,i.MEDIUM_FLOAT),r=o?o.precision:null;r&&r<23&&(t=t.replace(/precision\s+(lowp|mediump)\s+float;/g,"precision highp float;"),s=s.replace(/precision\s+(lowp|mediump)\s+float/g,"precision highp float").replace(/\b(uniform|varying|attribute)\s+(lowp|mediump)\s+(\w+)/g,"$1 highp $3"));const a=st(i,i.VERTEX_SHADER,t),n=st(i,i.FRAGMENT_SHADER,s);if(!a||!n)return null;const e=i.createProgram();return e?(i.attachShader(e,a),i.attachShader(e,n),i.linkProgram(e),i.getProgramParameter(e,i.LINK_STATUS)?(i.detachShader(e,a),i.detachShader(e,n),i.deleteShader(a),i.deleteShader(n),e):(console.error("Unable to initialize the shader program: "+i.getProgramInfoLog(e)),i.deleteProgram(e),i.deleteShader(a),i.deleteShader(n),null)):null}const It=`@layer paper-shaders {
  :where([data-paper-shader]) {
    isolation: isolate;
    position: relative;

    & canvas {
      contain: strict;
      display: block;
      position: absolute;
      inset: 0;
      z-index: -1;
      width: 100%;
      height: 100%;
      border-radius: inherit;
      corner-shape: inherit;
    }
  }
}`;function Mt(){const i=navigator.userAgent.toLowerCase();return i.includes("safari")&&!i.includes("chrome")&&!i.includes("android")}function kt(i){const t=visualViewport?.scale??1,s=visualViewport?.width??window.innerWidth,o=window.innerWidth-i.documentElement.clientWidth,r=t*s+o,a=outerWidth/r,n=Math.round(100*a);return n%5===0?n/100:n===33?1/3:n===67?2/3:n===133?4/3:a}const Dt={contain:1},Pt=`
#define TWO_PI 6.28318530718
#define PI 3.14159265358979323846
`,Lt=`
vec2 rotate(vec2 uv, float th) {
  return mat2(cos(th), sin(th), -sin(th), cos(th)) * uv;
}
`,Vt=`
  color += 1. / 256. * (fract(sin(dot(.014 * gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453123) - .5);
`,Ot=`
vec3 permute(vec3 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }
float snoise(vec2 v) {
  const vec4 C = vec4(0.211324865405187, 0.366025403784439,
    -0.577350269189626, 0.024390243902439);
  vec2 i = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1;
  i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod(i, 289.0);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0))
    + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy),
      dot(x12.zw, x12.zw)), 0.0);
  m = m * m;
  m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}
`,zt=`#version 300 es
precision mediump float;

uniform sampler2D u_image;

uniform vec2 u_resolution;
uniform float u_time;

uniform vec4 u_colorBack;
uniform vec4 u_colorTint;

uniform float u_softness;
uniform float u_repetition;
uniform float u_shiftRed;
uniform float u_shiftBlue;
uniform float u_distortion;
uniform float u_contour;
uniform float u_angle;

uniform float u_shape;
uniform bool u_isImage;

in vec2 v_objectUV;
in vec2 v_responsiveUV;
in vec2 v_responsiveBoxGivenSize;
in vec2 v_imageUV;

out vec4 fragColor;

${Pt}
${Lt}
${Ot}

float getColorChanges(float c1, float c2, float stripe_p, vec3 w, float blur, float bump, float tint) {

  float ch = mix(c2, c1, smoothstep(.0, 2. * blur, stripe_p));

  float border = w[0];
  ch = mix(ch, c2, smoothstep(border, border + 2. * blur, stripe_p));

  if (u_isImage == true) {
    bump = smoothstep(.2, .8, bump);
  }
  border = w[0] + .4 * (1. - bump) * w[1];
  ch = mix(ch, c1, smoothstep(border, border + 2. * blur, stripe_p));

  border = w[0] + .5 * (1. - bump) * w[1];
  ch = mix(ch, c2, smoothstep(border, border + 2. * blur, stripe_p));

  border = w[0] + w[1];
  ch = mix(ch, c1, smoothstep(border, border + 2. * blur, stripe_p));

  float gradient_t = (stripe_p - w[0] - w[1]) / w[2];
  float gradient = mix(c1, c2, smoothstep(0., 1., gradient_t));
  ch = mix(ch, gradient, smoothstep(border, border + .5 * blur, stripe_p));

  // Tint color is applied with color burn blending
  ch = mix(ch, 1. - min(1., (1. - ch) / max(tint, 0.0001)), u_colorTint.a);
  return ch;
}

float getImgFrame(vec2 uv, float th) {
  float frame = 1.;
  frame *= smoothstep(0., th, uv.y);
  frame *= 1.0 - smoothstep(1. - th, 1., uv.y);
  frame *= smoothstep(0., th, uv.x);
  frame *= 1.0 - smoothstep(1. - th, 1., uv.x);
  return frame;
}

float blurEdge3x3(sampler2D tex, vec2 uv, vec2 dudx, vec2 dudy, float radius, float centerSample) {
  vec2 texel = 1.0 / vec2(textureSize(tex, 0));
  vec2 r = radius * texel;

  float w1 = 1.0, w2 = 2.0, w4 = 4.0;
  float norm = 16.0;
  float sum = w4 * centerSample;

  sum += w2 * textureGrad(tex, uv + vec2(0.0, -r.y), dudx, dudy).r;
  sum += w2 * textureGrad(tex, uv + vec2(0.0, r.y), dudx, dudy).r;
  sum += w2 * textureGrad(tex, uv + vec2(-r.x, 0.0), dudx, dudy).r;
  sum += w2 * textureGrad(tex, uv + vec2(r.x, 0.0), dudx, dudy).r;

  sum += w1 * textureGrad(tex, uv + vec2(-r.x, -r.y), dudx, dudy).r;
  sum += w1 * textureGrad(tex, uv + vec2(r.x, -r.y), dudx, dudy).r;
  sum += w1 * textureGrad(tex, uv + vec2(-r.x, r.y), dudx, dudy).r;
  sum += w1 * textureGrad(tex, uv + vec2(r.x, r.y), dudx, dudy).r;

  return sum / norm;
}

float lst(float edge0, float edge1, float x) {
  return clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0);
}

void main() {

  const float firstFrameOffset = 2.8;
  float t = .3 * (u_time + firstFrameOffset);

  vec2 uv = v_imageUV;
  vec2 dudx = dFdx(v_imageUV);
  vec2 dudy = dFdy(v_imageUV);
  vec4 img = textureGrad(u_image, uv, dudx, dudy);

  if (u_isImage == false) {
    uv = v_objectUV + .5;
    uv.y = 1. - uv.y;
  }

  float cycleWidth = u_repetition;
  float edge = 0.;
  float contOffset = 1.;

  vec2 rotatedUV = uv - vec2(.5);
  float angle = (-u_angle + 70.) * PI / 180.;
  float cosA = cos(angle);
  float sinA = sin(angle);
  rotatedUV = vec2(
  rotatedUV.x * cosA - rotatedUV.y * sinA,
  rotatedUV.x * sinA + rotatedUV.y * cosA
  ) + vec2(.5);

  // u_contour is applied in 2 separate ranges:
  // - 0 to .4 sets the edge hardness, saturated above .4 (both branches below)
  // - .5 to 1 warps the stripes direction along the edges, inactive below .5 (see u_contour range 2)
  if (u_isImage == true) {
    float edgeRaw = img.r;
    edge = blurEdge3x3(u_image, uv, dudx, dudy, 6., edgeRaw);
    edge = pow(edge, 1.6);
    edge *= mix(0.0, 1.0, smoothstep(0.0, 0.4, u_contour));
  } else {
    if (u_shape < 1.) {
      // full-fill on canvas
      vec2 borderUV = v_responsiveUV + .5;
      float ratio = v_responsiveBoxGivenSize.x / v_responsiveBoxGivenSize.y;
      vec2 mask = min(borderUV, 1. - borderUV);
      vec2 pixel_thickness = min(250. / v_responsiveBoxGivenSize, vec2(.5));
      float maskX = smoothstep(0.0, pixel_thickness.x, mask.x);
      float maskY = smoothstep(0.0, pixel_thickness.y, mask.y);
      maskX = pow(maskX, .25);
      maskY = pow(maskY, .25);
      edge = clamp(1. - maskX * maskY, 0., 1.);

      uv = v_responsiveUV;
      if (ratio > 1.) {
        uv.y /= ratio;
      } else {
        uv.x *= ratio;
      }
      uv += .5;
      uv.y = 1. - uv.y;

      cycleWidth *= 2.;
      contOffset = 1.5;

    } else if (u_shape < 2.) {
      // circle
      vec2 shapeUV = uv - .5;
      shapeUV *= .67;
      edge = pow(clamp(3. * length(shapeUV), 0., 1.), 18.);
    } else if (u_shape < 3.) {
      // daisy
      vec2 shapeUV = uv - .5;
      shapeUV *= 1.68;

      float r = length(shapeUV) * 2.;
      float a = atan(shapeUV.y, shapeUV.x) + .2;
      r *= (1. + .05 * sin(3. * a + 2. * t));
      float f = abs(cos(a * 3.));
      edge = smoothstep(f, f + .7, r);
      edge *= edge;

      uv *= .8;
      cycleWidth *= 1.6;

    } else if (u_shape < 4.) {
      // diamond
      vec2 shapeUV = uv - .5;
      shapeUV = rotate(shapeUV, .25 * PI);
      shapeUV *= 1.42;
      shapeUV += .5;
      vec2 mask = min(shapeUV, 1. - shapeUV);
      vec2 pixel_thickness = vec2(.15);
      float maskX = smoothstep(0.0, pixel_thickness.x, mask.x);
      float maskY = smoothstep(0.0, pixel_thickness.y, mask.y);
      maskX = pow(maskX, .25);
      maskY = pow(maskY, .25);
      edge = clamp(1. - maskX * maskY, 0., 1.);
    } else if (u_shape < 5.) {
      // metaballs
      vec2 shapeUV = uv - .5;
      shapeUV *= 1.3;
      edge = 0.;
      for (int i = 0; i < 5; i++) {
        float fi = float(i);
        float speed = 1.5 + 2./3. * sin(fi * 12.345);
        float angle = -fi * 1.5;
        vec2 dir1 = vec2(cos(angle), sin(angle));
        vec2 dir2 = vec2(cos(angle + 1.57), sin(angle + 1.));
        vec2 traj = .4 * (dir1 * sin(t * speed + fi * 1.23) + dir2 * cos(t * (speed * 0.7) + fi * 2.17));
        float d = length(shapeUV + traj);
        edge += pow(1.0 - clamp(d, 0.0, 1.0), 4.0);
      }
      edge = 1. - smoothstep(.65, .9, edge);
      edge = pow(edge, 4.);
    }

    edge = mix(smoothstep(.9 - 2. * fwidth(edge), .9, edge), edge, smoothstep(0.0, 0.4, u_contour));

  }

  float opacity = 0.;
  if (u_isImage == true) {
    opacity = img.g;
    float frame = getImgFrame(v_imageUV, 0.);
    opacity *= frame;
  } else {
    opacity = 1. - smoothstep(.9 - 2. * fwidth(edge), .9, edge);
    if (u_shape < 2.) {
      edge = 1.2 * edge;
    } else if (u_shape < 5.) {
      edge = 1.8 * pow(edge, 1.5);
    }
  }

  float diagBLtoTR = rotatedUV.x - rotatedUV.y;
  float diagTLtoBR = rotatedUV.x + rotatedUV.y;

  vec3 color = vec3(0.);
  vec3 color1 = vec3(.98, 0.98, 1.);
  vec3 color2 = vec3(.1, .1, .1 + .1 * smoothstep(.7, 1.3, diagTLtoBR));

  vec2 grad_uv = uv - .5;

  float dist = length(grad_uv + vec2(0., .2 * diagBLtoTR));
  grad_uv = rotate(grad_uv, (.25 - .2 * diagBLtoTR) * PI);
  float direction = grad_uv.x;

  float bump = pow(1.8 * dist, 1.2);
  bump = 1. - bump;
  bump *= pow(uv.y, .3);


  float thin_strip_1_ratio = .12 / cycleWidth * (1. - .4 * bump);
  float thin_strip_2_ratio = .07 / cycleWidth * (1. + .4 * bump);
  float wide_strip_ratio = (1. - thin_strip_1_ratio - thin_strip_2_ratio);

  float thin_strip_1_width = cycleWidth * thin_strip_1_ratio;
  float thin_strip_2_width = cycleWidth * thin_strip_2_ratio;

  float noise = snoise(uv - t);

  edge += (1. - edge) * u_distortion * noise;

  direction += diagBLtoTR;
  float contour = 0.;
  direction -= 2. * noise * diagBLtoTR * (smoothstep(0., 1., edge) * (1.0 - smoothstep(0., 1., edge)));
  // u_contour range 2
  direction *= mix(1., 1. - edge, smoothstep(.5, 1., u_contour));
  direction -= 1.7 * edge * smoothstep(.5, 1., u_contour);
  direction += .2 * pow(u_contour, 4.) * (1.0 - smoothstep(0., 1., edge));

  bump *= clamp(pow(uv.y, .1), .3, 1.);
  direction *= (.1 + (1.1 - edge) * bump);

  direction *= (.4 + .6 * (1.0 - smoothstep(.5, 1., edge)));
  direction += .18 * (smoothstep(.1, .2, uv.y) * (1.0 - smoothstep(.2, .4, uv.y)));
  direction += .03 * (smoothstep(.1, .2, 1. - uv.y) * (1.0 - smoothstep(.2, .4, 1. - uv.y)));

  direction *= (.5 + .5 * pow(uv.y, 2.));
  direction *= cycleWidth;
  direction -= t;


  float colorDispersion = (1. - bump);
  colorDispersion = clamp(colorDispersion, 0., 1.);
  float dispersionRed = colorDispersion;
  dispersionRed += .03 * bump * noise;
  dispersionRed += 5. * (smoothstep(-.1, .2, uv.y) * (1.0 - smoothstep(.1, .5, uv.y))) * (smoothstep(.4, .6, bump) * (1.0 - smoothstep(.4, 1., bump)));
  dispersionRed -= diagBLtoTR;

  float dispersionBlue = colorDispersion;
  dispersionBlue *= 1.3;
  dispersionBlue += (smoothstep(0., .4, uv.y) * (1.0 - smoothstep(.1, .8, uv.y))) * (smoothstep(.4, .6, bump) * (1.0 - smoothstep(.4, .8, bump)));
  dispersionBlue -= .2 * edge;

  dispersionRed *= (u_shiftRed / 20.);
  dispersionBlue *= (u_shiftBlue / 20.);

  float blur = 0.;
  float rExtraBlur = 0.;
  float gExtraBlur = 0.;
  if (u_isImage == true) {
    float softness = 0.05 * u_softness;
    blur = softness + .5 * smoothstep(1., 10., u_repetition) * smoothstep(.0, 1., edge);
    float smallCanvasT = 1.0 - smoothstep(100., 500., min(u_resolution.x, u_resolution.y));
    blur += smallCanvasT * smoothstep(.0, 1., edge);
    rExtraBlur = softness * (0.05 + .1 * (u_shiftRed / 20.) * bump);
    gExtraBlur = softness * 0.05 / max(0.001, abs(1. - diagBLtoTR));
  } else {
    blur = u_softness / 15. + .3 * contour;
  }

  vec3 w = vec3(thin_strip_1_width, thin_strip_2_width, wide_strip_ratio);
  w[1] -= .02 * smoothstep(.0, 1., edge + bump);
  float stripe_r = fract(direction + dispersionRed);
  float r = getColorChanges(color1.r, color2.r, stripe_r, w, blur + fwidth(stripe_r) + rExtraBlur, bump, u_colorTint.r);
  float stripe_g = fract(direction);
  float g = getColorChanges(color1.g, color2.g, stripe_g, w, blur + fwidth(stripe_g) + gExtraBlur, bump, u_colorTint.g);
  float stripe_b = fract(direction - dispersionBlue);
  float b = getColorChanges(color1.b, color2.b, stripe_b, w, blur + fwidth(stripe_b), bump, u_colorTint.b);

  color = vec3(r, g, b);
  color *= opacity;

  vec3 bgColor = u_colorBack.rgb * u_colorBack.a;
  color = color + bgColor * (1. - opacity);
  opacity = opacity + u_colorBack.a * (1. - opacity);

  ${Vt}

  fragColor = vec4(color, opacity);
}
`,xt={workingSize:512,iterations:40};function Nt(i){const t=document.createElement("canvas"),s=t.getContext("2d"),o=typeof i=="string"&&i.startsWith("blob:");return new Promise((r,a)=>{if(!i||!s){a(new Error("Invalid file or canvas context"));return}const n=o&&fetch(i).then(c=>c.headers.get("Content-Type")),e=new Image;e.crossOrigin="anonymous",performance.now(),e.onload=async()=>{let c;const u=await n;u?c=u==="image/svg+xml":typeof i=="string"?c=i.endsWith(".svg")||i.startsWith("data:image/svg+xml"):c=i.type==="image/svg+xml";let d=e.width||e.naturalWidth,l=e.height||e.naturalHeight;if(c){const V=d/l;d>l?(d=4096,l=4096/V):(l=4096,d=4096*V),e.width=d,e.height=l}const p=Math.min(d,l),E=xt.workingSize/p,v=Math.round(d*E),b=Math.round(l*E);t.width=d,t.height=l;const M=document.createElement("canvas");M.width=v,M.height=b;const B=M.getContext("2d");B.drawImage(e,0,0,v,b),performance.now();const D=B.getImageData(0,0,v,b).data,A=new Uint8Array(v*b),z=new Uint8Array(v*b);for(let S=0,V=0;S<D.length;S+=4,V++){const L=D[S+3]===0?0:1;A[V]=L}const h=[],m=[];for(let S=0;S<b;S++)for(let V=0;V<v;V++){const O=S*v+V;if(!A[O])continue;let L=!1;V===0||V===v-1||S===0||S===b-1?L=!0:L=!A[O-1]||!A[O+1]||!A[O-v]||!A[O+v]||!A[O-v-1]||!A[O-v+1]||!A[O+v-1]||!A[O+v+1],L?(z[O]=1,h.push(O)):m.push(O)}const f=Ft(A,z,new Uint32Array(m),new Uint32Array(h),v,b);performance.now();const x=jt(f,A,z,v,b);let g=0,_;for(let S=0;S<m.length;S++){const V=m[S];x[V]>g&&(g=x[V])}const y=document.createElement("canvas");y.width=v,y.height=b;const k=y.getContext("2d"),C=k.createImageData(v,b);for(let S=0;S<b;S++)for(let V=0;V<v;V++){const O=S*v+V,L=O*4;if(!A[O])C.data[L]=255,C.data[L+1]=255,C.data[L+2]=255,C.data[L+3]=0;else{const nt=255*(1-x[O]/g);C.data[L]=nt,C.data[L+1]=nt,C.data[L+2]=nt,C.data[L+3]=255}}k.putImageData(C,0,0),s.imageSmoothingEnabled=!0,s.imageSmoothingQuality="high",s.drawImage(y,0,0,v,b,0,0,d,l);const I=s.getImageData(0,0,d,l),R=document.createElement("canvas");R.width=d,R.height=l;const P=R.getContext("2d");P.drawImage(e,0,0,d,l);const F=P.getImageData(0,0,d,l);for(let S=0;S<I.data.length;S+=4){const V=F.data[S+3],O=I.data[S+3];V===0?(I.data[S]=255,I.data[S+1]=0):(I.data[S]=O===0?0:I.data[S],I.data[S+1]=V),I.data[S+2]=255,I.data[S+3]=255}s.putImageData(I,0,0),_=I,t.toBlob(S=>{if(!S){a(new Error("Failed to create PNG blob"));return}r({imageData:_,pngBlob:S})},"image/png")},e.onerror=()=>a(new Error("Failed to load image")),e.src=typeof i=="string"?i:URL.createObjectURL(i)})}function Ft(i,t,s,o,r,a){const n=s.length,e=new Int32Array(n*4);for(let c=0;c<n;c++){const u=s[c],d=u%r,l=Math.floor(u/r);e[c*4+0]=d<r-1&&i[u+1]?u+1:-1,e[c*4+1]=d>0&&i[u-1]?u-1:-1,e[c*4+2]=l>0&&i[u-r]?u-r:-1,e[c*4+3]=l<a-1&&i[u+r]?u+r:-1}return{interiorPixels:s,boundaryPixels:o,pixelCount:n,neighborIndices:e}}function jt(i,t,s,o,r){const a=xt.iterations,n=.01,e=new Float32Array(o*r),{interiorPixels:c,neighborIndices:u,pixelCount:d}=i;performance.now();const l=1.9,p=[],w=[];for(let E=0;E<d;E++){const v=c[E],b=v%o,M=Math.floor(v/o);(b+M)%2===0?p.push(E):w.push(E)}for(let E=0;E<a;E++){for(const v of p){const b=c[v],M=u[v*4+0],B=u[v*4+1],U=u[v*4+2],D=u[v*4+3];let A=0;M>=0&&(A+=e[M]),B>=0&&(A+=e[B]),U>=0&&(A+=e[U]),D>=0&&(A+=e[D]);const z=(n+A)/4;e[b]=l*z+(1-l)*e[b]}for(const v of w){const b=c[v],M=u[v*4+0],B=u[v*4+1],U=u[v*4+2],D=u[v*4+3];let A=0;M>=0&&(A+=e[M]),B>=0&&(A+=e[B]),U>=0&&(A+=e[U]),D>=0&&(A+=e[D]);const z=(n+A)/4;e[b]=l*z+(1-l)*e[b]}}return e}function Wt(i){if(Array.isArray(i))return i.length===4?i:i.length===3?[...i,1]:q;let t,s,o,r=1;if(i.startsWith("#"))[t,s,o,r]=Ht(i);else if(i.startsWith("rgb")){const a=Gt(i);if(a===null)return q;[t,s,o,r]=a}else if(i.startsWith("hsl")){const a=$t(i);if(a===null)return q;[t,s,o,r]=Xt(a)}else return console.error("Unsupported color format",i),q;return[J(t,0,1),J(s,0,1),J(o,0,1),J(r,0,1)]}function Ht(i){if(i=i.replace(/^#/,""),(i.length===3||i.length===4)&&(i=i.split("").map(a=>a+a).join("")),i.length===6&&(i=i+"ff"),!/^[0-9a-f]{8}$/i.test(i))return console.warn("Invalid hex color"),q;const t=parseInt(i.slice(0,2),16)/255,s=parseInt(i.slice(2,4),16)/255,o=parseInt(i.slice(4,6),16)/255,r=parseInt(i.slice(6,8),16)/255;return[t,s,o,r]}function Gt(i){const t=i.match(/^rgba?\s*\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([0-9.]+))?\s*\)$/i);return t?[parseInt(t[1]??"0")/255,parseInt(t[2]??"0")/255,parseInt(t[3]??"0")/255,t[4]===void 0?1:parseFloat(t[4])]:null}function $t(i){const t=i.match(/^hsla?\s*\(\s*(\d+)\s*,\s*(\d+)%\s*,\s*(\d+)%\s*(?:,\s*([0-9.]+))?\s*\)$/i);return t?[parseInt(t[1]??"0"),parseInt(t[2]??"0"),parseInt(t[3]??"0"),t[4]===void 0?1:parseFloat(t[4])]:null}function Xt(i){const[t,s,o,r]=i,a=t/360,n=s/100,e=o/100;let c,u,d;if(s===0)c=u=d=e;else{const l=(E,v,b)=>(b<0&&(b+=1),b>1&&(b-=1),b<.16666666666666666?E+(v-E)*6*b:b<.5?v:b<.6666666666666666?E+(v-E)*(.6666666666666666-b)*6:E),p=e<.5?e*(1+n):e+n-e*n,w=2*e-p;c=l(w,p,a+1/3),u=l(w,p,a),d=l(w,p,a-1/3)}return[c,u,d,r]}const J=(i,t,s)=>Math.min(Math.max(i,t),s),q=[.5,.5,.5,1],X=function(i,t){let r=i;const a=K[t];let n=null,e=0,c=null;const u=[],d={},l=function(h,m){e=r*4+17,n=(function(f){const x=new Array(f);for(let g=0;g<f;g+=1){x[g]=new Array(f);for(let _=0;_<f;_+=1)x[g][_]=null}return x})(e),p(0,0),p(e-7,0),p(0,e-7),v(),E(),M(h,m),r>=7&&b(h),c==null&&(c=D(r,a,u)),B(c,m)},p=function(h,m){for(let f=-1;f<=7;f+=1)if(!(h+f<=-1||e<=h+f))for(let x=-1;x<=7;x+=1)m+x<=-1||e<=m+x||(0<=f&&f<=6&&(x==0||x==6)||0<=x&&x<=6&&(f==0||f==6)||2<=f&&f<=4&&2<=x&&x<=4?n[h+f][m+x]=!0:n[h+f][m+x]=!1)},w=function(){let h=0,m=0;for(let f=0;f<8;f+=1){l(!0,f);const x=H.getLostPoint(d);(f==0||h>x)&&(h=x,m=f)}return m},E=function(){for(let h=8;h<e-8;h+=1)n[h][6]==null&&(n[h][6]=h%2==0);for(let h=8;h<e-8;h+=1)n[6][h]==null&&(n[6][h]=h%2==0)},v=function(){const h=H.getPatternPosition(r);for(let m=0;m<h.length;m+=1)for(let f=0;f<h.length;f+=1){const x=h[m],g=h[f];if(n[x][g]==null)for(let _=-2;_<=2;_+=1)for(let y=-2;y<=2;y+=1)_==-2||_==2||y==-2||y==2||_==0&&y==0?n[x+_][g+y]=!0:n[x+_][g+y]=!1}},b=function(h){const m=H.getBCHTypeNumber(r);for(let f=0;f<18;f+=1){const x=!h&&(m>>f&1)==1;n[Math.floor(f/3)][f%3+e-8-3]=x}for(let f=0;f<18;f+=1){const x=!h&&(m>>f&1)==1;n[f%3+e-8-3][Math.floor(f/3)]=x}},M=function(h,m){const f=a<<3|m,x=H.getBCHTypeInfo(f);for(let g=0;g<15;g+=1){const _=!h&&(x>>g&1)==1;g<6?n[g][8]=_:g<8?n[g+1][8]=_:n[e-15+g][8]=_}for(let g=0;g<15;g+=1){const _=!h&&(x>>g&1)==1;g<8?n[8][e-g-1]=_:g<9?n[8][15-g-1+1]=_:n[8][15-g-1]=_}n[e-8][8]=!h},B=function(h,m){let f=-1,x=e-1,g=7,_=0;const y=H.getMaskFunction(m);for(let k=e-1;k>0;k-=2)for(k==6&&(k-=1);;){for(let C=0;C<2;C+=1)if(n[x][k-C]==null){let I=!1;_<h.length&&(I=(h[_]>>>g&1)==1),y(x,k-C)&&(I=!I),n[x][k-C]=I,g-=1,g==-1&&(_+=1,g=7)}if(x+=f,x<0||e<=x){x-=f,f=-f;break}}},U=function(h,m){let f=0,x=0,g=0;const _=new Array(m.length),y=new Array(m.length);for(let R=0;R<m.length;R+=1){const P=m[R].dataCount,F=m[R].totalCount-P;x=Math.max(x,P),g=Math.max(g,F),_[R]=new Array(P);for(let L=0;L<_[R].length;L+=1)_[R][L]=255&h.getBuffer()[L+f];f+=P;const S=H.getErrorCorrectPolynomial(F),O=Z(_[R],S.getLength()-1).mod(S);y[R]=new Array(S.getLength()-1);for(let L=0;L<y[R].length;L+=1){const ot=L+O.getLength()-y[R].length;y[R][L]=ot>=0?O.getAt(ot):0}}let k=0;for(let R=0;R<m.length;R+=1)k+=m[R].totalCount;const C=new Array(k);let I=0;for(let R=0;R<x;R+=1)for(let P=0;P<m.length;P+=1)R<_[P].length&&(C[I]=_[P][R],I+=1);for(let R=0;R<g;R+=1)for(let P=0;P<m.length;P+=1)R<y[P].length&&(C[I]=y[P][R],I+=1);return C},D=function(h,m,f){const x=at.getRSBlocks(h,m),g=ct();for(let y=0;y<f.length;y+=1){const k=f[y];g.put(k.getMode(),4),g.put(k.getLength(),H.getLengthInBits(k.getMode(),h)),k.write(g)}let _=0;for(let y=0;y<x.length;y+=1)_+=x[y].dataCount;if(g.getLengthInBits()>_*8)throw"code length overflow. ("+g.getLengthInBits()+">"+_*8+")";for(g.getLengthInBits()+4<=_*8&&g.put(0,4);g.getLengthInBits()%8!=0;)g.putBit(!1);for(;!(g.getLengthInBits()>=_*8||(g.put(236,8),g.getLengthInBits()>=_*8));)g.put(17,8);return U(g,x)};d.addData=function(h,m){m=m||"Byte";let f=null;switch(m){case"Numeric":f=Yt(h);break;case"Alphanumeric":f=qt(h);break;case"Byte":f=Kt(h);break;case"Kanji":f=Qt(h);break;default:throw"mode:"+m}u.push(f),c=null},d.isDark=function(h,m){if(h<0||e<=h||m<0||e<=m)throw h+","+m;return n[h][m]},d.getModuleCount=function(){return e},d.make=function(){if(r<1){let h=1;for(;h<40;h++){const m=at.getRSBlocks(h,a),f=ct();for(let g=0;g<u.length;g++){const _=u[g];f.put(_.getMode(),4),f.put(_.getLength(),H.getLengthInBits(_.getMode(),h)),_.write(f)}let x=0;for(let g=0;g<m.length;g++)x+=m[g].dataCount;if(f.getLengthInBits()<=x*8)break}r=h}l(!1,w())},d.createTableTag=function(h,m){h=h||2,m=typeof m>"u"?h*4:m;let f="";f+='<table style="',f+=" border-width: 0px; border-style: none;",f+=" border-collapse: collapse;",f+=" padding: 0px; margin: "+m+"px;",f+='">',f+="<tbody>";for(let x=0;x<d.getModuleCount();x+=1){f+="<tr>";for(let g=0;g<d.getModuleCount();g+=1)f+='<td style="',f+=" border-width: 0px; border-style: none;",f+=" border-collapse: collapse;",f+=" padding: 0px; margin: 0px;",f+=" width: "+h+"px;",f+=" height: "+h+"px;",f+=" background-color: ",f+=d.isDark(x,g)?"#000000":"#ffffff",f+=";",f+='"/>';f+="</tr>"}return f+="</tbody>",f+="</table>",f},d.createSvgTag=function(h,m,f,x){let g={};typeof arguments[0]=="object"&&(g=arguments[0],h=g.cellSize,m=g.margin,f=g.alt,x=g.title),h=h||2,m=typeof m>"u"?h*4:m,f=typeof f=="string"?{text:f}:f||{},f.text=f.text||null,f.id=f.text?f.id||"qrcode-description":null,x=typeof x=="string"?{text:x}:x||{},x.text=x.text||null,x.id=x.text?x.id||"qrcode-title":null;const _=d.getModuleCount()*h+m*2;let y,k,C,I,R="",P;for(P="l"+h+",0 0,"+h+" -"+h+",0 0,-"+h+"z ",R+='<svg version="1.1" xmlns="http://www.w3.org/2000/svg"',R+=g.scalable?"":' width="'+_+'px" height="'+_+'px"',R+=' viewBox="0 0 '+_+" "+_+'" ',R+=' preserveAspectRatio="xMinYMin meet"',R+=x.text||f.text?' role="img" aria-labelledby="'+A([x.id,f.id].join(" ").trim())+'"':"",R+=">",R+=x.text?'<title id="'+A(x.id)+'">'+A(x.text)+"</title>":"",R+=f.text?'<description id="'+A(f.id)+'">'+A(f.text)+"</description>":"",R+='<rect width="100%" height="100%" fill="white" cx="0" cy="0"/>',R+='<path d="',C=0;C<d.getModuleCount();C+=1)for(I=C*h+m,y=0;y<d.getModuleCount();y+=1)d.isDark(C,y)&&(k=y*h+m,R+="M"+k+","+I+P);return R+='" stroke="transparent" fill="black"/>',R+="</svg>",R},d.createDataURL=function(h,m){h=h||2,m=typeof m>"u"?h*4:m;const f=d.getModuleCount()*h+m*2,x=m,g=f-m;return ee(f,f,function(_,y){if(x<=_&&_<g&&x<=y&&y<g){const k=Math.floor((_-x)/h),C=Math.floor((y-x)/h);return d.isDark(C,k)?0:1}else return 1})},d.createImgTag=function(h,m,f){h=h||2,m=typeof m>"u"?h*4:m;const x=d.getModuleCount()*h+m*2;let g="";return g+="<img",g+=' src="',g+=d.createDataURL(h,m),g+='"',g+=' width="',g+=x,g+='"',g+=' height="',g+=x,g+='"',f&&(g+=' alt="',g+=A(f),g+='"'),g+="/>",g};const A=function(h){let m="";for(let f=0;f<h.length;f+=1){const x=h.charAt(f);switch(x){case"<":m+="&lt;";break;case">":m+="&gt;";break;case"&":m+="&amp;";break;case'"':m+="&quot;";break;default:m+=x;break}}return m},z=function(h){h=typeof h>"u"?2:h;const f=d.getModuleCount()*1+h*2,x=h,g=f-h;let _,y,k,C,I;const R={"██":"█","█ ":"▀"," █":"▄","  ":" "},P={"██":"▀","█ ":"▀"," █":" ","  ":" "};let F="";for(_=0;_<f;_+=2){for(k=Math.floor((_-x)/1),C=Math.floor((_+1-x)/1),y=0;y<f;y+=1)I="█",x<=y&&y<g&&x<=_&&_<g&&d.isDark(k,Math.floor((y-x)/1))&&(I=" "),x<=y&&y<g&&x<=_+1&&_+1<g&&d.isDark(C,Math.floor((y-x)/1))?I+=" ":I+="█",F+=h<1&&_+1>=g?P[I]:R[I];F+=`
`}return f%2&&h>0?F.substring(0,F.length-f-1)+Array(f+1).join("▀"):F.substring(0,F.length-1)};return d.createASCII=function(h,m){if(h=h||1,h<2)return z(m);h-=1,m=typeof m>"u"?h*2:m;const f=d.getModuleCount()*h+m*2,x=m,g=f-m;let _,y,k,C;const I=Array(h+1).join("██"),R=Array(h+1).join("  ");let P="",F="";for(_=0;_<f;_+=1){for(k=Math.floor((_-x)/h),F="",y=0;y<f;y+=1)C=1,x<=y&&y<g&&x<=_&&_<g&&d.isDark(k,Math.floor((y-x)/h))&&(C=0),F+=C?I:R;for(k=0;k<h;k+=1)P+=F+`
`}return P.substring(0,P.length-1)},d.renderTo2dContext=function(h,m){m=m||2;const f=d.getModuleCount();for(let x=0;x<f;x++)for(let g=0;g<f;g++)h.fillStyle=d.isDark(x,g)?"black":"white",h.fillRect(g*m,x*m,m,m)},d};X.stringToBytes=function(i){const t=[];for(let s=0;s<i.length;s+=1){const o=i.charCodeAt(s);t.push(o&255)}return t};X.createStringToBytes=function(i,t){const s=(function(){const r=Jt(i),a=function(){const c=r.read();if(c==-1)throw"eof";return c};let n=0;const e={};for(;;){const c=r.read();if(c==-1)break;const u=a(),d=a(),l=a(),p=String.fromCharCode(c<<8|u),w=d<<8|l;e[p]=w,n+=1}if(n!=t)throw n+" != "+t;return e})(),o=63;return function(r){const a=[];for(let n=0;n<r.length;n+=1){const e=r.charCodeAt(n);if(e<128)a.push(e);else{const c=s[r.charAt(n)];typeof c=="number"?(c&255)==c?a.push(c):(a.push(c>>>8),a.push(c&255)):a.push(o)}}return a}};const N={MODE_NUMBER:1,MODE_ALPHA_NUM:2,MODE_8BIT_BYTE:4,MODE_KANJI:8},K={L:1,M:0,Q:3,H:2},W={PATTERN000:0,PATTERN001:1,PATTERN010:2,PATTERN011:3,PATTERN100:4,PATTERN101:5,PATTERN110:6,PATTERN111:7},H=(function(){const i=[[],[6,18],[6,22],[6,26],[6,30],[6,34],[6,22,38],[6,24,42],[6,26,46],[6,28,50],[6,30,54],[6,32,58],[6,34,62],[6,26,46,66],[6,26,48,70],[6,26,50,74],[6,30,54,78],[6,30,56,82],[6,30,58,86],[6,34,62,90],[6,28,50,72,94],[6,26,50,74,98],[6,30,54,78,102],[6,28,54,80,106],[6,32,58,84,110],[6,30,58,86,114],[6,34,62,90,118],[6,26,50,74,98,122],[6,30,54,78,102,126],[6,26,52,78,104,130],[6,30,56,82,108,134],[6,34,60,86,112,138],[6,30,58,86,114,142],[6,34,62,90,118,146],[6,30,54,78,102,126,150],[6,24,50,76,102,128,154],[6,28,54,80,106,132,158],[6,32,58,84,110,136,162],[6,26,54,82,110,138,166],[6,30,58,86,114,142,170]],t=1335,s=7973,o=21522,r={},a=function(n){let e=0;for(;n!=0;)e+=1,n>>>=1;return e};return r.getBCHTypeInfo=function(n){let e=n<<10;for(;a(e)-a(t)>=0;)e^=t<<a(e)-a(t);return(n<<10|e)^o},r.getBCHTypeNumber=function(n){let e=n<<12;for(;a(e)-a(s)>=0;)e^=s<<a(e)-a(s);return n<<12|e},r.getPatternPosition=function(n){return i[n-1]},r.getMaskFunction=function(n){switch(n){case W.PATTERN000:return function(e,c){return(e+c)%2==0};case W.PATTERN001:return function(e,c){return e%2==0};case W.PATTERN010:return function(e,c){return c%3==0};case W.PATTERN011:return function(e,c){return(e+c)%3==0};case W.PATTERN100:return function(e,c){return(Math.floor(e/2)+Math.floor(c/3))%2==0};case W.PATTERN101:return function(e,c){return e*c%2+e*c%3==0};case W.PATTERN110:return function(e,c){return(e*c%2+e*c%3)%2==0};case W.PATTERN111:return function(e,c){return(e*c%3+(e+c)%2)%2==0};default:throw"bad maskPattern:"+n}},r.getErrorCorrectPolynomial=function(n){let e=Z([1],0);for(let c=0;c<n;c+=1)e=e.multiply(Z([1,G.gexp(c)],0));return e},r.getLengthInBits=function(n,e){if(1<=e&&e<10)switch(n){case N.MODE_NUMBER:return 10;case N.MODE_ALPHA_NUM:return 9;case N.MODE_8BIT_BYTE:return 8;case N.MODE_KANJI:return 8;default:throw"mode:"+n}else if(e<27)switch(n){case N.MODE_NUMBER:return 12;case N.MODE_ALPHA_NUM:return 11;case N.MODE_8BIT_BYTE:return 16;case N.MODE_KANJI:return 10;default:throw"mode:"+n}else if(e<41)switch(n){case N.MODE_NUMBER:return 14;case N.MODE_ALPHA_NUM:return 13;case N.MODE_8BIT_BYTE:return 16;case N.MODE_KANJI:return 12;default:throw"mode:"+n}else throw"type:"+e},r.getLostPoint=function(n){const e=n.getModuleCount();let c=0;for(let l=0;l<e;l+=1)for(let p=0;p<e;p+=1){let w=0;const E=n.isDark(l,p);for(let v=-1;v<=1;v+=1)if(!(l+v<0||e<=l+v))for(let b=-1;b<=1;b+=1)p+b<0||e<=p+b||v==0&&b==0||E==n.isDark(l+v,p+b)&&(w+=1);w>5&&(c+=3+w-5)}for(let l=0;l<e-1;l+=1)for(let p=0;p<e-1;p+=1){let w=0;n.isDark(l,p)&&(w+=1),n.isDark(l+1,p)&&(w+=1),n.isDark(l,p+1)&&(w+=1),n.isDark(l+1,p+1)&&(w+=1),(w==0||w==4)&&(c+=3)}for(let l=0;l<e;l+=1)for(let p=0;p<e-6;p+=1)n.isDark(l,p)&&!n.isDark(l,p+1)&&n.isDark(l,p+2)&&n.isDark(l,p+3)&&n.isDark(l,p+4)&&!n.isDark(l,p+5)&&n.isDark(l,p+6)&&(c+=40);for(let l=0;l<e;l+=1)for(let p=0;p<e-6;p+=1)n.isDark(p,l)&&!n.isDark(p+1,l)&&n.isDark(p+2,l)&&n.isDark(p+3,l)&&n.isDark(p+4,l)&&!n.isDark(p+5,l)&&n.isDark(p+6,l)&&(c+=40);let u=0;for(let l=0;l<e;l+=1)for(let p=0;p<e;p+=1)n.isDark(p,l)&&(u+=1);const d=Math.abs(100*u/e/e-50)/5;return c+=d*10,c},r})(),G=(function(){const i=new Array(256),t=new Array(256);for(let o=0;o<8;o+=1)i[o]=1<<o;for(let o=8;o<256;o+=1)i[o]=i[o-4]^i[o-5]^i[o-6]^i[o-8];for(let o=0;o<255;o+=1)t[i[o]]=o;const s={};return s.glog=function(o){if(o<1)throw"glog("+o+")";return t[o]},s.gexp=function(o){for(;o<0;)o+=255;for(;o>=256;)o-=255;return i[o]},s})(),Z=function(i,t){if(typeof i.length>"u")throw i.length+"/"+t;const s=(function(){let r=0;for(;r<i.length&&i[r]==0;)r+=1;const a=new Array(i.length-r+t);for(let n=0;n<i.length-r;n+=1)a[n]=i[n+r];return a})(),o={};return o.getAt=function(r){return s[r]},o.getLength=function(){return s.length},o.multiply=function(r){const a=new Array(o.getLength()+r.getLength()-1);for(let n=0;n<o.getLength();n+=1)for(let e=0;e<r.getLength();e+=1)a[n+e]^=G.gexp(G.glog(o.getAt(n))+G.glog(r.getAt(e)));return Z(a,0)},o.mod=function(r){if(o.getLength()-r.getLength()<0)return o;const a=G.glog(o.getAt(0))-G.glog(r.getAt(0)),n=new Array(o.getLength());for(let e=0;e<o.getLength();e+=1)n[e]=o.getAt(e);for(let e=0;e<r.getLength();e+=1)n[e]^=G.gexp(G.glog(r.getAt(e))+a);return Z(n,0).mod(r)},o},at=(function(){const i=[[1,26,19],[1,26,16],[1,26,13],[1,26,9],[1,44,34],[1,44,28],[1,44,22],[1,44,16],[1,70,55],[1,70,44],[2,35,17],[2,35,13],[1,100,80],[2,50,32],[2,50,24],[4,25,9],[1,134,108],[2,67,43],[2,33,15,2,34,16],[2,33,11,2,34,12],[2,86,68],[4,43,27],[4,43,19],[4,43,15],[2,98,78],[4,49,31],[2,32,14,4,33,15],[4,39,13,1,40,14],[2,121,97],[2,60,38,2,61,39],[4,40,18,2,41,19],[4,40,14,2,41,15],[2,146,116],[3,58,36,2,59,37],[4,36,16,4,37,17],[4,36,12,4,37,13],[2,86,68,2,87,69],[4,69,43,1,70,44],[6,43,19,2,44,20],[6,43,15,2,44,16],[4,101,81],[1,80,50,4,81,51],[4,50,22,4,51,23],[3,36,12,8,37,13],[2,116,92,2,117,93],[6,58,36,2,59,37],[4,46,20,6,47,21],[7,42,14,4,43,15],[4,133,107],[8,59,37,1,60,38],[8,44,20,4,45,21],[12,33,11,4,34,12],[3,145,115,1,146,116],[4,64,40,5,65,41],[11,36,16,5,37,17],[11,36,12,5,37,13],[5,109,87,1,110,88],[5,65,41,5,66,42],[5,54,24,7,55,25],[11,36,12,7,37,13],[5,122,98,1,123,99],[7,73,45,3,74,46],[15,43,19,2,44,20],[3,45,15,13,46,16],[1,135,107,5,136,108],[10,74,46,1,75,47],[1,50,22,15,51,23],[2,42,14,17,43,15],[5,150,120,1,151,121],[9,69,43,4,70,44],[17,50,22,1,51,23],[2,42,14,19,43,15],[3,141,113,4,142,114],[3,70,44,11,71,45],[17,47,21,4,48,22],[9,39,13,16,40,14],[3,135,107,5,136,108],[3,67,41,13,68,42],[15,54,24,5,55,25],[15,43,15,10,44,16],[4,144,116,4,145,117],[17,68,42],[17,50,22,6,51,23],[19,46,16,6,47,17],[2,139,111,7,140,112],[17,74,46],[7,54,24,16,55,25],[34,37,13],[4,151,121,5,152,122],[4,75,47,14,76,48],[11,54,24,14,55,25],[16,45,15,14,46,16],[6,147,117,4,148,118],[6,73,45,14,74,46],[11,54,24,16,55,25],[30,46,16,2,47,17],[8,132,106,4,133,107],[8,75,47,13,76,48],[7,54,24,22,55,25],[22,45,15,13,46,16],[10,142,114,2,143,115],[19,74,46,4,75,47],[28,50,22,6,51,23],[33,46,16,4,47,17],[8,152,122,4,153,123],[22,73,45,3,74,46],[8,53,23,26,54,24],[12,45,15,28,46,16],[3,147,117,10,148,118],[3,73,45,23,74,46],[4,54,24,31,55,25],[11,45,15,31,46,16],[7,146,116,7,147,117],[21,73,45,7,74,46],[1,53,23,37,54,24],[19,45,15,26,46,16],[5,145,115,10,146,116],[19,75,47,10,76,48],[15,54,24,25,55,25],[23,45,15,25,46,16],[13,145,115,3,146,116],[2,74,46,29,75,47],[42,54,24,1,55,25],[23,45,15,28,46,16],[17,145,115],[10,74,46,23,75,47],[10,54,24,35,55,25],[19,45,15,35,46,16],[17,145,115,1,146,116],[14,74,46,21,75,47],[29,54,24,19,55,25],[11,45,15,46,46,16],[13,145,115,6,146,116],[14,74,46,23,75,47],[44,54,24,7,55,25],[59,46,16,1,47,17],[12,151,121,7,152,122],[12,75,47,26,76,48],[39,54,24,14,55,25],[22,45,15,41,46,16],[6,151,121,14,152,122],[6,75,47,34,76,48],[46,54,24,10,55,25],[2,45,15,64,46,16],[17,152,122,4,153,123],[29,74,46,14,75,47],[49,54,24,10,55,25],[24,45,15,46,46,16],[4,152,122,18,153,123],[13,74,46,32,75,47],[48,54,24,14,55,25],[42,45,15,32,46,16],[20,147,117,4,148,118],[40,75,47,7,76,48],[43,54,24,22,55,25],[10,45,15,67,46,16],[19,148,118,6,149,119],[18,75,47,31,76,48],[34,54,24,34,55,25],[20,45,15,61,46,16]],t=function(r,a){const n={};return n.totalCount=r,n.dataCount=a,n},s={},o=function(r,a){switch(a){case K.L:return i[(r-1)*4+0];case K.M:return i[(r-1)*4+1];case K.Q:return i[(r-1)*4+2];case K.H:return i[(r-1)*4+3];default:return}};return s.getRSBlocks=function(r,a){const n=o(r,a);if(typeof n>"u")throw"bad rs block @ typeNumber:"+r+"/errorCorrectionLevel:"+a;const e=n.length/3,c=[];for(let u=0;u<e;u+=1){const d=n[u*3+0],l=n[u*3+1],p=n[u*3+2];for(let w=0;w<d;w+=1)c.push(t(l,p))}return c},s})(),ct=function(){const i=[];let t=0;const s={};return s.getBuffer=function(){return i},s.getAt=function(o){const r=Math.floor(o/8);return(i[r]>>>7-o%8&1)==1},s.put=function(o,r){for(let a=0;a<r;a+=1)s.putBit((o>>>r-a-1&1)==1)},s.getLengthInBits=function(){return t},s.putBit=function(o){const r=Math.floor(t/8);i.length<=r&&i.push(0),o&&(i[r]|=128>>>t%8),t+=1},s},Yt=function(i){const t=N.MODE_NUMBER,s=i,o={};o.getMode=function(){return t},o.getLength=function(n){return s.length},o.write=function(n){const e=s;let c=0;for(;c+2<e.length;)n.put(r(e.substring(c,c+3)),10),c+=3;c<e.length&&(e.length-c==1?n.put(r(e.substring(c,c+1)),4):e.length-c==2&&n.put(r(e.substring(c,c+2)),7))};const r=function(n){let e=0;for(let c=0;c<n.length;c+=1)e=e*10+a(n.charAt(c));return e},a=function(n){if("0"<=n&&n<="9")return n.charCodeAt(0)-48;throw"illegal char :"+n};return o},qt=function(i){const t=N.MODE_ALPHA_NUM,s=i,o={};o.getMode=function(){return t},o.getLength=function(a){return s.length},o.write=function(a){const n=s;let e=0;for(;e+1<n.length;)a.put(r(n.charAt(e))*45+r(n.charAt(e+1)),11),e+=2;e<n.length&&a.put(r(n.charAt(e)),6)};const r=function(a){if("0"<=a&&a<="9")return a.charCodeAt(0)-48;if("A"<=a&&a<="Z")return a.charCodeAt(0)-65+10;switch(a){case" ":return 36;case"$":return 37;case"%":return 38;case"*":return 39;case"+":return 40;case"-":return 41;case".":return 42;case"/":return 43;case":":return 44;default:throw"illegal char :"+a}};return o},Kt=function(i){const t=N.MODE_8BIT_BYTE,s=X.stringToBytes(i),o={};return o.getMode=function(){return t},o.getLength=function(r){return s.length},o.write=function(r){for(let a=0;a<s.length;a+=1)r.put(s[a],8)},o},Qt=function(i){const t=N.MODE_KANJI,s=X.stringToBytes;(function(a,n){const e=s(a);if(e.length!=2||(e[0]<<8|e[1])!=n)throw"sjis not supported."})("友",38726);const o=s(i),r={};return r.getMode=function(){return t},r.getLength=function(a){return~~(o.length/2)},r.write=function(a){const n=o;let e=0;for(;e+1<n.length;){let c=(255&n[e])<<8|255&n[e+1];if(33088<=c&&c<=40956)c-=33088;else if(57408<=c&&c<=60351)c-=49472;else throw"illegal char at "+(e+1)+"/"+c;c=(c>>>8&255)*192+(c&255),a.put(c,13),e+=2}if(e<n.length)throw"illegal char at "+(e+1)},r},vt=function(){const i=[],t={};return t.writeByte=function(s){i.push(s&255)},t.writeShort=function(s){t.writeByte(s),t.writeByte(s>>>8)},t.writeBytes=function(s,o,r){o=o||0,r=r||s.length;for(let a=0;a<r;a+=1)t.writeByte(s[a+o])},t.writeString=function(s){for(let o=0;o<s.length;o+=1)t.writeByte(s.charCodeAt(o))},t.toByteArray=function(){return i},t.toString=function(){let s="";s+="[";for(let o=0;o<i.length;o+=1)o>0&&(s+=","),s+=i[o];return s+="]",s},t},Zt=function(){let i=0,t=0,s=0,o="";const r={},a=function(e){o+=String.fromCharCode(n(e&63))},n=function(e){if(e<0)throw"n:"+e;if(e<26)return 65+e;if(e<52)return 97+(e-26);if(e<62)return 48+(e-52);if(e==62)return 43;if(e==63)return 47;throw"n:"+e};return r.writeByte=function(e){for(i=i<<8|e&255,t+=8,s+=1;t>=6;)a(i>>>t-6),t-=6},r.flush=function(){if(t>0&&(a(i<<6-t),i=0,t=0),s%3!=0){const e=3-s%3;for(let c=0;c<e;c+=1)o+="="}},r.toString=function(){return o},r},Jt=function(i){const t=i;let s=0,o=0,r=0;const a={};a.read=function(){for(;r<8;){if(s>=t.length){if(r==0)return-1;throw"unexpected end of file./"+r}const c=t.charAt(s);if(s+=1,c=="=")return r=0,-1;if(c.match(/^\s$/))continue;o=o<<6|n(c.charCodeAt(0)),r+=6}const e=o>>>r-8&255;return r-=8,e};const n=function(e){if(65<=e&&e<=90)return e-65;if(97<=e&&e<=122)return e-97+26;if(48<=e&&e<=57)return e-48+52;if(e==43)return 62;if(e==47)return 63;throw"c:"+e};return a},te=function(i,t){const s=i,o=t,r=new Array(i*t),a={};a.setPixel=function(u,d,l){r[d*s+u]=l},a.write=function(u){u.writeString("GIF87a"),u.writeShort(s),u.writeShort(o),u.writeByte(128),u.writeByte(0),u.writeByte(0),u.writeByte(0),u.writeByte(0),u.writeByte(0),u.writeByte(255),u.writeByte(255),u.writeByte(255),u.writeString(","),u.writeShort(0),u.writeShort(0),u.writeShort(s),u.writeShort(o),u.writeByte(0);const d=2,l=e(d);u.writeByte(d);let p=0;for(;l.length-p>255;)u.writeByte(255),u.writeBytes(l,p,255),p+=255;u.writeByte(l.length-p),u.writeBytes(l,p,l.length-p),u.writeByte(0),u.writeString(";")};const n=function(u){const d=u;let l=0,p=0;const w={};return w.write=function(E,v){if(E>>>v)throw"length over";for(;l+v>=8;)d.writeByte(255&(E<<l|p)),v-=8-l,E>>>=8-l,p=0,l=0;p=E<<l|p,l=l+v},w.flush=function(){l>0&&d.writeByte(p)},w},e=function(u){const d=1<<u,l=(1<<u)+1;let p=u+1;const w=c();for(let B=0;B<d;B+=1)w.add(String.fromCharCode(B));w.add(String.fromCharCode(d)),w.add(String.fromCharCode(l));const E=vt(),v=n(E);v.write(d,p);let b=0,M=String.fromCharCode(r[b]);for(b+=1;b<r.length;){const B=String.fromCharCode(r[b]);b+=1,w.contains(M+B)?M=M+B:(v.write(w.indexOf(M),p),w.size()<4095&&(w.size()==1<<p&&(p+=1),w.add(M+B)),M=B)}return v.write(w.indexOf(M),p),v.write(l,p),v.flush(),E.toByteArray()},c=function(){const u={};let d=0;const l={};return l.add=function(p){if(l.contains(p))throw"dup key:"+p;u[p]=d,d+=1},l.size=function(){return d},l.indexOf=function(p){return u[p]},l.contains=function(p){return typeof u[p]<"u"},l};return a},ee=function(i,t,s){const o=te(i,t);for(let e=0;e<t;e+=1)for(let c=0;c<i;c+=1)o.setPixel(c,e,s(c,e));const r=vt();o.write(r);const a=Zt(),n=r.toByteArray();for(let e=0;e<n.length;e+=1)a.writeByte(n[e]);return a.flush(),"data:image/gif;base64,"+a};X.stringToBytes;const oe="u1ev2ccxmpu98txsr7tpfrzysjqxmcss62vgy687wrp5jjmp3knw8arz9gazxlk0xsglefpat6lpxrvx87rahpvuueahmsp5n7zcqam4l2";function ne(i){return`zcash:${i}`}const tt=6;function ie(i){return{head:i.slice(0,12),tail:i.slice(-12)}}const re=""+new URL("dragon-Nofi07gT.png",import.meta.url).href,lt=2500,ut=1800,se=2e3,et=2,ft=16,ht=24,Q=7,ae=.24,dt=.46,ce=[0,0,0,0],le={u_colorBack:ce,u_colorTint:Wt("#ffffff"),u_repetition:1.2,u_softness:1,u_shiftRed:.1,u_shiftBlue:.1,u_distortion:.05,u_contour:.55,u_angle:70,u_shape:0,u_isImage:!0,u_fit:Dt.contain,u_scale:1,u_rotation:0,u_originX:.5,u_originY:.5,u_offsetX:0,u_offsetY:0,u_worldWidth:0,u_worldHeight:0};let pt=null;function ue(){return pt??=it(re),pt}async function it(i){const t=new Image;return t.src=i,await t.decode(),t}function fe(i,t,s){const o=a=>a<Q,r=a=>a>=s-Q;return o(i)&&o(t)||o(i)&&r(t)||r(i)&&o(t)}function he(i,t,s){const o=X(0,"Q");o.addData(ne(i)),o.make();const r=o.getModuleCount(),a=t*et,n=ft*et,e=(a-n*2)/r,c=B=>n+B*e,u=(ht-ft)*et,d=document.createElement("canvas");d.width=a,d.height=a;const l=d.getContext("2d");l.fillStyle="#fff",l.beginPath(),l.roundRect(0,0,a,a,ht*et),l.fill();const p=Math.round(r*ae)|1,w=(r-p)/2,E=B=>B>=w&&B<w+p;l.globalCompositeOperation="destination-out",l.beginPath();for(let B=0;B<r;B++)for(let U=0;U<r;U++){if(!o.isDark(B,U)||fe(B,U,r)||E(B)&&E(U))continue;const D=c(U)+e/2,A=c(B)+e/2;l.moveTo(D+e*dt,A),l.arc(D,A,e*dt,0,Math.PI*2)}l.fill();const v=(B,U,D,A,z)=>{const h=(Q-D*2)*e;l.globalCompositeOperation=z,l.beginPath(),l.roundRect(c(U+D),c(B+D),h,h,A),l.fill()};for(const[B,U]of[[0,0],[0,r-Q],[r-Q,0]])v(B,U,0,u,"destination-out"),v(B,U,1,u-e,"source-over"),v(B,U,2,Math.max(u-e*2,e*.7),"destination-out");const b=Math.round((p-1)*e),M=Math.round((a-b)/2);return l.globalCompositeOperation="destination-out",l.drawImage(s,M,M,b,b),new Promise(B=>d.toBlob(U=>B(new File([U],"qr.png",{type:"image/png"})),"image/png"))}async function de(i){const{pngBlob:t}=await Nt(i),s=URL.createObjectURL(t),o=await it(s);return URL.revokeObjectURL(s),o}function pe(i){const t=$.c(5),{address:s,size:o}=i,r=j.useRef(null),a=j.useRef(null),n=j.useRef(null);let e,c;t[0]!==s||t[1]!==o?(e=()=>{const d=r.current,l=a.current,p=n.current;if(!d||!l||!p)return;let w=!1,E=null,v=0,b="";return async function(){const U=await he(s,o,await ue()),D=await de(U);return b=URL.createObjectURL(U),await it(b),D}().then(B=>{if(w){URL.revokeObjectURL(b);return}l.style.maskImage=`url(${b})`;const U=mt(),D=U?lt-ut:lt;E=new Tt(p,zt,{...le,u_image:B},void 0,0,D);const A=performance.now(),z=h=>{if(d.dataset.ready="true",!U)return;const m=Math.min((h-A)/se,1);E?.setFrame(D+ut*(1-(1-m)**4)),m<1&&(v=requestAnimationFrame(z))};v=requestAnimationFrame(()=>{v=requestAnimationFrame(z)})}),()=>{w=!0,cancelAnimationFrame(v),E?.dispose(),b&&URL.revokeObjectURL(b),l.style.maskImage="",delete d.dataset.ready}},c=[s,o],t[0]=s,t[1]=o,t[2]=e,t[3]=c):(e=t[2],c=t[3]),j.useEffect(e,c);let u;return t[4]===Symbol.for("react.memo_cache_sentinel")?(u=T.jsxs("span",{ref:r,role:"img","aria-label":"Address QR code",className:"pearl-qr",children:[T.jsx("span",{ref:a,className:"pearl-qr-base"}),T.jsx("span",{ref:n,className:"pearl-qr-finish"})]}),t[4]=u):u=t[4],u}const ge=232;function gt(i){const t=$.c(23),{address:s,initialFace:o}=i,r=s===void 0?oe:s,a=o===void 0?"about":o,[n,e]=j.useState(r?a:"about"),[c]=j.useState(mt),u=n==="support";let d,l;t[0]!==u?(d=()=>{if(!u)return;const z=function(m){m.key==="Escape"&&e("about")};return window.addEventListener("keydown",z),()=>window.removeEventListener("keydown",z)},l=[u],t[0]=u,t[1]=d,t[2]=l):(d=t[1],l=t[2]),j.useEffect(d,l);const p=`about-faces cursor-default px-8 ${c?"":"is-static"}`;let w,E,v;t[3]===Symbol.for("react.memo_cache_sentinel")?(w=T.jsx(_e,{}),E=T.jsx("img",{src:St,alt:"pendrake",draggable:!1,className:"mt-6 h-10 [-webkit-user-drag:none]"}),v=T.jsx("p",{className:"mt-5 text-[15px] leading-snug text-muted-foreground",children:"A Zcash watch-only wallet to track your savings."}),t[3]=w,t[4]=E,t[5]=v):(w=t[3],E=t[4],v=t[5]);let b;t[6]===Symbol.for("react.memo_cache_sentinel")?(b=T.jsxs("p",{className:"mt-8 flex items-center justify-center gap-1.5 text-xs text-muted-foreground",children:["Made with",T.jsx(At,{className:"size-3.5 text-sky-200"}),"by Darío, José and Micaela"]}),t[6]=b):b=t[6];let M;t[7]!==r?(M=r&&T.jsxs("button",{type:"button",className:"about-link mt-4",onClick:()=>e("support"),children:["Support Pendrake",T.jsx(wt,{className:"size-3.5"})]}),t[7]=r,t[8]=M):M=t[8];let B;t[9]!==u||t[10]!==M?(B=T.jsxs("section",{className:"about-face","data-hidden":u,inert:u,children:[w,E,v,b,M]}),t[9]=u,t[10]=M,t[11]=B):B=t[11];let U;t[12]!==r||t[13]!==u?(U=r&&T.jsx(me,{address:r,hidden:!u}),t[12]=r,t[13]=u,t[14]=U):U=t[14];let D;t[15]!==r||t[16]!==u?(D=r&&T.jsx("button",{type:"button",className:"about-back","aria-label":"Back to About","data-hidden":!u,inert:!u,onClick:()=>e("about"),children:T.jsx(yt,{className:"size-4"})}),t[15]=r,t[16]=u,t[17]=D):D=t[17];let A;return t[18]!==B||t[19]!==U||t[20]!==D||t[21]!==p?(A=T.jsxs("div",{className:p,children:[B,U,D]}),t[18]=B,t[19]=U,t[20]=D,t[21]=p,t[22]=A):A=t[22],A}function me(i){const t=$.c(12),{address:s,hidden:o}=i,[r,a]=j.useState(!o);!o&&!r&&a(!0);let n;t[0]===Symbol.for("react.memo_cache_sentinel")?(n=T.jsx("h2",{className:"support-title",children:"Support Pendrake"}),t[0]=n):n=t[0];let e;t[1]!==s||t[2]!==r?(e=r&&T.jsx(pe,{address:s,size:ge}),t[1]=s,t[2]=r,t[3]=e):e=t[3];let c;t[4]!==e?(c=T.jsx("div",{className:"support-qr mt-5",children:e}),t[4]=e,t[5]=c):c=t[5];let u;t[6]!==s?(u=T.jsx(ve,{address:s}),t[6]=s,t[7]=u):u=t[7];let d;return t[8]!==o||t[9]!==c||t[10]!==u?(d=T.jsxs("section",{className:"about-face","data-hidden":o,inert:o,children:[n,c,u]}),t[8]=o,t[9]=c,t[10]=u,t[11]=d):d=t[11],d}function xe(i){const t=$.c(18),{address:s}=i;let o,r,a,n,e,c,u;if(t[0]!==s){const{head:p,tail:w}=ie(s);a="support-address-text",n=T.jsx("span",{className:"support-address-mark",children:p.slice(0,tt)}),e=p.slice(tt),c="…",u=w.slice(0,-tt),o="support-address-mark",r=w.slice(-tt),t[0]=s,t[1]=o,t[2]=r,t[3]=a,t[4]=n,t[5]=e,t[6]=c,t[7]=u}else o=t[1],r=t[2],a=t[3],n=t[4],e=t[5],c=t[6],u=t[7];let d;t[8]!==o||t[9]!==r?(d=T.jsx("span",{className:o,children:r}),t[8]=o,t[9]=r,t[10]=d):d=t[10];let l;return t[11]!==a||t[12]!==n||t[13]!==e||t[14]!==c||t[15]!==u||t[16]!==d?(l=T.jsxs("span",{className:a,children:[n,e,c,u,d]}),t[11]=a,t[12]=n,t[13]=e,t[14]=c,t[15]=u,t[16]=d,t[17]=l):l=t[17],l}function ve(i){const t=$.c(20),{address:s}=i,[o,r]=j.useState(!1),a=j.useRef(0);let n,e;t[0]===Symbol.for("react.memo_cache_sentinel")?(n=()=>()=>window.clearTimeout(a.current),e=[],t[0]=n,t[1]=e):(n=t[0],e=t[1]),j.useEffect(n,e);let c;t[2]!==s?(c=()=>{navigator.clipboard?.writeText(s),r(!0),window.clearTimeout(a.current),a.current=window.setTimeout(()=>r(!1),1400)},t[2]=s,t[3]=c):c=t[3];const u=!o;let d;t[4]!==s?(d=T.jsx(xe,{address:s}),t[4]=s,t[5]=d):d=t[5];let l;t[6]===Symbol.for("react.memo_cache_sentinel")?(l=T.jsx(Rt,{className:"size-3.5"}),t[6]=l):l=t[6];let p;t[7]!==u||t[8]!==d?(p=T.jsxs("span",{className:"support-address-state","data-shown":u,children:[d,l]}),t[7]=u,t[8]=d,t[9]=p):p=t[9];let w,E;t[10]===Symbol.for("react.memo_cache_sentinel")?(w=T.jsx("span",{children:"Copied"}),E=T.jsx(Bt,{className:"size-3.5 text-emerald-400"}),t[10]=w,t[11]=E):(w=t[10],E=t[11]);let v;t[12]!==o?(v=T.jsxs("span",{className:"support-address-state","data-shown":o,children:[w,E]}),t[12]=o,t[13]=v):v=t[13];let b;return t[14]!==s||t[15]!==o||t[16]!==v||t[17]!==c||t[18]!==p?(b=T.jsxs("button",{type:"button",className:"support-address mt-4","data-copied":o,title:s,onClick:c,children:[p,v]}),t[14]=s,t[15]=o,t[16]=v,t[17]=c,t[18]=p,t[19]=b):b=t[19],b}function _e(){const i=$.c(2);let t;i[0]===Symbol.for("react.memo_cache_sentinel")?(t={background:"linear-gradient(135deg, rgba(255,255,255,0.7), rgba(255,255,255,0) 38%, rgba(255,255,255,0) 62%, rgba(255,255,255,0.45))",maskImage:`url(${Y}), url(${Y})`,maskSize:"100% 100%, calc(100% - 2px) calc(100% - 2px)",maskPosition:"center, center",maskRepeat:"no-repeat, no-repeat",maskComposite:"exclude",WebkitMaskImage:`url(${Y}), url(${Y})`,WebkitMaskSize:"100% 100%, calc(100% - 2px) calc(100% - 2px)",WebkitMaskPosition:"center, center",WebkitMaskRepeat:"no-repeat, no-repeat",WebkitMaskComposite:"xor"},i[0]=t):t=i[0];const s=t;let o;return i[1]===Symbol.for("react.memo_cache_sentinel")?(o=T.jsxs("div",{className:"relative size-20",children:[T.jsx("img",{src:Y,alt:"",draggable:!1,className:"size-20 [-webkit-user-drag:none]"}),T.jsx("span",{"aria-hidden":!0,className:"absolute inset-0",style:s})]}),i[1]=o):o=i[1],o}const _t="u1"+Array.from({length:210},(i,t)=>"qpzry9x8gf2tvdw0s3jn54khce6mua7l"[(t*7+3)%32]).join(""),Te={component:gt,render:i=>T.jsx("div",{className:"mx-auto flex h-114 w-100 items-center rounded-2xl border border-border bg-ink",children:T.jsx(gt,{...i})})},Ce={args:{address:""}},Ie={args:{address:_t}},Me={args:{address:_t,initialFace:"support"}},ke=["Default","WithSupport","Support"];export{Ce as Default,Me as Support,Ie as WithSupport,ke as __namedExportsOrder,Te as default};
