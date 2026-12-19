import * as THREE from "three";
import { isLandCoordinate } from "../worldLandMask";

export interface ThreeEarthController {
  setPaused(paused: boolean): void;
  addDragDelta(deltaX: number, deltaY: number): void;
  setDragging(active: boolean): void;
  setHoverOffset(nx: number, ny: number): void;
  resize(): void;
  dispose(): void;
}

interface HubSpec {
  readonly id: string;
  readonly name: string;
  readonly lat: number;
  readonly lon: number;
}

const GLOBE_RADIUS = 1.0;
const FIBONACCI_SAMPLES = 6400;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const BASE_ROT_Y = -0.52;
const BASE_ROT_X = 0.24;
const AUTO_ROT_RAD_PER_SEC = 0.14;
const MIN_PITCH = -0.52;
const MAX_PITCH = 0.58;

const GLOBAL_HUBS: readonly HubSpec[] = [
  { id: "sf", name: "San Francisco", lat: 37.7749, lon: -122.4194 },
  { id: "nyc", name: "New York", lat: 40.7128, lon: -74.006 },
  { id: "gru", name: "Sao Paulo", lat: -23.5505, lon: -46.6333 },
  { id: "lhr", name: "London", lat: 51.5074, lon: -0.1278 },
  { id: "ber", name: "Berlin", lat: 52.52, lon: 13.405 },
  { id: "waw", name: "Warsaw", lat: 52.2297, lon: 21.0122 },
  { id: "los", name: "Lagos", lat: 6.5244, lon: 3.3792 },
  { id: "blr", name: "Bengaluru", lat: 12.9716, lon: 77.5946 },
  { id: "sgn", name: "Ho Chi Minh City", lat: 10.8231, lon: 106.6297 },
  { id: "sin", name: "Singapore", lat: 1.3521, lon: 103.8198 },
  { id: "tyo", name: "Tokyo", lat: 35.6762, lon: 139.6503 },
  { id: "syd", name: "Sydney", lat: -33.8688, lon: 151.2093 }
] as const;

const ARC_PAIRS: readonly (readonly [string, string, number, number])[] = [
  ["sf", "lhr", 0.24, 0.28],
  ["nyc", "ber", 0.2, 0.34],
  ["gru", "lhr", 0.26, 0.25],
  ["ber", "blr", 0.22, 0.31],
  ["blr", "sgn", 0.14, 0.42],
  ["sgn", "tyo", 0.17, 0.37],
  ["sin", "syd", 0.21, 0.29]
] as const;

function latLonToVector3(latDeg: number, lonDeg: number, radius = GLOBE_RADIUS): THREE.Vector3 {
  const latRad = (latDeg * Math.PI) / 180;
  const lonRad = (lonDeg * Math.PI) / 180;
  const cosLat = Math.cos(latRad);
  return new THREE.Vector3(
    radius * cosLat * Math.sin(lonRad),
    radius * Math.sin(latRad),
    radius * cosLat * Math.cos(lonRad)
  );
}

const PLANET_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormalWorld;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;

  void main() {
    vLocalPos = normalize(position);
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vNormalWorld = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - worldPos.xyz);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const PLANET_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  varying vec3 vNormalWorld;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;

  void main() {
    vec3 N = normalize(vNormalWorld);
    vec3 V = normalize(vViewDir);
    vec3 L = normalize(vec3(-0.55, 0.58, 0.78));
    vec3 H = normalize(L + V);

    float ndotl = dot(N, L);
    float diffuse = smoothstep(-0.35, 0.95, ndotl);
    float spec = pow(max(dot(N, H), 0.0), 34.0) * 0.28;
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.8);

    // Botanical obsidian deep sea to sunlit emerald gradient
    vec3 deepAbyss = vec3(0.028, 0.092, 0.068);
    vec3 midEmerald = vec3(0.056, 0.195, 0.138);
    vec3 sunlitJade = vec3(0.095, 0.305, 0.205);

    vec3 baseCol = mix(deepAbyss, midEmerald, diffuse);
    baseCol = mix(baseCol, sunlitJade, pow(max(ndotl, 0.0), 2.1) * 0.62);

    // Subtle latitude scanline shimmer
    float scan = sin(vLocalPos.y * 28.0 - uTime * 1.4) * 0.5 + 0.5;
    baseCol += vec3(0.04, 0.12, 0.07) * scan * 0.12 * diffuse;

    // Luminous emerald-to-electric-lime Fresnel horizon scattering
    vec3 emeraldRim = vec3(0.133, 0.773, 0.369);
    vec3 electricLime = vec3(0.745, 0.976, 0.275);
    vec3 rimCol = mix(emeraldRim, electricLime, smoothstep(0.32, 0.95, fresnel));

    vec3 color = baseCol + rimCol * fresnel * 0.85 + vec3(0.84, 0.99, 0.72) * spec;
    gl_FragColor = vec4(color, 0.98);
  }
`;

const HALO_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormalWorld;
  varying vec3 vViewDir;

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vNormalWorld = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - worldPos.xyz);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const HALO_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vNormalWorld;
  varying vec3 vViewDir;

  void main() {
    // On a BackSide outer atmosphere sphere, dot(N, V) is 0 at the outer silhouette
    // and -1 behind the planet core, so clamping -dot(N, V) feathers opacity cleanly to 0 at the edge.
    float rim = clamp(-dot(normalize(vNormalWorld), normalize(vViewDir)), 0.0, 1.0);
    float atmosphere = pow(smoothstep(0.04, 0.78, rim), 2.5);
    vec3 outerEmerald = vec3(0.082, 0.502, 0.239);
    vec3 innerLime = vec3(0.745, 0.976, 0.275);
    vec3 glow = mix(outerEmerald, innerLime, smoothstep(0.2, 0.85, rim));
    gl_FragColor = vec4(glow, atmosphere * 0.44);
  }
`;

const LAND_POINTS_VERTEX_SHADER = /* glsl */ `
  attribute float aSeed;
  uniform float uTime;
  uniform float uPixelRatio;
  varying float vFront;
  varying float vLight;
  varying float vShimmer;

  void main() {
    vec3 localNormal = normalize(position);
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vec3 worldNormal = normalize(mat3(modelMatrix) * localNormal);
    vec3 viewDir = normalize(cameraPosition - worldPos.xyz);
    vec3 lightDir = normalize(vec3(-0.55, 0.58, 0.78));

    vFront = dot(worldNormal, viewDir);
    vLight = clamp(dot(worldNormal, lightDir) * 0.5 + 0.5, 0.0, 1.0);
    vShimmer = 0.5 + 0.5 * sin(uTime * 1.9 + aSeed * 18.84 + localNormal.y * 5.0);

    vec4 mvPosition = viewMatrix * worldPos;
    gl_Position = projectionMatrix * mvPosition;
    float baseSize = mix(4.2, 7.6, smoothstep(-0.05, 0.85, vFront));
    gl_PointSize = baseSize * uPixelRatio * (2.65 / max(1.2, -mvPosition.z));
  }
`;

const LAND_POINTS_FRAGMENT_SHADER = /* glsl */ `
  varying float vFront;
  varying float vLight;
  varying float vShimmer;

  void main() {
    if (vFront < -0.14) discard;
    vec2 centered = gl_PointCoord - vec2(0.5);
    float dist = length(centered);
    if (dist > 0.5) discard;

    float core = 1.0 - smoothstep(0.18, 0.48, dist);
    float frontAlpha = smoothstep(-0.14, 0.26, vFront);

    vec3 deepMint = vec3(0.24, 0.76, 0.48);
    vec3 brightMint = vec3(0.54, 0.94, 0.68);
    vec3 electricLime = vec3(0.75, 0.98, 0.28);

    vec3 col = mix(deepMint, brightMint, vLight * 0.75);
    col = mix(col, electricLime, smoothstep(0.68, 1.0, vShimmer) * 0.58 * vLight);

    float alpha = core * frontAlpha * mix(0.45, 0.96, vLight);
    gl_FragColor = vec4(col, alpha);
  }
`;

const ARC_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalWorld;
  varying vec3 vViewDir;

  void main() {
    vUv = uv;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vNormalWorld = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - worldPos.xyz);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const ARC_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uSpeed;
  uniform float uPhase;
  varying vec2 vUv;

  void main() {
    float head = fract(uTime * uSpeed + uPhase);
    float dist = fract(head - vUv.x);
    // Comet trail behind the racing photon head
    float comet = exp(-dist * 9.5) * smoothstep(0.0, 0.04, 1.0 - dist);
    float pulseHead = smoothstep(0.06, 0.0, min(dist, 1.0 - dist));

    // Soft end fade at hub anchors
    float edgeMask = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);

    vec3 railColor = vec3(0.16, 0.72, 0.42);
    vec3 cometColor = vec3(0.76, 0.99, 0.30);
    vec3 hotCore = vec3(0.95, 1.0, 0.78);

    vec3 color = mix(railColor, cometColor, clamp(comet * 1.2, 0.0, 1.0));
    color = mix(color, hotCore, pulseHead * 0.85);

    float alpha = (0.24 + comet * 0.78 + pulseHead * 0.4) * edgeMask;
    gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.96));
  }
`;

const ORBIT_RING_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const ORBIT_RING_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uDirection;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  varying vec2 vUv;

  void main() {
    float wave1 = sin((vUv.x * 6.28318 * 2.0) - uTime * 1.15 * uDirection) * 0.5 + 0.5;
    float wave2 = pow(sin((vUv.x * 6.28318 * 1.0) + uTime * 0.55 * uDirection) * 0.5 + 0.5, 4.0);
    vec3 col = mix(uColorA, uColorB, clamp(wave1 * 0.55 + wave2 * 0.7, 0.0, 1.0));
    float alpha = 0.14 + wave1 * 0.18 + wave2 * 0.42;
    gl_FragColor = vec4(col, alpha);
  }
`;

const BOKEH_VERTEX_SHADER = /* glsl */ `
  attribute float aScale;
  attribute float aSeed;
  uniform float uTime;
  uniform float uPixelRatio;
  varying float vAlpha;
  varying float vTone;

  void main() {
    vec3 pos = position;
    pos.y += sin(uTime * 0.65 + aSeed * 12.0) * 0.04;
    pos.x += cos(uTime * 0.48 + aSeed * 9.0) * 0.03;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = aScale * uPixelRatio * (3.1 / max(1.4, -mvPosition.z));
    vAlpha = 0.25 + 0.35 * (0.5 + 0.5 * sin(uTime * 1.3 + aSeed * 20.0));
    vTone = fract(aSeed * 3.7);
  }
`;

const BOKEH_FRAGMENT_SHADER = /* glsl */ `
  varying float vAlpha;
  varying float vTone;

  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float soft = pow(1.0 - d * 2.0, 2.0);
    vec3 emerald = vec3(0.11, 0.64, 0.34);
    vec3 lime = vec3(0.68, 0.94, 0.24);
    vec3 col = mix(emerald, lime, vTone);
    gl_FragColor = vec4(col, soft * vAlpha);
  }
`;

function buildLandmassGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const seeds: number[] = [];

  for (let i = 0; i < FIBONACCI_SAMPLES; i++) {
    const y = 1 - ((i + 0.5) / FIBONACCI_SAMPLES) * 2;
    const latDeg = (Math.asin(y) * 180) / Math.PI;
    const rawLon = (GOLDEN_ANGLE * i * 180) / Math.PI;
    const lonDeg = ((((rawLon + 180) % 360) + 360) % 360) - 180;
    if (isLandCoordinate(latDeg, lonDeg)) {
      const v = latLonToVector3(latDeg, lonDeg, GLOBE_RADIUS * 1.007);
      positions.push(v.x, v.y, v.z);
      seeds.push((i * 0.6180339887) % 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("aSeed", new THREE.Float32BufferAttribute(seeds, 1));
  return geometry;
}

function buildGraticuleGeometry(): THREE.BufferGeometry {
  const verts: number[] = [];
  const r = GLOBE_RADIUS * 1.003;

  for (const lat of [-60, -30, 0, 30, 60]) {
    for (let lon = -180; lon < 180; lon += 8) {
      const a = latLonToVector3(lat, lon, r);
      const b = latLonToVector3(lat, lon + 8, r);
      verts.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
  }

  for (let lon = -180; lon < 180; lon += 30) {
    for (let lat = -84; lat < 84; lat += 8) {
      const a = latLonToVector3(lat, lon, r);
      const b = latLonToVector3(lat + 8, lon, r);
      verts.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  return geometry;
}

function buildGreatCircleCurve(from: THREE.Vector3, to: THREE.Vector3, apexHeight: number): THREE.CatmullRomCurve3 {
  const a = from.clone().normalize();
  const b = to.clone().normalize();
  const dot = THREE.MathUtils.clamp(a.dot(b), -1, 1);
  const omega = Math.acos(dot);
  const sinOmega = Math.sin(omega);
  const points: THREE.Vector3[] = [];
  const segments = 32;

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    let pt: THREE.Vector3;
    if (sinOmega < 1e-4) {
      pt = a.clone().lerp(b, t).normalize();
    } else {
      const k0 = Math.sin((1 - t) * omega) / sinOmega;
      const k1 = Math.sin(t * omega) / sinOmega;
      pt = new THREE.Vector3(a.x * k0 + b.x * k1, a.y * k0 + b.y * k1, a.z * k0 + b.z * k1).normalize();
    }
    const altitude = GLOBE_RADIUS * (1.008 + apexHeight * Math.sin(Math.PI * t));
    points.push(pt.multiplyScalar(altitude));
  }

  return new THREE.CatmullRomCurve3(points);
}

function buildBokehGeometry(count = 110): THREE.BufferGeometry {
  const positions = new Float32Array(count * 3);
  const scales = new Float32Array(count);
  const seeds = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    // Deterministic Halton-like distribution so renders are crisp and jitter-free
    const u = ((i * 0.754877666) % 1) * 2 - 1;
    const theta = i * GOLDEN_ANGLE * 3.1;
    const radius = 1.24 + ((i * 0.381966) % 1) * 0.44;
    const radial = Math.sqrt(Math.max(0, 1 - u * u));
    positions[i * 3] = radius * radial * Math.cos(theta);
    positions[i * 3 + 1] = radius * u * 0.85;
    positions[i * 3 + 2] = radius * radial * Math.sin(theta);
    scales[i] = 4.5 + ((i * 0.56984) % 1) * 6.5;
    seeds[i] = (i * 0.41421356) % 1;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("aScale", new THREE.BufferAttribute(scales, 1));
  geo.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
  return geo;
}

export function mountThreeEarthScene(
  canvas: HTMLCanvasElement,
  initialPaused: boolean
): ThreeEarthController | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: "high-performance",
      premultipliedAlpha: true
    });
  } catch {
    return null;
  }

  const gl = renderer.getContext();
  if (!gl) {
    renderer.dispose();
    return null;
  }

  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 24);
  camera.position.set(0, 0.08, 4.18);

  // Track disposables cleanly
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // Root tilt / parallax assembly
  const stageGroup = new THREE.Group();
  scene.add(stageGroup);

  const globeGroup = new THREE.Group();
  globeGroup.rotation.y = BASE_ROT_Y;
  globeGroup.rotation.x = BASE_ROT_X;
  stageGroup.add(globeGroup);

  // 1. Botanical Obsidian & Emerald Core Sphere
  const planetUniforms = { uTime: { value: 0 } };
  const planetGeo = trackGeo(new THREE.SphereGeometry(GLOBE_RADIUS, 64, 64));
  const planetMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: planetUniforms,
      vertexShader: PLANET_VERTEX_SHADER,
      fragmentShader: PLANET_FRAGMENT_SHADER,
      transparent: true
    })
  );
  globeGroup.add(new THREE.Mesh(planetGeo, planetMat));

  // 2. Outer Volumetric Atmospheric Halo
  const haloGeo = trackGeo(new THREE.SphereGeometry(GLOBE_RADIUS * 1.18, 48, 48));
  const haloMat = trackMat(
    new THREE.ShaderMaterial({
      vertexShader: HALO_VERTEX_SHADER,
      fragmentShader: HALO_FRAGMENT_SHADER,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false
    })
  );
  stageGroup.add(new THREE.Mesh(haloGeo, haloMat));

  // 3. Geodesic Graticule Lines
  const graticuleGeo = trackGeo(buildGraticuleGeometry());
  const graticuleMat = trackMat(
    new THREE.LineBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.14
    })
  );
  globeGroup.add(new THREE.LineSegments(graticuleGeo, graticuleMat));

  // 4. GPU Landmass Constellation Points
  const landUniforms = {
    uTime: { value: 0 },
    uPixelRatio: { value: 1 }
  };
  const landGeo = trackGeo(buildLandmassGeometry());
  const landMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: landUniforms,
      vertexShader: LAND_POINTS_VERTEX_SHADER,
      fragmentShader: LAND_POINTS_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false
    })
  );
  globeGroup.add(new THREE.Points(landGeo, landMat));

  // 5. 12 Global Android Tester Hub Beacons + Radar Ripples + Light Spires
  const hubById = new Map<string, THREE.Vector3>();
  const hubCoreGeo = trackGeo(new THREE.SphereGeometry(0.017, 12, 12));
  const hubCoreMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xbef946 })
  );
  const hubSpireGeo = trackGeo(new THREE.CylinderGeometry(0.0022, 0.006, 0.075, 8));
  const hubSpireMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xbef946,
      transparent: true,
      opacity: 0.75
    })
  );
  const rippleGeo = trackGeo(new THREE.RingGeometry(0.022, 0.032, 24));
  const upAxis = new THREE.Vector3(0, 1, 0);
  const zAxis = new THREE.Vector3(0, 0, 1);

  interface AnimatedRipple {
    mesh: THREE.Mesh;
    material: THREE.MeshBasicMaterial;
    phase: number;
  }
  const ripples: AnimatedRipple[] = [];

  GLOBAL_HUBS.forEach((hub, idx) => {
    const pos = latLonToVector3(hub.lat, hub.lon, GLOBE_RADIUS * 1.009);
    hubById.set(hub.id, pos);
    const normal = pos.clone().normalize();

    const core = new THREE.Mesh(hubCoreGeo, hubCoreMat);
    core.position.copy(pos);
    globeGroup.add(core);

    const spire = new THREE.Mesh(hubSpireGeo, hubSpireMat);
    spire.position.copy(normal.clone().multiplyScalar(GLOBE_RADIUS * 1.042));
    spire.quaternion.setFromUnitVectors(upAxis, normal);
    globeGroup.add(spire);

    const rippleMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xbef946,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        depthWrite: false
      })
    );
    const ripple = new THREE.Mesh(rippleGeo, rippleMat);
    ripple.position.copy(normal.clone().multiplyScalar(GLOBE_RADIUS * 1.012));
    ripple.quaternion.setFromUnitVectors(zAxis, normal);
    globeGroup.add(ripple);
    ripples.push({ mesh: ripple, material: rippleMat, phase: idx * 0.37 });
  });

  // 6. 7 Elevated 3D Great-Circle Photon-Pulse Arcs
  const arcUniformsList: Array<{ uTime: { value: number } }> = [];
  ARC_PAIRS.forEach(([fromId, toId, apex, speed], idx) => {
    const fromVec = hubById.get(fromId);
    const toVec = hubById.get(toId);
    if (!fromVec || !toVec) return;

    const curve = buildGreatCircleCurve(fromVec, toVec, apex);
    const tubeGeo = trackGeo(new THREE.TubeGeometry(curve, 44, 0.0055, 6, false));
    const arcUniforms = {
      uTime: { value: 0 },
      uSpeed: { value: speed },
      uPhase: { value: idx * 0.19 }
    };
    arcUniformsList.push(arcUniforms);

    const tubeMat = trackMat(
      new THREE.ShaderMaterial({
        uniforms: arcUniforms,
        vertexShader: ARC_VERTEX_SHADER,
        fragmentShader: ARC_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    globeGroup.add(new THREE.Mesh(tubeGeo, tubeMat));
  });

  // 7. Dual Tilted Orbital Verification Rings + 4 Orbiting QA Satellites
  const orbitRing1Group = new THREE.Group();
  orbitRing1Group.rotation.set(Math.PI * 0.36, 0.2, 0.36);
  stageGroup.add(orbitRing1Group);

  const ring1Uniforms = {
    uTime: { value: 0 },
    uDirection: { value: 1.0 },
    uColorA: { value: new THREE.Color(0x16a34a) },
    uColorB: { value: new THREE.Color(0xbef946) }
  };
  const ring1Geo = trackGeo(new THREE.TorusGeometry(1.23, 0.005, 8, 128));
  const ring1Mat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: ring1Uniforms,
      vertexShader: ORBIT_RING_VERTEX_SHADER,
      fragmentShader: ORBIT_RING_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false
    })
  );
  orbitRing1Group.add(new THREE.Mesh(ring1Geo, ring1Mat));

  const satGeo = trackGeo(new THREE.SphereGeometry(0.022, 12, 12));
  const satGlowGeo = trackGeo(new THREE.SphereGeometry(0.044, 12, 12));
  const satMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xbef946 }));
  const satGlowMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0.34,
      depthWrite: false
    })
  );

  const sat1A = new THREE.Group();
  sat1A.add(new THREE.Mesh(satGeo, satMat), new THREE.Mesh(satGlowGeo, satGlowMat));
  const sat1B = new THREE.Group();
  sat1B.add(new THREE.Mesh(satGeo, satMat), new THREE.Mesh(satGlowGeo, satGlowMat));
  orbitRing1Group.add(sat1A, sat1B);

  const orbitRing2Group = new THREE.Group();
  orbitRing2Group.rotation.set(-Math.PI * 0.32, -0.35, -0.44);
  stageGroup.add(orbitRing2Group);

  const ring2Uniforms = {
    uTime: { value: 0 },
    uDirection: { value: -1.0 },
    uColorA: { value: new THREE.Color(0x0f766e) },
    uColorB: { value: new THREE.Color(0x86efac) }
  };
  const ring2Geo = trackGeo(new THREE.TorusGeometry(1.34, 0.0038, 8, 128));
  const ring2Mat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: ring2Uniforms,
      vertexShader: ORBIT_RING_VERTEX_SHADER,
      fragmentShader: ORBIT_RING_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false
    })
  );
  orbitRing2Group.add(new THREE.Mesh(ring2Geo, ring2Mat));

  const sat2A = new THREE.Group();
  sat2A.add(new THREE.Mesh(satGeo, satMat), new THREE.Mesh(satGlowGeo, satGlowMat));
  const sat2B = new THREE.Group();
  sat2B.add(new THREE.Mesh(satGeo, satMat), new THREE.Mesh(satGlowGeo, satGlowMat));
  orbitRing2Group.add(sat2A, sat2B);

  // 8. Ambient 3D Telemetry Bokeh Cloud
  const bokehUniforms = {
    uTime: { value: 0 },
    uPixelRatio: { value: 1 }
  };
  const bokehGeo = trackGeo(buildBokehGeometry(110));
  const bokehMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: bokehUniforms,
      vertexShader: BOKEH_VERTEX_SHADER,
      fragmentShader: BOKEH_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false
    })
  );
  const bokehPoints = new THREE.Points(bokehGeo, bokehMat);
  stageGroup.add(bokehPoints);

  // Physics & lifecycle state
  let paused = initialPaused;
  let inViewport = true;
  let docVisible = typeof document === "undefined" ? true : document.visibilityState !== "hidden";
  let dragging = false;
  let disposed = false;
  let rafId: number | null = null;
  let lastTs: number | null = null;
  let elapsed = 0;

  let rotY = BASE_ROT_Y;
  let rotX = BASE_ROT_X;
  let velY = 0;
  let velX = 0;
  let hoverTargetX = 0;
  let hoverTargetY = 0;
  let hoverCurrX = 0;
  let hoverCurrY = 0;

  const resize = () => {
    if (disposed) return;
    const rect = canvas.getBoundingClientRect();
    const cssSize = rect.width > 0 ? Math.min(rect.width, rect.height || rect.width) : 460;
    const dpr = typeof window !== "undefined" ? Math.min(2, Math.max(1, window.devicePixelRatio || 1)) : 1;
    const targetPx = Math.max(200, Math.round(cssSize * dpr));
    // CRITICAL CSP INVARIANT: pass updateStyle = false so Three.js NEVER sets inline canvas.style!*
    renderer.setPixelRatio(1);
    renderer.setSize(targetPx, targetPx, false);
    camera.aspect = 1;
    camera.updateProjectionMatrix();
    landUniforms.uPixelRatio.value = dpr;
    bokehUniforms.uPixelRatio.value = dpr;
  };

  const renderOnce = () => {
    if (disposed) return;
    planetUniforms.uTime.value = elapsed;
    landUniforms.uTime.value = elapsed;
    ring1Uniforms.uTime.value = elapsed;
    ring2Uniforms.uTime.value = elapsed;
    bokehUniforms.uTime.value = elapsed;
    for (const au of arcUniformsList) {
      au.uTime.value = elapsed;
    }

    // Update hub radar ripples
    for (const item of ripples) {
      const cycle = (elapsed * 0.62 + item.phase) % 1;
      const scale = 0.75 + cycle * 2.55;
      item.mesh.scale.set(scale, scale, 1);
      item.material.opacity = (1 - cycle) * 0.62;
    }

    // Orbiting telemetry satellites along tilted rings
    const a1 = elapsed * 0.42;
    sat1A.position.set(Math.cos(a1) * 1.23, Math.sin(a1) * 1.23, 0);
    sat1B.position.set(Math.cos(a1 + Math.PI) * 1.23, Math.sin(a1 + Math.PI) * 1.23, 0);

    const a2 = -elapsed * 0.31 + 1.1;
    sat2A.position.set(Math.cos(a2) * 1.34, Math.sin(a2) * 1.34, 0);
    sat2B.position.set(Math.cos(a2 + Math.PI) * 1.34, Math.sin(a2 + Math.PI) * 1.34, 0);

    bokehPoints.rotation.y = elapsed * 0.04;
    bokehPoints.rotation.x = Math.sin(elapsed * 0.12) * 0.08;

    globeGroup.rotation.y = rotY;
    globeGroup.rotation.x = rotX;
    stageGroup.rotation.y = hoverCurrX * 0.14;
    stageGroup.rotation.x = hoverCurrY * 0.1;

    renderer.render(scene, camera);
  };

  const shouldAnimate = () => !disposed && !paused && inViewport && docVisible;

  const stopLoop = () => {
    if (rafId !== null && typeof window !== "undefined") {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    lastTs = null;
  };

  const tick = (ts: number) => {
    rafId = null;
    if (!shouldAnimate()) return;
    if (lastTs !== null) {
      const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
      elapsed += dt;
      if (!dragging) {
        rotY += AUTO_ROT_RAD_PER_SEC * dt + velY;
        rotX = THREE.MathUtils.clamp(rotX + velX, MIN_PITCH, MAX_PITCH);
        velY *= 0.92;
        velX *= 0.9;
        if (Math.abs(velY) < 1e-5) velY = 0;
        if (Math.abs(velX) < 1e-5) velX = 0;
      }
      hoverCurrX += (hoverTargetX - hoverCurrX) * Math.min(1, dt * 6);
      hoverCurrY += (hoverTargetY - hoverCurrY) * Math.min(1, dt * 6);
    }
    lastTs = ts;
    renderOnce();
    if (shouldAnimate()) {
      rafId = window.requestAnimationFrame(tick);
    }
  };

  const ensureLoop = () => {
    if (shouldAnimate() && rafId === null && typeof window !== "undefined") {
      lastTs = null;
      rafId = window.requestAnimationFrame(tick);
    } else if (!shouldAnimate()) {
      stopLoop();
    }
  };

  const onVisibilityChange = () => {
    docVisible = document.visibilityState !== "hidden";
    ensureLoop();
  };
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", onVisibilityChange);
  }

  let io: IntersectionObserver | null = null;
  if (typeof IntersectionObserver !== "undefined") {
    io = new IntersectionObserver(
      (entries) => {
        inViewport = entries.some((e) => e.isIntersecting);
        ensureLoop();
      },
      { threshold: 0.02 }
    );
    io.observe(canvas);
  }

  let ro: ResizeObserver | null = null;
  if (typeof ResizeObserver !== "undefined") {
    ro = new ResizeObserver(() => {
      resize();
      renderOnce();
    });
    ro.observe(canvas);
  }

  resize();
  renderOnce();
  ensureLoop();

  return {
    setPaused(nextPaused: boolean) {
      paused = nextPaused;
      renderOnce();
      ensureLoop();
    },
    addDragDelta(deltaX: number, deltaY: number) {
      const dYaw = deltaX * 0.0085;
      const dPitch = deltaY * 0.0065;
      rotY += dYaw;
      rotX = THREE.MathUtils.clamp(rotX + dPitch, MIN_PITCH, MAX_PITCH);
      velY = dYaw * 0.55;
      velX = dPitch * 0.45;
      if (!shouldAnimate()) {
        renderOnce();
      }
    },
    setDragging(active: boolean) {
      dragging = active;
    },
    setHoverOffset(nx: number, ny: number) {
      hoverTargetX = THREE.MathUtils.clamp(nx, -1, 1);
      hoverTargetY = THREE.MathUtils.clamp(ny, -1, 1);
    },
    resize() {
      resize();
      renderOnce();
    },
    dispose() {
      disposed = true;
      stopLoop();
      io?.disconnect();
      ro?.disconnect();
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibilityChange);
      }
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      renderer.dispose();
    }
  };
}
