import type {GgufModelRecord} from '../types/sara';

const GGUF_FILE_TYPES: Record<number, string> = {
  0: 'F32',
  1: 'F16',
  2: 'Q4_0',
  3: 'Q4_1',
  7: 'Q8_0',
  8: 'Q5_0',
  9: 'Q5_1',
  10: 'Q2_K',
  11: 'Q3_K_S',
  12: 'Q3_K_M',
  13: 'Q3_K_L',
  14: 'Q4_K_S',
  15: 'Q4_K_M',
  16: 'Q5_K_S',
  17: 'Q5_K_M',
  18: 'Q6_K',
  19: 'IQ2_XXS',
  20: 'IQ2_XS',
  21: 'Q2_K_S',
  22: 'IQ3_XS',
  23: 'IQ3_XXS',
  24: 'IQ1_S',
  25: 'IQ4_NL',
  26: 'IQ3_S',
  27: 'IQ3_M',
  28: 'IQ2_S',
  29: 'IQ2_M',
  30: 'IQ4_XS',
  31: 'IQ1_M',
  32: 'BF16',
};

const QUANT_REGEX =
  /(Q2_K(?:_S)?|Q3_K_(?:S|M|L)|Q4_K_(?:S|M)|Q5_K_(?:S|M)|Q6_K|Q8_0|Q4_0|Q4_1|Q5_0|Q5_1|IQ[1-4]_[A-Z]+|F16|BF16|F32)/i;

/**
 * Genuine binary GGUF v2/v3 header parser.
 * Reads magic bytes, format version, tensor count, and metadata KV pairs directly
 * from the first 128 KB of a user-selected file—never fabricates model details.
 */
export async function inspectGgufFile(file: File): Promise<GgufModelRecord> {
  const id = `gguf_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const estimatedRamMb = Math.max(128, Math.round((file.size / (1024 * 1024)) * 1.25));
  const slice = await file.slice(0, 131072).arrayBuffer();
  const view = new DataView(slice);
  const bytes = new Uint8Array(slice);
  const decoder = new TextDecoder('utf-8');

  if (slice.byteLength < 24) {
    return {
      id,
      fileName: file.name,
      displayName: file.name.replace(/\.gguf$/i, ''),
      sizeBytes: file.size,
      ggufVersion: null,
      architecture: 'Unknown',
      quantization: inferQuantFromName(file.name),
      tensorCount: null,
      contextLength: null,
      layerCount: null,
      validGgufHeader: false,
      compatibilityStatus: 'invalid_file',
      compatibilityNotes: 'File is smaller than a valid 24-byte GGUF header.',
      runtimeStatus: 'unloaded_no_native_runtime',
      estimatedRamMb,
      isSelectedTarget: false,
      addedAt: Date.now(),
    };
  }

  const magic = decoder.decode(bytes.subarray(0, 4));
  if (magic !== 'GGUF') {
    return {
      id,
      fileName: file.name,
      displayName: file.name.replace(/\.gguf$/i, ''),
      sizeBytes: file.size,
      ggufVersion: null,
      architecture: 'Invalid',
      quantization: inferQuantFromName(file.name),
      tensorCount: null,
      contextLength: null,
      layerCount: null,
      validGgufHeader: false,
      compatibilityStatus: 'invalid_file',
      compatibilityNotes: `Invalid binary magic "${magic.replace(/[^\x20-\x7E]/g, '?')}". Expected "GGUF".`,
      runtimeStatus: 'unloaded_no_native_runtime',
      estimatedRamMb,
      isSelectedTarget: false,
      addedAt: Date.now(),
    };
  }

  const version = view.getUint32(4, true);
  const tensorCount = Number(view.getBigUint64(8, true));
  const kvCount = Number(view.getBigUint64(16, true));

  const metadata: Record<string, string | number | boolean> = {};
  let offset = 24;

  const readString = (): string | null => {
    if (offset + 8 > bytes.length) return null;
    const len = Number(view.getBigUint64(offset, true));
    offset += 8;
    if (len < 0 || len > 16384 || offset + len > bytes.length) return null;
    const str = decoder.decode(bytes.subarray(offset, offset + len));
    offset += len;
    return str;
  };

  const skipOrReadValue = (valType: number, store: boolean): string | number | boolean | null => {
    switch (valType) {
      case 0: // UINT8
        if (offset + 1 > bytes.length) return null;
        {
          const v = view.getUint8(offset);
          offset += 1;
          return v;
        }
      case 1: // INT8
        if (offset + 1 > bytes.length) return null;
        {
          const v = view.getInt8(offset);
          offset += 1;
          return v;
        }
      case 2: // UINT16
        if (offset + 2 > bytes.length) return null;
        {
          const v = view.getUint16(offset, true);
          offset += 2;
          return v;
        }
      case 3: // INT16
        if (offset + 2 > bytes.length) return null;
        {
          const v = view.getInt16(offset, true);
          offset += 2;
          return v;
        }
      case 4: // UINT32
        if (offset + 4 > bytes.length) return null;
        {
          const v = view.getUint32(offset, true);
          offset += 4;
          return v;
        }
      case 5: // INT32
        if (offset + 4 > bytes.length) return null;
        {
          const v = view.getInt32(offset, true);
          offset += 4;
          return v;
        }
      case 6: // FLOAT32
        if (offset + 4 > bytes.length) return null;
        {
          const v = view.getFloat32(offset, true);
          offset += 4;
          return v;
        }
      case 7: // BOOL
        if (offset + 1 > bytes.length) return null;
        {
          const v = view.getUint8(offset) !== 0;
          offset += 1;
          return v;
        }
      case 8: // STRING
        return readString();
      case 9: // ARRAY (skip cleanly)
        if (offset + 12 > bytes.length) return null;
        {
          const elemType = view.getUint32(offset, true);
          const arrLen = Number(view.getBigUint64(offset + 4, true));
          offset += 12;
          if (arrLen > 100000) return null;
          for (let i = 0; i < arrLen; i++) {
            if (skipOrReadValue(elemType, false) === null) return null;
          }
          return store ? `[Array(${arrLen})]` : '';
        }
      case 10: // UINT64
        if (offset + 8 > bytes.length) return null;
        {
          const v = Number(view.getBigUint64(offset, true));
          offset += 8;
          return v;
        }
      case 11: // INT64
        if (offset + 8 > bytes.length) return null;
        {
          const v = Number(view.getBigInt64(offset, true));
          offset += 8;
          return v;
        }
      case 12: // FLOAT64
        if (offset + 8 > bytes.length) return null;
        {
          const v = view.getFloat64(offset, true);
          offset += 8;
          return v;
        }
      default:
        return null;
    }
  };

  const maxKvToScan = Math.min(kvCount, 96);
  for (let i = 0; i < maxKvToScan; i++) {
    const key = readString();
    if (!key || offset + 4 > bytes.length) break;
    const valueType = view.getUint32(offset, true);
    offset += 4;
    const val = skipOrReadValue(valueType, true);
    if (val === null) break;
    metadata[key] = val;
  }

  const arch =
    typeof metadata['general.architecture'] === 'string'
      ? metadata['general.architecture']
      : 'Unknown';
  const modelName =
    typeof metadata['general.name'] === 'string'
      ? metadata['general.name']
      : file.name.replace(/\.gguf$/i, '');
  const fileTypeNum =
    typeof metadata['general.file_type'] === 'number'
      ? metadata['general.file_type']
      : null;
  const quant =
    fileTypeNum !== null && GGUF_FILE_TYPES[fileTypeNum]
      ? GGUF_FILE_TYPES[fileTypeNum]
      : inferQuantFromName(file.name);

  const ctxKey = `${arch}.context_length`;
  const blockKey = `${arch}.block_count`;
  const contextLength =
    typeof metadata[ctxKey] === 'number' ? metadata[ctxKey] : null;
  const layerCount =
    typeof metadata[blockKey] === 'number' ? metadata[blockKey] : null;

  const supportedVersion = version === 2 || version === 3;
  const isLfmTarget = /lfm2/i.test(modelName) || /lfm2/i.test(file.name) || /lfm/i.test(arch);

  const compatibilityNotes = supportedVersion
    ? isLfmTarget
      ? `Valid GGUF v${version} header matching LFM2.5 target architecture (${arch}). Ready for native llama.cpp / Android JNI runtime; browser cannot execute native weights directly.`
      : `Valid GGUF v${version} header (${arch}). Ready for native llama.cpp / Android JNI runtime once paired.`
    : `Unexpected GGUF header version (${version}). Verify file integrity before native loading.`;

  return {
    id,
    fileName: file.name,
    displayName: modelName,
    sizeBytes: file.size,
    ggufVersion: version,
    architecture: arch,
    quantization: quant,
    tensorCount,
    contextLength,
    layerCount,
    validGgufHeader: supportedVersion,
    compatibilityStatus: supportedVersion ? 'compatible_header' : 'warning',
    compatibilityNotes,
    runtimeStatus: 'unloaded_no_native_runtime',
    estimatedRamMb,
    isSelectedTarget: false,
    addedAt: Date.now(),
  };
}

function inferQuantFromName(fileName: string): string {
  const m = fileName.match(QUANT_REGEX);
  return m ? m[1].toUpperCase() : 'Unspecified';
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(i >= 2 ? 2 : 0)} ${units[i]}`;
}
