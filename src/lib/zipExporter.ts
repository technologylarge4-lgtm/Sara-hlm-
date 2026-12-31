import type {WebsiteProjectFile} from '../types/sara';

// Pure TypeScript PKZIP (STORE method, IEEE 802.3 CRC-32) archive generator
// Produces standards-compliant .zip archives with nested folder paths and zero external dependencies.

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function concatArrays(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

export function buildWebsiteZipBlob(
  projectName: string,
  files: WebsiteProjectFile[]
): Blob {
  const encoder = new TextEncoder();
  const rootFolder =
    projectName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'sara-website';

  const localHeaders: Uint8Array[] = [];
  const centralHeaders: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const cleanPath = file.path.replace(/^\/+/, '').replace(/\.\./g, '');
    const fullName = `${rootFolder}/${cleanPath}`;
    const nameBytes = encoder.encode(fullName);
    const dataBytes = encoder.encode(file.content);
    const crc = crc32(dataBytes);
    const size = dataBytes.length;

    // Local file header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // signature
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 flag
    lv.setUint16(8, 0, true); // STORE compression
    lv.setUint16(10, 0, true); // mod time
    lv.setUint16(12, 0, true); // mod date
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true); // extra length
    localHeader.set(nameBytes, 30);

    localHeaders.push(localHeader, dataBytes);

    // Central directory header (46 bytes + filename)
    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true); // signature
    cv.setUint16(4, 20, true); // version made by
    cv.setUint16(6, 20, true); // version needed
    cv.setUint16(8, 0x0800, true); // UTF-8 flag
    cv.setUint16(10, 0, true); // STORE
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true); // extra
    cv.setUint16(32, 0, true); // comment
    cv.setUint16(34, 0, true); // disk
    cv.setUint16(36, 0, true); // internal attrs
    cv.setUint32(38, 0, true); // external attrs
    cv.setUint32(42, offset, true); // local header offset
    central.set(nameBytes, 46);

    centralHeaders.push(central);
    offset += localHeader.length + dataBytes.length;
  }

  const centralDirBytes = concatArrays(centralHeaders);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true); // EOCD signature
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralDirBytes.length, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const archive = concatArrays([...localHeaders, centralDirBytes, eocd]);
  return new Blob([archive.buffer as ArrayBuffer], {type: 'application/zip'});
}

/**
 * Bundles generated multi-file HTML/CSS/JS project into a self-contained srcdoc
 * for safe live preview inside <iframe sandbox="allow-scripts">.
 */
export function buildWebsitePreviewSrcDoc(files: WebsiteProjectFile[]): string {
  const htmlFile =
    files.find((f) => f.path.toLowerCase() === 'index.html') ||
    files.find((f) => f.path.toLowerCase().endsWith('.html'));

  const cssFiles = files.filter((f) => f.path.toLowerCase().endsWith('.css'));
  const jsFiles = files.filter(
    (f) =>
      f.path.toLowerCase().endsWith('.js') &&
      !f.path.toLowerCase().endsWith('.config.js')
  );

  // Order component/helper scripts before app.js / main.js
  const orderedJs = [...jsFiles].sort((a, b) => {
    const aMain = /app\.js$|main\.js$|index\.js$/i.test(a.path) ? 1 : 0;
    const bMain = /app\.js$|main\.js$|index\.js$/i.test(b.path) ? 1 : 0;
    return aMain - bMain;
  });

  const combinedCss = cssFiles.map((f) => `/* ${f.path} */\n${f.content}`).join('\n\n');
  const combinedJs = orderedJs
    .map((f) => {
      // Strip ES module import/export lines that reference local files when inlined into srcdoc
      const cleaned = f.content
        .replace(/^\s*import\s+.*?from\s+['"]\.[^'"]+['"];?\s*$/gm, '')
        .replace(/^\s*export\s+default\s+/gm, '')
        .replace(/^\s*export\s+(?=(?:const|let|var|function|class)\s)/gm, '');
      return `/* ${f.path} */\n(function(){\n${cleaned}\n})();`;
    })
    .join('\n\n');

  let baseHtml =
    htmlFile?.content ||
    `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div></body></html>`;

  // Remove local relative <link rel="stylesheet" href="./..."> and <script src="./...">
  // so the sandboxed srcdoc does not trigger 404 requests against SARA's own origin
  baseHtml = baseHtml
    .replace(
      /<link[^>]+href=["'](?:\.\/)?[^"']+\.css["'][^>]*>/gi,
      ''
    )
    .replace(
      /<script[^>]+src=["'](?:\.\/)?[^"']+\.js["'][^>]*>\s*<\/script>/gi,
      ''
    );

  const styleTag = combinedCss ? `<style>\n${combinedCss}\n</style>` : '';
  const scriptTag = combinedJs ? `<script>\n${combinedJs}\n</script>` : '';

  if (baseHtml.includes('</head>')) {
    baseHtml = baseHtml.replace('</head>', `${styleTag}\n</head>`);
  } else {
    baseHtml = `${styleTag}\n${baseHtml}`;
  }

  if (baseHtml.includes('</body>')) {
    baseHtml = baseHtml.replace('</body>', `${scriptTag}\n</body>`);
  } else {
    baseHtml = `${baseHtml}\n${scriptTag}`;
  }

  return baseHtml;
}
