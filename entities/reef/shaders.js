// The low-resolution pass stores display-space ink in RGB and perceptual
// luminance in alpha. Blending and output colour transforms are disabled here.
export const surfaceVertex = `
  #ifdef KELP
    attribute vec2 kelpWave;
    attribute vec3 kelpLight;
    uniform float kelpNight;
    varying float sparkle;
  #endif
  #ifdef CORAL
    attribute float coralKind;
    varying float coralRow;
  #endif
  uniform vec3 rockTint;
  uniform float time;
  varying vec3 worldPoint;
  varying vec3 worldNormal;
  varying vec3 mineral;
  varying float eyeDepth;
  #ifdef GRASS
    varying float bladeSlope;
  #endif
  void main() {
    vec4 p = vec4(position, 1.0);
    vec3 n = normal;
    mineral = vec3(0.75,0.65,0.45);
    #ifdef KELP
      p.xz += vec2(1.0,.32)*kelpWave.x*sin(time*2.8559933+kelpWave.y);
      mineral=color;
      sparkle=kelpNight>kelpLight.x ? .69-.31*cos(time*kelpLight.y+kelpLight.z) : 0.;
    #endif
    #ifdef CORAL
      mineral = color;
      coralRow = coralKind;
    #endif
    #ifdef USE_INSTANCING
      p = instanceMatrix * p;
      n = transpose(inverse(mat3(instanceMatrix))) * n;
      #ifdef GRASS
        vec3 tangent = mat3(viewMatrix*modelMatrix*instanceMatrix)*vec3(2.0*uv.y+.5655*cos(6.2832*uv.y),1.0,0.0);
        bladeSlope = tangent.x/max(.05,abs(tangent.y));
        vec3 root = instanceMatrix[3].xyz;
        float current = time*1.15 + root.x*.53 + root.z*.32 - uv.y*1.4;
        p.xz += vec2(.27,.11)*sin(current)*uv.y*uv.y;
        mineral = instanceColor*mix(.52,1.18,uv.y);
      #else
        mineral = instanceColor*rockTint;
      #endif
    #endif
    worldPoint = (modelMatrix*p).xyz;
    worldNormal = mat3(modelMatrix)*n;
    vec4 eye = viewMatrix*vec4(worldPoint,1.0);
    eyeDepth = -eye.z;
    gl_Position = projectionMatrix*eye;
  }
`;

export const surfaceFragment = `
  #ifdef KELP
    uniform vec3 kelpGlowColor;
    varying float sparkle;
  #endif
  #ifdef CORAL
    varying float coralRow;
  #endif
  uniform bool encodeDepth;
  uniform sampler2D heights;
  uniform vec4 fieldUV;
  uniform vec2 heightScale;
  uniform vec3 sunDir;
  uniform vec2 depthRange;
  uniform float fogStrength;
  uniform float nightAmbient;
  uniform float detailStrength;
  uniform float sunlight;
  uniform float time;
  varying vec3 worldPoint;
  varying vec3 worldNormal;
  varying vec3 mineral;
  varying float eyeDepth;
  #ifdef GRASS
    varying float bladeSlope;
  #endif

  #if defined(SAND) || defined(ROCK)
  uniform sampler2D fishShadowMap;
  uniform vec4 shadowGrid;
  uniform float shadowSlope;
  uniform float shadowTileSize;
  vec4 shadowEntry(int index) {
    int width = textureSize(fishShadowMap,0).x;
    return texelFetch(fishShadowMap,ivec2(index % width,index / width),0);
  }
  float fishShade(vec3 p) {
    if (shadowGrid.z == 0.0) return 1.0;
    vec2 q = p.xz - vec2(shadowSlope*p.y,0.0);
    vec2 tile = floor((q-shadowGrid.xy)/shadowTileSize);
    if (any(lessThan(tile,vec2(0))) || any(greaterThanEqual(tile,shadowGrid.zw))) return 1.0;
    vec2 bin = shadowEntry(int(tile.y*shadowGrid.z+tile.x)).xy;
    float darkness = 0.0;
    for (int j=0; j<int(bin.y); j++) {
      int index = int(bin.x)+2*j;
      vec3 caster = shadowEntry(index).xyz;
      float gap = caster.z-p.y;
      if (gap < 0.0) continue;
      vec2 delta = q-caster.xy;
      vec4 axes = shadowEntry(index+1);
      vec2 uv = vec2(dot(delta,axes.xy),dot(delta,axes.zw));
      darkness = max(darkness,(1.0-smoothstep(0.6,1.0,dot(uv,uv)))/(1.0+0.42*gap));
    }
    return 1.0-darkness*(0.12+0.52*sunlight);
  }
  #endif
  float heightAt(vec2 pos) {
    return heightScale.x + heightScale.y*texture2D(heights,pos*fieldUV.xy+fieldUV.zw).r;
  }
  float visibility(vec3 p) {
    vec2 direction = normalize(sunDir.xz);
    float tangent = sunDir.y/length(sunDir.xz);
    float horizon = -1.0;
    for (int i=1; i<=16; i++) {
      float d = 0.12*float(i) + 0.030*float(i*i);
      float obstacle = heightAt(p.xz + direction*d);
      horizon = max(horizon,(obstacle-p.y-0.045)/d);
    }
    return 1.0-smoothstep(tangent-0.04,tangent+0.04,horizon);
  }
  float ambientVisibility(vec3 p) {
    float obstruction = 0.0;
    for (int i=0; i<8; i++) {
      float a = float(i)*0.78539816;
      vec2 dir = vec2(cos(a),sin(a));
      float horizon = max((heightAt(p.xz+dir*0.42)-p.y)/0.42,
                          (heightAt(p.xz+dir*1.25)-p.y)/1.25);
      horizon = max(horizon,(heightAt(p.xz+dir*3.0)-p.y)/3.0);
      horizon = max(0.0,horizon);
      obstruction += horizon*inversesqrt(1.0+horizon*horizon);
    }
    return 1.0-obstruction/8.0;
  }
  void main() {
    if (encodeDepth) {
      float packedDepth = floor(gl_FragCoord.z*65535.0+0.5);
      gl_FragColor = vec4(floor(packedDepth/256.0)/255.0,mod(packedDepth,256.0)/255.0,0.0,1.0);
      return;
    }
    vec3 p = worldPoint;
    vec3 n = normalize(worldNormal);
    vec3 receiver = p;
    #ifdef ROCK
      receiver.y = max(p.y,heightAt(p.xz));
    #endif
    float farSide = smoothstep(depthRange.x,depthRange.y,eyeDepth);
    float sky = ambientVisibility(receiver);
    float direct = max(0.0,dot(n,sunDir))*visibility(receiver);
    #ifdef GRASS
      direct = (.24+.70*abs(dot(n,sunDir)))*visibility(receiver);
    #endif
    // Project a moving interference pattern along the light ray. Relief bends
    // the pattern and the horizon test removes it inside terrain shadows.
    vec2 q = p.xz - p.y*sunDir.xz/sunDir.y;
    float waves = sin(1.8*q.x + 0.8*q.y + time*0.27 + 0.72*sin(q.y-time*0.12))
                + sin(1.9*q.y - 0.52*q.x - time*0.21);
    float caustic = pow(max(0.0,1.0-abs(waves)),5.0);
    float detail = detailStrength*(1.0-fogStrength*farSide);
    vec3 ambient = mix(vec3(0.48,0.84,1.32),vec3(0.65,0.92,1.06),sunlight)
                 * (nightAmbient + 0.10*sunlight)*sky;
    vec3 beam = mix(vec3(0.30,0.48,0.66),vec3(2.15,1.92,1.56),sunlight)
              * direct*(1.0+detail*sunlight*caustic);
    vec3 lit = mineral*(ambient + beam);
    #ifdef KELP
      lit+=.19*mineral+sparkle*kelpGlowColor;
    #endif
    #ifdef CORAL
      // Scattered underwater light keeps the warm branching silhouette legible.
      lit += mineral*mix(0.10,0.34,sunlight);
    #endif
    vec3 water = mix(vec3(0.028,0.055,0.077),vec3(0.084,0.135,0.156),sunlight);
    float litLuma = dot(lit,vec3(0.2126,0.7152,0.0722));
    lit = mix(lit,vec3(litLuma),0.52*farSide);
    vec3 fogged = mix(lit,water,fogStrength*farSide);
    // Night adaptation is a display exposure after lighting and fog.
    vec3 exposed = fogged*mix(1.85,1.0,sunlight);
    vec3 ink = sqrt(clamp(exposed,0.0,1.0));
    #ifdef ROCK
      // Rock ink is sampled once per character. Integrate across its footprint
      // so a small fish can shade a cell even when it misses the cell centre.
      if (shadowGrid.z > 0.0) {
        vec3 dx = dFdx(p)/3.0, dy = dFdy(p)/3.0;
        float shade = 0.0;
        for (int j=-1; j<=1; j++) for (int i=-1; i<=1; i++)
          shade += fishShade(p+float(i)*dx+float(j)*dy);
        ink *= shade/9.0;
      }
    #elif defined(SAND)
      ink *= fishShade(p);
    #endif
    float luminance = sqrt(dot(exposed,vec3(0.2126,0.7152,0.0722)));
    float density = smoothstep(0.10,0.98,luminance);
    #ifdef SAND
      vec3 sand = ink*(0.33 + 0.50*density);
      gl_FragColor = vec4(floor(sand*63.0+0.5)/63.0,1.0);
      return;
    #endif
    float kind = 0.0;
    #ifdef GRASS
      kind = abs(bladeSlope)<0.22 ? 1.0 : (bladeSlope>0.0 ? 2.0 : 3.0);
    #endif
    #ifdef CORAL
      kind = floor(coralRow+0.5);
    #endif
    #ifdef KELP
      kind=sparkle>0.0 ? 9.0 : 8.0;
    #endif
    gl_FragColor = vec4(ink,(kind*25.0+floor(density*24.0+0.5))/255.0);
  }
`;

export const screenVertex = `
  varying vec2 screenUV;
  void main() {
    screenUV = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const asciiFragment = `
  uniform sampler2D field;
  uniform sampler2D sandField;
  uniform vec2 sandUVScale;
  uniform float sandOpacity;
  uniform bool hasDecor;
  uniform sampler2D atlas;
  uniform vec2 cells;
  uniform float glyphCount;
  uniform float sunlight;
  uniform float time;
  varying vec2 screenUV;
  float hash(vec2 p) {
    return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);
  }
  void main() {
    vec2 sandUV = vec2(screenUV.x,1.0-screenUV.y)*sandUVScale;
    vec3 sand = texture2D(sandField,vec2(sandUV.x,1.0-sandUV.y)).rgb;
    vec4 bed = vec4(sand*sandOpacity,sandOpacity);
    if (!hasDecor) { gl_FragColor = bed; return; }
    vec2 cell = screenUV*cells, index = floor(cell);
    vec4 surface = texture2D(field,(index+0.5)/cells);
    if (surface.a == 1.0) { gl_FragColor = bed; return; }
    float code = floor(surface.a*255.0+0.5), kind = floor(code/25.0);
    float density = mod(code,25.0)/24.0;
    float glyph = min(glyphCount-1.0,floor(density*glyphCount));
    float seed = hash(index);
    // Occasional alternate shapes within the same luminance band.
    float alternate = seed < 0.025 ? step(0.5,hash(index+floor(time*0.65+seed*31.0))) : 0.0;
    float row = kind>0.0 ? kind+1.0 : alternate;
    vec2 uv = vec2((glyph+fract(cell.x))/glyphCount,(row+fract(cell.y))/11.0);
    float stroke = texture2D(atlas,uv).a;
    float wash = 0.13 + 0.25*density + 0.075*(1.0-sunlight);
    float coverage = mix(wash,1.0,stroke);
    gl_FragColor = vec4(surface.rgb*coverage,coverage) + bed*(1.0-coverage);
  }
`;
