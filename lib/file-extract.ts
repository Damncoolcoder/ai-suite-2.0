// Lightweight, zero-dependency browser text & PDF text extractor for Doc RAG and Smart Quiz.

function unescapePdfString(raw: string): string {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\([()\\])/g, '$1')
    .replace(/\\([0-7]{1,3})/g, (_, oct: string) => {
      const code = parseInt(oct, 8);
      return Number.isFinite(code) && code >= 32 && code < 127 ? String.fromCharCode(code) : ' ';
    });
}

function decodeHexPdfString(hex: string): string {
  const clean = hex.replace(/\s+/g, '');
  if (clean.length < 2) return '';
  // UTF-16BE BOM check
  if (clean.toUpperCase().startsWith('FEFF') && clean.length >= 8) {
    let out = '';
    for (let i = 4; i + 3 < clean.length; i += 4) {
      const cp = parseInt(clean.slice(i, i + 4), 16);
      if (cp >= 32 || cp === 10 || cp === 13) out += String.fromCharCode(cp);
    }
    return out;
  }
  let out = '';
  for (let i = 0; i + 1 < clean.length; i += 2) {
    const code = parseInt(clean.slice(i, i + 2), 16);
    if ((code >= 32 && code <= 126) || code === 10 || code === 13) {
      out += String.fromCharCode(code);
    }
  }
  return out;
}

function extractTextFromPdfContentStream(content: string): string {
  const pieces: string[] = [];

  // Extract inside BT ... ET text blocks first
  const btBlocks = content.match(/BT[\s\S]*?ET/g) || [content];
  for (const block of btBlocks) {
    // Match TJ arrays: [(Hello) -20 (World)] TJ
    const tjArrays = block.matchAll(/\[([\s\S]*?)\]\s*TJ/g);
    for (const m of tjArrays) {
      const inner = m[1];
      const parts: string[] = [];
      const tokens = inner.matchAll(/\((?:\\.|[^\\()])*\)|<([0-9A-Fa-f\s]+)>/g);
      for (const tok of tokens) {
        if (tok[0].startsWith('(')) {
          parts.push(unescapePdfString(tok[0].slice(1, -1)));
        } else if (tok[1]) {
          parts.push(decodeHexPdfString(tok[1]));
        }
      }
      const line = parts.join('').trim();
      if (line) pieces.push(line);
    }

    // Match simple Tj / ' / " text operators: (Hello world) Tj
    const simpleTj = block.matchAll(/\(((?:\\.|[^\\()])*)\)\s*(?:Tj|'|")/g);
    for (const m of simpleTj) {
      const txt = unescapePdfString(m[1]).trim();
      if (txt) pieces.push(txt);
    }
  }

  return pieces.join(' ');
}

async function inflateDeflateBytes(bytes: Uint8Array): Promise<string | null> {
  if (typeof DecompressionStream === 'undefined') return null;
  for (const format of ['deflate', 'deflate-raw'] as const) {
    try {
      const ds = new DecompressionStream(format);
      const writer = ds.writable.getWriter();
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      void writer.write(copy);
      void writer.close();
      const outBuf = await new Response(ds.readable).arrayBuffer();
      return new TextDecoder('latin1').decode(outBuf);
    } catch {
      // try alternate format
    }
  }
  return null;
}

export async function extractPdfText(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const rawLatin1 = new TextDecoder('latin1').decode(bytes);

  const extractedChunks: string[] = [];

  // Locate stream ... endstream blocks
  const streamRegex = /stream\r?\n([\s\S]*?)endstream/g;
  let match: RegExpExecArray | null;
  let inspected = 0;

  while ((match = streamRegex.exec(rawLatin1)) !== null && inspected < 400) {
    inspected++;
    const streamStart = match.index + match[0].indexOf('\n') + 1;
    const streamBody = match[1];
    const headerSlice = rawLatin1.slice(Math.max(0, match.index - 220), match.index);
    const isFlate = /\/FlateDecode\b/.test(headerSlice);
    const isImage = /\/Subtype\s*\/Image\b/.test(headerSlice);
    if (isImage) continue;

    let decoded: string | null = null;
    if (isFlate) {
      const endOffset = Math.min(bytes.length, streamStart + streamBody.length);
      const slice = bytes.subarray(streamStart, endOffset);
      decoded = await inflateDeflateBytes(slice);
    } else {
      decoded = streamBody;
    }

    if (decoded && (decoded.includes('Tj') || decoded.includes('TJ') || decoded.includes('BT'))) {
      const text = extractTextFromPdfContentStream(decoded);
      if (text.trim().length > 2) {
        extractedChunks.push(text.trim());
      }
    }
  }

  // Fallback for uncompressed PDFs without Flate streams
  if (extractedChunks.length === 0) {
    const direct = extractTextFromPdfContentStream(rawLatin1);
    if (direct.trim().length > 10) {
      extractedChunks.push(direct.trim());
    }
  }

  const combined = extractedChunks
    .join('\n\n')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\u00A0-\u024F\u0900-\u097F\u0600-\u06FF]/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (combined.length < 25) {
    throw new Error(
      `Could not extract selectable text from "${file.name}" (it may be a scanned/image-only PDF or use custom font encoding). Try copying & pasting the text instead.`
    );
  }

  return combined;
}

export async function extractTextFromFile(file: File): Promise<string> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
    return extractPdfText(file);
  }
  const text = await file.text();
  if (!text.trim()) {
    throw new Error(`"${file.name}" appears to be empty.`);
  }
  return text;
}
