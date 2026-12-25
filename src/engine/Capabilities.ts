import type { CapabilityReport, QualityPreset } from '@/core/Types';

const SOFTWARE_RENDERER_PATTERN =
  /swiftshader|llvmpipe|software|microsoft basic render/i;
const INTEGRATED_GPU_PATTERN =
  /intel.*(uhd|hd graphics|iris|bay trail)|vega\s?[3-8]|radeon\(tm\)\s?graphics|adreno|mali/i;
const DEDICATED_GPU_PATTERN =
  /rtx|gtx|radeon rx|arc\s?a\d|apple m[1-9]\s?(pro|max|ultra)/i;

function pickRecommendedPreset(
  rendererName: string,
  isSoftware: boolean,
  cores: number,
  memoryGb: number | null
): QualityPreset {
  if (isSoftware) return 'low';
  if (DEDICATED_GPU_PATTERN.test(rendererName)) return 'high';
  if (INTEGRATED_GPU_PATTERN.test(rendererName)) {
    return memoryGb !== null && memoryGb < 8 ? 'low' : 'medium';
  }
  if (cores <= 4 || (memoryGb !== null && memoryGb <= 6)) return 'low';
  return 'medium';
}

export function detectCapabilities(): CapabilityReport {
  const probeCanvas = document.createElement('canvas');
  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = probeCanvas.getContext('webgl2', {
      powerPreference: 'default',
      failIfMajorPerformanceCaveat: false,
    });
  } catch {
    gl = null;
  }

  let rendererName = 'Unknown';
  let maxTextureSize = 0;

  if (gl) {
    maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    if (debugInfo) {
      const unmasked = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
      if (typeof unmasked === 'string' && unmasked.length > 0) {
        rendererName = unmasked;
      }
    }
    const loseExt = gl.getExtension('WEBGL_lose_context');
    loseExt?.loseContext();
  }

  const isSoftwareRenderer = SOFTWARE_RENDERER_PATTERN.test(rendererName);
  const hardwareConcurrency = navigator.hardwareConcurrency || 4;
  const navWithMem = navigator as Navigator & { deviceMemory?: number };
  const deviceMemoryGb =
    typeof navWithMem.deviceMemory === 'number'
      ? navWithMem.deviceMemory
      : null;

  return {
    webgl2: gl !== null,
    wasm: typeof WebAssembly === 'object' && typeof WebAssembly.instantiate === 'function',
    indexedDb: typeof window.indexedDB !== 'undefined',
    rendererName,
    isSoftwareRenderer,
    recommendedPreset: pickRecommendedPreset(
      rendererName,
      isSoftwareRenderer,
      hardwareConcurrency,
      deviceMemoryGb
    ),
    maxTextureSize,
    hardwareConcurrency,
    deviceMemoryGb,
  };
}
