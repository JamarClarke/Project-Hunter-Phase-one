/**
 * make-deck.js — Generate the Intellibus Ingestion Phase 1 presentation.
 * Run: node make-deck.js
 */

const PptxGenJS = require('pptxgenjs');
const pptx = new PptxGenJS();

// ─── Theme ────────────────────────────────────────────────────────────────────
const C = {
  bg:        '0D1117',   // near-black background
  card:      '161B22',   // slightly lighter card surface
  accent:    '58A6FF',   // blue accent
  green:     '3FB950',   // success / positive
  yellow:    'D29922',   // warning
  red:       'F85149',   // failure / danger
  purple:    'BC8CFF',   // code / type references
  text:      'E6EDF3',   // primary text
  muted:     '8B949E',   // secondary text
  border:    '30363D',   // card borders
  white:     'FFFFFF',
};

pptx.layout = 'LAYOUT_WIDE'; // 13.33 x 7.5 inches

// ─── Color helper ────────────────────────────────────────────────────────────
// pptxgenjs only accepts 6-digit RGB hex. This blends a foreground color
// against the slide background at a given alpha (0–1) to produce a proper 6-digit hex.
function tint(hex, alpha) {
  const bg = [0x0D, 0x11, 0x17]; // C.bg in RGB
  const fg = [
    parseInt(hex.slice(0, 2), 16),
    parseInt(hex.slice(2, 4), 16),
    parseInt(hex.slice(4, 6), 16),
  ];
  return fg.map((v, i) => {
    const blended = Math.round(bg[i] + (v - bg[i]) * alpha);
    return blended.toString(16).padStart(2, '0');
  }).join('').toUpperCase();
}

// ─── Shared helpers ───────────────────────────────────────────────────────────
function slide(titleText, subtitleText) {
  const s = pptx.addSlide();
  s.background = { color: C.bg };

  // Top accent bar
  s.addShape(pptx.ShapeType.rect, {
    x: 0, y: 0, w: '100%', h: 0.06,
    fill: { color: C.accent }, line: { type: 'none' },
  });

  if (titleText) {
    s.addText(titleText, {
      x: 0.5, y: 0.18, w: 12.33, h: 0.55,
      fontSize: 24, bold: true, color: C.white, fontFace: 'Segoe UI',
    });
  }
  if (subtitleText) {
    s.addText(subtitleText, {
      x: 0.5, y: 0.74, w: 12.33, h: 0.3,
      fontSize: 11, color: C.accent, fontFace: 'Segoe UI', italic: true,
    });
  }

  // Bottom rule
  s.addShape(pptx.ShapeType.rect, {
    x: 0.5, y: 7.2, w: 12.33, h: 0.02,
    fill: { color: C.border }, line: { type: 'none' },
  });

  return s;
}

function card(s, x, y, w, h, color) {
  s.addShape(pptx.ShapeType.rect, {
    x, y, w, h,
    fill: { color: color || C.card },
    line: { color: C.border, width: 0.75 },
    shadow: { type: 'outer', blur: 4, offset: 2, angle: 45, color: '000000', opacity: 0.4 },
  });
}

function codeRef(s, x, y, w, text) {
  s.addShape(pptx.ShapeType.rect, {
    x, y, w, h: 0.28,
    fill: { color: '1C2128' }, line: { color: C.purple, width: 0.5 },
  });
  s.addText(text, {
    x, y, w, h: 0.28,
    fontSize: 8.5, color: C.purple, fontFace: 'Consolas', align: 'left',
    margin: [0, 6, 0, 6],
  });
}

function bullet(s, x, y, w, items, opts) {
  const o = opts || {};
  const rows = items.map(item => ({
    text: typeof item === 'string' ? item : item.text,
    options: {
      fontSize: o.fontSize || 11,
      color: (typeof item === 'object' && item.color) ? item.color : (o.color || C.text),
      bold: typeof item === 'object' && item.bold,
      bullet: o.bullet !== false ? { type: 'bullet', characterCode: '25B6', color: C.accent } : false,
      indentLevel: typeof item === 'object' && item.indent ? 1 : 0,
      fontFace: 'Segoe UI',
      paraSpaceAfter: o.spacing || 6,
    },
  }));
  s.addText(rows, { x, y, w, h: o.h || (rows.length * 0.32 + 0.1), valign: 'top' });
}

// ─── SLIDE 1 — Title ──────────────────────────────────────────────────────────
{
  const s = pptx.addSlide();
  s.background = { color: C.bg };

  s.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: '100%', h: 0.08, fill: { color: C.accent }, line: { type: 'none' } });
  s.addShape(pptx.ShapeType.rect, { x: 0, y: 7.42, w: '100%', h: 0.08, fill: { color: C.accent }, line: { type: 'none' } });

  // Large title
  s.addText('Phase 1: Ingest & Normalize', {
    x: 0.8, y: 1.6, w: 11.7, h: 1.2,
    fontSize: 42, bold: true, color: C.white, fontFace: 'Segoe UI', align: 'center',
  });
  s.addText('Developer Guide — Pipeline Architecture & Design Rationale', {
    x: 0.8, y: 2.85, w: 11.7, h: 0.5,
    fontSize: 18, color: C.accent, fontFace: 'Segoe UI', align: 'center', italic: true,
  });

  // Pipeline summary pill row
  const stages = ['Router', 'Parsers', 'Chunker', 'Store', 'Manifest'];
  const colors  = [C.accent, C.green, C.yellow, C.purple, C.muted];
  stages.forEach((st, i) => {
    const x = 1.5 + i * 2.1;
    s.addShape(pptx.ShapeType.roundRect, {
      x, y: 3.8, w: 1.8, h: 0.48, rectRadius: 0.1,
      fill: { color: C.card }, line: { color: colors[i], width: 1.5 },
    });
    s.addText(st, { x, y: 3.8, w: 1.8, h: 0.48, fontSize: 13, bold: true, color: colors[i], align: 'center', fontFace: 'Segoe UI' });
    if (i < stages.length - 1) {
      s.addShape(pptx.ShapeType.rect, { x: x + 1.8, y: 4.0, w: 0.3, h: 0.08, fill: { color: C.muted }, line: { type: 'none' } });
    }
  });

  s.addText('Intellibus · 2026', {
    x: 0, y: 6.9, w: '100%', h: 0.3,
    fontSize: 10, color: C.muted, align: 'center', fontFace: 'Segoe UI',
  });
}

// ─── SLIDE 2 — What We're Building (and What We're Not) ──────────────────────
{
  const s = slide('What We\'re Building — and What We\'re Not', 'The problem we\'re actually solving');

  card(s, 0.5, 1.15, 5.9, 2.5, '1A1F2A');
  s.addText('NOT this:', { x: 0.7, y: 1.2, w: 5.5, h: 0.35, fontSize: 13, bold: true, color: C.red, fontFace: 'Segoe UI' });
  s.addText('Submit documents to an LLM and call it a day.\n\nUnstructured input → black box → output with no traceability, no quality signal, no recovery path when something goes wrong.', {
    x: 0.7, y: 1.55, w: 5.5, h: 1.9,
    fontSize: 11, color: C.muted, fontFace: 'Segoe UI', valign: 'top',
  });

  card(s, 6.7, 1.15, 6.1, 2.5, '1A2A1F');
  s.addText('THIS:', { x: 6.9, y: 1.2, w: 5.7, h: 0.35, fontSize: 13, bold: true, color: C.green, fontFace: 'Segoe UI' });
  s.addText('Break complexity into discrete, well-defined, observable steps.\n\nEach stage has a single responsibility, a clear contract, and explicit failure modes. Every decision has a written rationale.', {
    x: 6.9, y: 1.55, w: 5.7, h: 1.9,
    fontSize: 11, color: C.text, fontFace: 'Segoe UI', valign: 'top',
  });

  // The 6 questions
  s.addText('The Six Questions Driving Every Decision', {
    x: 0.5, y: 3.85, w: 12.3, h: 0.35, fontSize: 13, bold: true, color: C.accent, fontFace: 'Segoe UI',
  });

  const qs = [
    '1  How do we get dynamic input into the system consistently? (text, video, audio — all the same landing)',
    '2  How do we process that data?',
    '3  How do we store it, and why that way?',
    '4  Do we keep all the data? What\'s important to preserve?',
    '5  What\'s our output format, and why?',
    '6  Where are we storing output, and why there?',
  ];
  const rows = qs.map(q => ({ text: q, options: { fontSize: 10.5, color: C.text, fontFace: 'Segoe UI', bullet: { type: 'bullet', characterCode: '25B6', color: C.accent }, paraSpaceAfter: 5 } }));
  s.addText(rows, { x: 0.5, y: 4.25, w: 12.3, h: 2.5, valign: 'top' });

  card(s, 0.5, 6.65, 12.3, 0.5, '1A1A2A');
  s.addText('+ Keep in your back pocket: Do we need an LLM? If so, write down exactly why.', {
    x: 0.7, y: 6.68, w: 12.0, h: 0.44,
    fontSize: 10.5, color: C.yellow, fontFace: 'Segoe UI', italic: true, valign: 'middle',
  });
}

// ─── SLIDE 3 — Pipeline Overview ─────────────────────────────────────────────
{
  const s = slide('Pipeline Architecture', 'Five stages, one data contract — src/index.ts:9');

  const stages = [
    { label: 'Input',    sub: 'file path or URL',            color: C.muted,   icon: '📄' },
    { label: 'Router',   sub: 'detect format → parser',      color: C.accent,  icon: '🔀' },
    { label: 'Parser',   sub: 'extract raw content',         color: C.green,   icon: '⚙️'  },
    { label: 'Chunker',  sub: '1750 tokens, 12% overlap',    color: C.yellow,  icon: '✂️'  },
    { label: 'Store',    sub: '.md + YAML frontmatter',       color: C.purple,  icon: '💾' },
    { label: 'Manifest', sub: 'JSON summary per batch',      color: C.red,     icon: '📋' },
  ];

  stages.forEach((st, i) => {
    const x = 0.35 + i * 2.22;
    const y = 1.2;

    // Box
    s.addShape(pptx.ShapeType.roundRect, {
      x, y, w: 2.0, h: 1.6, rectRadius: 0.12,
      fill: { color: C.card }, line: { color: st.color, width: 1.5 },
    });
    s.addText(st.icon, { x, y: y + 0.15, w: 2.0, h: 0.5, fontSize: 22, align: 'center' });
    s.addText(st.label, { x, y: y + 0.65, w: 2.0, h: 0.4, fontSize: 13, bold: true, color: st.color, align: 'center', fontFace: 'Segoe UI' });
    s.addText(st.sub,   { x, y: y + 1.05, w: 2.0, h: 0.45, fontSize: 9, color: C.muted, align: 'center', fontFace: 'Segoe UI' });

    // Arrow
    if (i < stages.length - 1) {
      s.addShape(pptx.ShapeType.rect, { x: x + 2.0, y: y + 0.74, w: 0.22, h: 0.06, fill: { color: C.muted }, line: { type: 'none' } });
    }
  });

  // Contract flow description
  s.addText('Data Contract', { x: 0.5, y: 3.1, w: 4, h: 0.3, fontSize: 11, bold: true, color: C.accent, fontFace: 'Segoe UI' });
  const contracts = [
    { label: 'ParsedDocument', desc: '— parser output: content + metadata (no chunk fields)', file: 'src/types.ts:154', color: C.green },
    { label: 'ChunkedDocument', desc: '— chunker output: content + full IngestMetadata',      file: 'src/types.ts:160', color: C.yellow },
    { label: 'IngestResult',    desc: '— orchestrator return: success/fail + paths',           file: 'src/types.ts:180', color: C.purple },
    { label: 'ParseManifest',   desc: '— batch summary written to manifest.json',              file: 'src/types.ts:228', color: C.red },
  ];

  contracts.forEach((c, i) => {
    const y = 3.48 + i * 0.75;
    card(s, 0.5, y, 12.3, 0.65);
    s.addText(c.label, { x: 0.7, y: y + 0.14, w: 2.5, h: 0.36, fontSize: 11, bold: true, color: c.color, fontFace: 'Consolas' });
    s.addText(c.desc,  { x: 3.25, y: y + 0.14, w: 7.2, h: 0.36, fontSize: 11, color: C.text, fontFace: 'Segoe UI' });
    s.addText(c.file,  { x: 10.5, y: y + 0.14, w: 2.1, h: 0.36, fontSize: 9, color: C.purple, fontFace: 'Consolas', align: 'right' });
  });
}

// ─── SLIDE 4 — File Type Router ───────────────────────────────────────────────
{
  const s = slide('Stage 1: File Type Router', 'src/router.ts — pluggable registry, priority-ordered routing');

  // Left: routing priority
  card(s, 0.5, 1.15, 5.8, 4.3);
  s.addText('Routing Priority (highest → lowest)', { x: 0.7, y: 1.22, w: 5.4, h: 0.35, fontSize: 12, bold: true, color: C.accent, fontFace: 'Segoe UI' });

  const priorities = [
    { num: '1', label: 'YouTube URL regex', detail: 'Matched before https:// to avoid misrouting embeds to the web parser', code: 'router.ts:36' },
    { num: '2', label: 'Any http(s):// URL', detail: '→ WebParser (Jina Reader)', code: 'router.ts:117' },
    { num: '3', label: 'File extension lookup', detail: 'Registry map: .pdf .docx .pptx .txt .md .vtt .srt + all audio/video exts', code: 'router.ts:57' },
  ];
  priorities.forEach((p, i) => {
    const y = 1.65 + i * 1.2;
    s.addShape(pptx.ShapeType.roundRect, { x: 0.7, y, w: 0.45, h: 0.45, rectRadius: 0.22, fill: { color: C.accent }, line: { type: 'none' } });
    s.addText(p.num,    { x: 0.7, y, w: 0.45, h: 0.45, fontSize: 14, bold: true, color: C.bg, align: 'center', fontFace: 'Segoe UI' });
    s.addText(p.label,  { x: 1.25, y: y + 0.0, w: 4.8, h: 0.25, fontSize: 11, bold: true, color: C.text, fontFace: 'Segoe UI' });
    s.addText(p.detail, { x: 1.25, y: y + 0.24, w: 4.8, h: 0.28, fontSize: 9.5, color: C.muted, fontFace: 'Segoe UI' });
    codeRef(s, 1.25, y + 0.54, 2.2, p.code);
  });

  // Right: design decisions
  card(s, 6.6, 1.15, 6.2, 4.3);
  s.addText('Design Decisions', { x: 6.8, y: 1.22, w: 5.8, h: 0.35, fontSize: 12, bold: true, color: C.green, fontFace: 'Segoe UI' });

  const decisions = [
    {
      title: 'Centralized routing logic',
      body: 'One new format = one registerParser() call. Zero changes to existing parsers or the orchestrator.',
      code: 'router.ts:89 registerParser()',
    },
    {
      title: 'Factories, not singletons',
      body: 'Each call gets a fresh parser instance — critical for concurrent ingestBatch() calls where parsers must not share state.',
      code: 'router.ts:44–56',
    },
    {
      title: 'Fail fast on unknown types',
      body: 'Throws with the exact extension and a list of supported ones. A silent no-op would produce an empty store entry with no warning.',
      code: 'router.ts:125–131',
    },
    {
      title: 'Extension over MIME type',
      body: 'MIME types need an extra lookup step and aren\'t always available from a bare file path. Extension routing covers all practical cases.',
      code: 'router.ts:52–55',
    },
  ];
  decisions.forEach((d, i) => {
    const y = 1.65 + i * 0.95;
    s.addText('▸ ' + d.title, { x: 6.8, y, w: 5.8, h: 0.28, fontSize: 11, bold: true, color: C.green, fontFace: 'Segoe UI' });
    s.addText(d.body, { x: 6.8, y: y + 0.27, w: 5.8, h: 0.38, fontSize: 9.5, color: C.text, fontFace: 'Segoe UI' });
    codeRef(s, 6.8, y + 0.66, 3.0, d.code);
  });

  // Bottom: supported format table
  s.addText('Supported Formats', { x: 0.5, y: 5.62, w: 12.3, h: 0.3, fontSize: 11, bold: true, color: C.accent, fontFace: 'Segoe UI' });
  const fmts = [
    ['.pdf', 'PdfParser', 'pdf-parse'], ['.docx', 'DocxParser', 'mammoth + turndown'],
    ['.pptx', 'PptxParser', 'jszip + xml2js'], ['.txt/.md', 'TextParser', 'passthrough'],
    ['.vtt/.srt', 'VttParser', 'regex parse'], ['YouTube URL', 'YoutubeParser', 'youtube-transcript'],
    ['http(s)://', 'WebParser', 'Jina Reader'], ['audio/video', 'MediaParser', 'OpenAI Whisper'],
  ];
  fmts.forEach((f, i) => {
    const col = i % 4;
    const row = Math.floor(i / 4);
    const x = 0.5 + col * 3.2;
    const y = 6.0 + row * 0.45;
    card(s, x, y, 3.1, 0.38, '1C2128');
    s.addText(f[0], { x: x + 0.08, y, w: 1.0, h: 0.38, fontSize: 9.5, bold: true, color: C.purple, fontFace: 'Consolas', valign: 'middle' });
    s.addText(f[1], { x: x + 1.08, y, w: 1.2, h: 0.38, fontSize: 9, color: C.text, fontFace: 'Segoe UI', valign: 'middle' });
    s.addText(f[2], { x: x + 2.28, y, w: 0.75, h: 0.38, fontSize: 8, color: C.muted, fontFace: 'Segoe UI', valign: 'middle', align: 'right' });
  });
}

// ─── SLIDE 5 — Parsers: Document Formats ─────────────────────────────────────
{
  const s = slide('Stage 2: Format-Specific Parsers — Documents', 'PDF · DOCX · PPTX · Plain Text/VTT');

  const parsers = [
    {
      name: 'PDF', file: 'src/parsers/pdf.ts',
      lib: 'pdf-parse',
      why: 'Works offline, zero API cost, reproducible output. No per-page billing.',
      preserves: ['Embedded text in reading order', 'Paragraph / line structure'],
      loses: ['Multi-column layout', 'Tables', 'Images & charts', 'Font/style info'],
      special: 'Scanned PDF detection: < 100 chars/page → ocr_required: true, parse_status: partial',
      specialCode: 'pdf.ts:93–105',
      confidence: '1.0 native text · 0–0.3 scanned · 0.0 failed',
      color: C.accent,
    },
    {
      name: 'DOCX', file: 'src/parsers/docx.ts',
      lib: 'mammoth + turndown',
      why: 'mammoth converts DOCX→HTML preserving heading hierarchy. turndown converts HTML→Markdown — the chunker\'s native format.',
      preserves: ['Headings (H1–H6)', 'Paragraphs', 'Bold/italic inline', 'Ordered & unordered lists'],
      loses: ['Complex table layouts', 'Inline images', 'Headers & footers', 'Comments'],
      special: 'Two-step conversion keeps heading structure intact for the chunker\'s heading-boundary split',
      specialCode: 'docx.ts',
      confidence: '1.0 success · 0.0 failed',
      color: C.green,
    },
    {
      name: 'PPTX', file: 'src/parsers/pptx.ts',
      lib: 'jszip + xml2js',
      why: 'A PPTX is a ZIP of XML. Parsing directly avoids a LibreOffice or COM dependency that would complicate deployment.',
      preserves: ['Slide text content', 'Tables', 'Speaker notes', 'Slide numbers'],
      loses: ['Visual layout', 'Embedded images', 'Animations', 'Charts'],
      special: 'getText() helper handles both plain strings and {_: string, $: attrs} xml2js node shapes',
      specialCode: 'pptx.ts getText()',
      confidence: '1.0 success · 0.5 partial · 0.0 failed',
      color: C.yellow,
    },
    {
      name: 'Text / VTT', file: 'src/parsers/text.ts + vtt.ts',
      lib: 'none / regex',
      why: 'Plain text is already the target format — zero transformation needed. VTT/SRT timestamps and speaker labels are preserved as Markdown structure.',
      preserves: ['All content', 'VTT: timestamps + speaker labels'],
      loses: ['VTT: binary cue settings', 'Styling tags'],
      special: 'VTT speaker labels become Markdown bold headings → chunker preserves speaker context',
      specialCode: 'vtt.ts',
      confidence: '1.0 always (content is deterministic)',
      color: C.purple,
    },
  ];

  parsers.forEach((p, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = 0.5 + col * 6.5;
    const y = 1.15 + row * 2.95;

    card(s, x, y, 6.25, 2.8);
    s.addShape(pptx.ShapeType.rect, { x, y, w: 6.25, h: 0.38, fill: { color: tint(p.color, 0.13) }, line: { type: 'none' } });
    s.addText(p.name, { x: x + 0.15, y: y + 0.05, w: 2, h: 0.28, fontSize: 13, bold: true, color: p.color, fontFace: 'Segoe UI' });
    s.addText(p.lib,  { x: x + 2.2, y: y + 0.05, w: 2.5, h: 0.28, fontSize: 9, color: C.muted, fontFace: 'Consolas' });
    codeRef(s, x + 4.0, y + 0.06, 2.1, p.file);

    s.addText('Why: ', { x: x + 0.15, y: y + 0.45, w: 0.55, h: 0.3, fontSize: 9.5, bold: true, color: p.color, fontFace: 'Segoe UI' });
    s.addText(p.why,  { x: x + 0.68, y: y + 0.45, w: 5.42, h: 0.55, fontSize: 9.5, color: C.text, fontFace: 'Segoe UI' });

    s.addText('Preserves: ' + p.preserves.join(' · '), { x: x + 0.15, y: y + 1.05, w: 5.95, h: 0.32, fontSize: 9, color: C.green, fontFace: 'Segoe UI' });
    s.addText('Loses: '     + p.loses.join(' · '),     { x: x + 0.15, y: y + 1.35, w: 5.95, h: 0.32, fontSize: 9, color: C.red,   fontFace: 'Segoe UI' });

    s.addText(p.special, { x: x + 0.15, y: y + 1.72, w: 5.95, h: 0.42, fontSize: 9, color: C.yellow, fontFace: 'Segoe UI', italic: true });
    codeRef(s, x + 0.15, y + 2.17, 3.0, p.specialCode);
    s.addText('Confidence: ' + p.confidence, { x: x + 3.25, y: y + 2.17, w: 2.85, h: 0.28, fontSize: 8.5, color: C.muted, fontFace: 'Segoe UI', align: 'right' });
  });
}

// ─── SLIDE 6 — Parsers: Web, YouTube, Media ───────────────────────────────────
{
  const s = slide('Stage 2: Format-Specific Parsers — Live Sources', 'Web · YouTube · Audio/Video');

  const parsers = [
    {
      name: 'Web', file: 'src/parsers/web.ts',
      lib: 'Jina Reader (r.jina.ai)',
      color: C.accent,
      why: 'Prepending r.jina.ai/ to any URL returns clean Markdown without running a headless browser or parsing raw HTML — no API key, no infrastructure.',
      preserves: ['Main article text', 'Headings', 'Links'],
      loses: ['Navigation', 'Ads', 'Dynamic/JS-rendered content'],
      special: 'No API key needed. Trade-off: Jina\'s availability is external. Rate limits exist at high volume.',
      confidence: '0.8 success · 0.3 short/empty page · 0.0 failed',
      specialCode: 'web.ts',
      llm: false,
    },
    {
      name: 'YouTube', file: 'src/parsers/youtube.ts',
      lib: 'youtube-transcript',
      color: C.red,
      why: 'When YouTube already has a transcript (auto-generated or manual), fetching it is instant, free, and higher quality than Whisper on compressed web video.',
      preserves: ['Full transcript text', 'Start timestamps (30-second blocks)'],
      loses: ['Speaker diarisation', 'Chapter markers', 'End timestamps'],
      special: 'Fallback: surfaces a ready-to-run yt-dlp command in warnings[] instead of silently failing → operator can download audio and re-ingest via MediaParser',
      confidence: '1.0 success · 0.5 empty · 0.0 failed',
      specialCode: 'youtube.ts:158–165',
      llm: false,
    },
    {
      name: 'Audio / Video', file: 'src/parsers/media.ts',
      lib: 'OpenAI Whisper API',
      color: C.green,
      why: 'Audio has no deterministic text representation. Whisper achieves near-human accuracy on English speech and handles accented speech and technical terms.',
      preserves: ['Full spoken content', 'Segment-level timestamps'],
      loses: ['Speaker diarisation', 'Non-speech audio', 'Visual content (slides, screen)'],
      special: '25 MB API limit → surfaces ffmpeg split command in warnings[]. Optional fluent-ffmpeg handles format conversion (mkv/mov/avi) automatically.',
      confidence: '1.0 non-empty · 0.5 empty · 0.0 failed',
      specialCode: 'media.ts:156–166',
      llm: true,
    },
  ];

  parsers.forEach((p, i) => {
    const x = 0.5 + i * 4.3;
    const y = 1.15;

    card(s, x, y, 4.1, 5.7);
    s.addShape(pptx.ShapeType.rect, { x, y, w: 4.1, h: 0.38, fill: { color: tint(p.color, 0.13) }, line: { type: 'none' } });
    s.addText(p.name, { x: x + 0.15, y: y + 0.05, w: 2.5, h: 0.28, fontSize: 13, bold: true, color: p.color, fontFace: 'Segoe UI' });
    codeRef(s, x + 0.15, y + 0.44, 3.75, p.file);

    s.addText('Library: ' + p.lib, { x: x + 0.15, y: y + 0.8, w: 3.75, h: 0.28, fontSize: 9, color: C.muted, fontFace: 'Segoe UI' });

    s.addText('Why:', { x: x + 0.15, y: y + 1.14, w: 0.45, h: 0.28, fontSize: 9.5, bold: true, color: p.color, fontFace: 'Segoe UI' });
    s.addText(p.why, { x: x + 0.58, y: y + 1.14, w: 3.38, h: 0.85, fontSize: 9.5, color: C.text, fontFace: 'Segoe UI' });

    s.addText('✓ ' + p.preserves.join('\n✓ '), { x: x + 0.15, y: y + 2.08, w: 3.75, h: 0.65, fontSize: 9, color: C.green, fontFace: 'Segoe UI' });
    s.addText('✗ ' + p.loses.join('\n✗ '),     { x: x + 0.15, y: y + 2.78, w: 3.75, h: 0.65, fontSize: 9, color: C.red,   fontFace: 'Segoe UI' });

    s.addText(p.special, { x: x + 0.15, y: y + 3.5, w: 3.75, h: 0.9, fontSize: 9, color: C.yellow, fontFace: 'Segoe UI', italic: true });
    codeRef(s, x + 0.15, y + 4.48, 3.0, p.specialCode);

    s.addText('Confidence: ' + p.confidence, { x: x + 0.15, y: y + 4.84, w: 3.75, h: 0.3, fontSize: 8.5, color: C.muted, fontFace: 'Segoe UI' });

    if (p.llm) {
      s.addShape(pptx.ShapeType.roundRect, { x: x + 2.4, y: y + 0.06, w: 1.55, h: 0.26, rectRadius: 0.08, fill: { color: tint(C.yellow, 0.20) }, line: { color: C.yellow, width: 0.75 } });
      s.addText('LLM used here', { x: x + 2.4, y: y + 0.06, w: 1.55, h: 0.26, fontSize: 8, bold: true, color: C.yellow, align: 'center', fontFace: 'Segoe UI' });
    }
  });
}

// ─── SLIDE 7 — LLM Usage Policy ──────────────────────────────────────────────
{
  const s = slide('LLM Usage — Where, Why, and What Was Rejected', 'Every reach for an LLM must be justified');

  // Whisper box (green — approved)
  card(s, 0.5, 1.15, 5.8, 3.1, '1A2A1A');
  s.addShape(pptx.ShapeType.rect, { x: 0.5, y: 1.15, w: 5.8, h: 0.38, fill: { color: tint(C.green, 0.20) }, line: { type: 'none' } });
  s.addText('✓ Approved: OpenAI Whisper (audio/video)', { x: 0.7, y: 1.2, w: 5.4, h: 0.3, fontSize: 12, bold: true, color: C.green, fontFace: 'Segoe UI' });
  s.addText('Why it\'s justified:', { x: 0.7, y: 1.62, w: 5.4, h: 0.28, fontSize: 10, bold: true, color: C.text, fontFace: 'Segoe UI' });
  s.addText('Audio and video have no deterministic text representation. There is no "read the bytes and get text" path for speech. Whisper is scoped: it only runs on media files, only produces a transcript, and does not summarise or interpret.', {
    x: 0.7, y: 1.9, w: 5.4, h: 1.0, fontSize: 10, color: C.text, fontFace: 'Segoe UI',
  });
  codeRef(s, 0.7, 2.96, 3.0, 'media.ts:13–18 (rationale comment)');

  // Rejected LLM uses
  card(s, 6.6, 1.15, 6.2, 3.1, '2A1A1A');
  s.addShape(pptx.ShapeType.rect, { x: 6.6, y: 1.15, w: 6.2, h: 0.38, fill: { color: tint(C.red, 0.13) }, line: { type: 'none' } });
  s.addText('✗ Rejected (deferred to optional post-processing)', { x: 6.8, y: 1.2, w: 5.8, h: 0.3, fontSize: 12, bold: true, color: C.red, fontFace: 'Segoe UI' });

  const rejected = [
    { use: 'PDF table reconstruction', reason: 'Adds latency/cost; deferred until evaluation shows table loss harms proposal quality', src: 'pdf.ts:29–31' },
    { use: 'YouTube caption cleanup', reason: 'Auto-captions contain errors but cleanup cost is unconditional; defer to optional pass', src: 'youtube.ts:30–32' },
    { use: 'Web page summarisation', reason: 'Jina Reader returns clean Markdown deterministically; LLM would add non-reproducible variance', src: 'web.ts' },
  ];
  rejected.forEach((r, i) => {
    const y = 1.62 + i * 0.82;
    s.addText('✗ ' + r.use, { x: 6.8, y, w: 5.8, h: 0.28, fontSize: 10.5, bold: true, color: C.red, fontFace: 'Segoe UI' });
    s.addText(r.reason, { x: 6.8, y: y + 0.27, w: 5.5, h: 0.32, fontSize: 9.5, color: C.muted, fontFace: 'Segoe UI' });
    codeRef(s, 6.8, y + 0.58, 2.5, r.src);
  });

  // General principle
  card(s, 0.5, 4.45, 12.3, 0.95, '1A1A2A');
  s.addText('General Principle', { x: 0.7, y: 4.52, w: 3, h: 0.3, fontSize: 11, bold: true, color: C.yellow, fontFace: 'Segoe UI' });
  s.addText('Use a deterministic parser wherever one exists. Reach for an LLM only when there is no deterministic path and the LLM is the best available tool for that specific sub-problem. When you do, write down exactly why — that reason becomes part of the permanent design record.', {
    x: 0.7, y: 4.82, w: 11.9, h: 0.5, fontSize: 10, color: C.text, fontFace: 'Segoe UI',
  });

  // Confidence score rubric
  s.addText('Confidence Score Rubric (stored in every chunk\'s frontmatter)', {
    x: 0.5, y: 5.58, w: 12.3, h: 0.3, fontSize: 11, bold: true, color: C.accent, fontFace: 'Segoe UI',
  });
  const rubric = [
    { score: '1.0', desc: 'Clean native text: digital PDF, DOCX, PPTX, VTT', color: C.green },
    { score: '0.5–0.9', desc: 'Degraded: truncated web page, sparse transcript, short video', color: C.yellow },
    { score: '< 0.5', desc: 'Low quality: scanned PDF, near-empty extraction', color: C.red },
    { score: '0.0', desc: 'Parse failure: exception thrown, API unavailable', color: C.red },
  ];
  rubric.forEach((r, i) => {
    const x = 0.5 + i * 3.1;
    card(s, x, 5.95, 3.0, 0.9);
    s.addText(r.score, { x: x + 0.1, y: 5.98, w: 2.8, h: 0.38, fontSize: 16, bold: true, color: r.color, align: 'center', fontFace: 'Segoe UI' });
    s.addText(r.desc,  { x: x + 0.1, y: 6.36, w: 2.8, h: 0.44, fontSize: 8.5, color: C.muted, align: 'center', fontFace: 'Segoe UI' });
  });
  codeRef(s, 9.7, 5.95, 3.1, 'types.ts:139–151 (confidence_score)');
}

// ─── SLIDE 8 — Semantic Chunking ──────────────────────────────────────────────
{
  const s = slide('Stage 3: Semantic Chunking', 'src/chunker.ts — heading-boundary split, 1750 tokens, 12% overlap');

  // Left: the algorithm
  card(s, 0.5, 1.15, 6.0, 5.6);
  s.addText('Chunking Algorithm', { x: 0.7, y: 1.22, w: 5.6, h: 0.32, fontSize: 12, bold: true, color: C.yellow, fontFace: 'Segoe UI' });

  const steps = [
    { n: '1', t: 'splitIntoSections()', d: 'Split Markdown at heading boundaries (# through ######). Each heading opens a new section — headings always start a chunk.', c: 'chunker.ts:52' },
    { n: '2', t: 'Greedy accumulation', d: 'Sections are merged into a chunk until adding the next section would exceed targetTokens (1750).', c: 'chunker.ts:197–219' },
    { n: '3', t: 'splitByParagraphs()', d: 'Fallback for oversized sections (no sub-headings). Splits at double-newline boundaries. Never mid-sentence.', c: 'chunker.ts:84' },
    { n: '4', t: 'applyOverlap()', d: 'Prepends the tail of the previous chunk (~12% of its tokens) to each successive chunk. O(n) via 4 chars ≈ 1 token approximation.', c: 'chunker.ts:114' },
    { n: '5', t: 'Metadata attachment', d: 'chunk_index, total_chunks, chunk_id (deterministic), section_title, token_count, word_count added to every chunk.', c: 'chunker.ts:229–240' },
  ];
  steps.forEach((st, i) => {
    const y = 1.62 + i * 0.98;
    s.addShape(pptx.ShapeType.roundRect, { x: 0.7, y: y + 0.04, w: 0.36, h: 0.36, rectRadius: 0.18, fill: { color: C.yellow }, line: { type: 'none' } });
    s.addText(st.n, { x: 0.7, y: y + 0.04, w: 0.36, h: 0.36, fontSize: 11, bold: true, color: C.bg, align: 'center', fontFace: 'Segoe UI' });
    s.addText(st.t, { x: 1.14, y, w: 4.5, h: 0.28, fontSize: 10.5, bold: true, color: C.text, fontFace: 'Consolas' });
    s.addText(st.d, { x: 1.14, y: y + 0.28, w: 5.1, h: 0.4, fontSize: 9.5, color: C.muted, fontFace: 'Segoe UI' });
    codeRef(s, 1.14, y + 0.68, 2.2, st.c);
  });

  // Right: the three decisions
  card(s, 6.8, 1.15, 6.0, 2.7);
  s.addText('Why 1750 Tokens?', { x: 7.0, y: 1.22, w: 5.6, h: 0.32, fontSize: 12, bold: true, color: C.yellow, fontFace: 'Segoe UI' });
  const tokenReasons = [
    'Fits all major embedding models (ada-002, text-embedding-3-small: 8192 token context)',
    'Large enough to contain a complete thought — too small → retrieval returns fragments',
    'Leaves headroom for the YAML frontmatter prepended when the chunk is sent to a downstream LLM',
    'Configurable via IngestOptions.chunk_target_tokens — not hardcoded',
  ];
  const tRows = tokenReasons.map(r => ({ text: r, options: { fontSize: 10, color: C.text, fontFace: 'Segoe UI', bullet: { type: 'bullet', characterCode: '25B6', color: C.yellow }, paraSpaceAfter: 6 } }));
  s.addText(tRows, { x: 7.0, y: 1.6, w: 5.6, h: 2.1, valign: 'top' });
  codeRef(s, 7.0, 3.68, 3.0, 'chunker.ts:7–14 (rationale comment)');

  card(s, 6.8, 4.0, 6.0, 1.4);
  s.addText('Why 12% Overlap?', { x: 7.0, y: 4.07, w: 5.6, h: 0.3, fontSize: 12, bold: true, color: C.yellow, fontFace: 'Segoe UI' });
  s.addText('Sentences spanning a chunk boundary appear in both neighbours — prevents retrieval from returning a chunk that starts mid-argument. 10–15% is the empirically accepted RAG range; 12% sits in the middle. Configurable via chunk_overlap_pct.', {
    x: 7.0, y: 4.4, w: 5.6, h: 0.75, fontSize: 10, color: C.text, fontFace: 'Segoe UI',
  });
  codeRef(s, 7.0, 5.24, 3.0, 'chunker.ts:20–25 (rationale comment)');

  card(s, 6.8, 5.55, 6.0, 1.2);
  s.addText('Why Heading Boundaries First?', { x: 7.0, y: 5.62, w: 5.6, h: 0.3, fontSize: 12, bold: true, color: C.yellow, fontFace: 'Segoe UI' });
  s.addText('Headings are the strongest semantic signal in structured documents. Splitting there preserves topical coherence. Paragraph splitting is the fallback for long prose sections without sub-headings (e.g., regulatory RFP body text).', {
    x: 7.0, y: 5.95, w: 5.6, h: 0.65, fontSize: 10, color: C.text, fontFace: 'Segoe UI',
  });
  codeRef(s, 7.0, 6.65, 3.0, 'chunker.ts:15–19 (rationale comment)');
}

// ─── SLIDE 9 — YAML Frontmatter & Metadata ───────────────────────────────────
{
  const s = slide('Stage 4: YAML Frontmatter — Minimum Viable Metadata', 'src/store.ts · src/types.ts:50 — IngestMetadata');

  // Left: metadata fields table
  card(s, 0.5, 1.15, 7.1, 5.7);
  s.addText('IngestMetadata Fields', { x: 0.7, y: 1.22, w: 6.7, h: 0.32, fontSize: 12, bold: true, color: C.purple, fontFace: 'Segoe UI' });

  const groups = [
    { group: 'Identity', color: C.accent, fields: [
      { f: 'source_file', d: 'Links chunk back to origin without re-reading the body' },
      { f: 'source_type', d: 'Format detected by the router (pdf, docx, youtube…)' },
      { f: 'ingested_at', d: 'ISO-8601 timestamp — enables audit trails' },
    ]},
    { group: 'Scoping', color: C.green, fields: [
      { f: 'project_id', d: 'Groups all chunks from one engagement; used as directory name' },
      { f: 'client_id', d: 'Multi-tenant filtering — in frontmatter so search skips opening body' },
    ]},
    { group: 'Position', color: C.yellow, fields: [
      { f: 'chunk_index', d: 'Zero-based position within source — enables ordered reassembly' },
      { f: 'total_chunks', d: 'Total chunk count from this source' },
      { f: 'chunk_id', d: 'Deterministic: <source>_chunk_NNNN — deduplication on re-ingest' },
    ]},
    { group: 'Quality', color: C.red, fields: [
      { f: 'parse_status', d: 'success | partial | failed — drives automated triage' },
      { f: 'confidence_score', d: '0.0–1.0 — per-chunk so retrieval can weight without a manifest lookup' },
      { f: 'ocr_required?', d: 'Scanned PDF flag — signals OCR pipeline needed' },
      { f: 'warnings?', d: 'Human-readable parse warnings forwarded to every chunk' },
    ]},
    { group: 'Context', color: C.purple, fields: [
      { f: 'section_title?', d: 'First heading in chunk — navigation UIs without loading body' },
      { f: 'parser_used?', d: 'Set by orchestrator (not parser) — keeps parsers stateless' },
      { f: 'token_count?', d: 'Confirms chunker hit its target; used by downstream LLM prompting' },
    ]},
  ];

  let rowY = 1.6;
  groups.forEach(g => {
    s.addText(g.group, { x: 0.7, y: rowY, w: 1.0, h: 0.24, fontSize: 9, bold: true, color: g.color, fontFace: 'Segoe UI' });
    rowY += 0.24;
    g.fields.forEach(f => {
      s.addText(f.f, { x: 0.7, y: rowY, w: 2.1, h: 0.26, fontSize: 9.5, color: g.color, fontFace: 'Consolas' });
      s.addText(f.d, { x: 2.9, y: rowY, w: 4.55, h: 0.26, fontSize: 9.5, color: C.muted, fontFace: 'Segoe UI' });
      rowY += 0.27;
    });
    rowY += 0.06;
  });

  // Right: decisions + sample output
  card(s, 7.9, 1.15, 5.0, 2.5);
  s.addText('Design Decisions', { x: 8.1, y: 1.22, w: 4.6, h: 0.32, fontSize: 12, bold: true, color: C.purple, fontFace: 'Segoe UI' });

  const decs = [
    { t: 'No index signature', d: 'IngestMetadata has no [key: string]: unknown — avoids widening every named field to unknown. New fields must be intentionally added.', c: 'types.ts:9–14' },
    { t: 'One file per chunk', d: 'Retrieval systems operate at chunk level. Independent files allow incremental ingestion and targeted deletion.', c: 'store.ts:58–64' },
    { t: 'Metadata in frontmatter', d: 'Retrieval can filter by project_id, client_id, parse_status, confidence without opening the chunk body.', c: 'store.ts:6–16' },
  ];
  decs.forEach((d, i) => {
    const y = 1.6 + i * 0.68;
    s.addText('▸ ' + d.t, { x: 8.1, y, w: 4.6, h: 0.26, fontSize: 10.5, bold: true, color: C.purple, fontFace: 'Segoe UI' });
    s.addText(d.d, { x: 8.1, y: y + 0.25, w: 4.6, h: 0.3, fontSize: 9.5, color: C.text, fontFace: 'Segoe UI' });
    codeRef(s, 8.1, y + 0.55, 2.5, d.c);
  });

  // Sample frontmatter block
  card(s, 7.9, 3.85, 5.0, 2.6, '1C2128');
  s.addText('Sample Output Chunk', { x: 8.1, y: 3.9, w: 4.6, h: 0.28, fontSize: 10, bold: true, color: C.purple, fontFace: 'Segoe UI' });
  const sample = `---
source_file: "rfp_2026.pdf"
source_type: "pdf"
project_id:  "proj_rfp_001"
client_id:   "client_doe"
chunk_index: 3
total_chunks: 18
chunk_id:    "rfp_2026_chunk_0003"
section_title: "Evaluation Criteria"
parse_status: "success"
confidence_score: 0.97
token_count: 1742
parser_used: "PdfParser"
---

## Evaluation Criteria
Proposals will be evaluated on...`;
  s.addText(sample, {
    x: 8.0, y: 4.2, w: 4.8, h: 2.15,
    fontSize: 7.5, color: C.green, fontFace: 'Consolas', valign: 'top',
  });
}

// ─── SLIDE 10 — Store & Manifest ──────────────────────────────────────────────
{
  const s = slide('Stage 5: Document Store + Parse Manifest', 'src/store.ts — Markdown files · manifest.json');

  // Left: directory layout + store decisions
  card(s, 0.5, 1.15, 5.8, 5.7);
  s.addText('Directory Layout', { x: 0.7, y: 1.22, w: 5.4, h: 0.3, fontSize: 12, bold: true, color: C.accent, fontFace: 'Segoe UI' });
  const layout = `documents/
  └── proj_rfp_001/
        ├── rfp_2026_chunk_0000.md
        ├── rfp_2026_chunk_0001.md
        ├── …
        ├── meeting_notes_chunk_0000.md
        └── manifest.json`;
  s.addText(layout, {
    x: 0.7, y: 1.6, w: 5.4, h: 1.6,
    fontSize: 9.5, color: C.green, fontFace: 'Consolas',
  });
  codeRef(s, 0.7, 3.22, 3.0, 'store.ts:17–28 (layout comment)');

  s.addText('Store Design Decisions', { x: 0.7, y: 3.6, w: 5.4, h: 0.3, fontSize: 12, bold: true, color: C.accent, fontFace: 'Segoe UI' });
  const storeDecs = [
    { t: 'Markdown + YAML frontmatter', d: 'Human-readable, git-diffable, compatible with Jekyll/Hugo/Obsidian. No database client needed.' },
    { t: 'Zero-padded chunk index', d: 'Lexicographically ordered filenames — shell glob * returns chunks in document order.' },
    { t: 'Project-scoped subdirectory', d: 'Multi-tenant isolation. sanitize() ensures filesystem-safe names across Win/Mac/Linux.' },
    { t: 'S3-ready module boundary', d: 'Swapping this module (no other changes needed) replaces local fs with S3 or a vector store.' },
  ];
  storeDecs.forEach((d, i) => {
    const y = 3.96 + i * 0.72;
    s.addText('▸ ' + d.t, { x: 0.7, y, w: 5.4, h: 0.26, fontSize: 10, bold: true, color: C.text, fontFace: 'Segoe UI' });
    s.addText(d.d, { x: 0.7, y: y + 0.25, w: 5.4, h: 0.38, fontSize: 9.5, color: C.muted, fontFace: 'Segoe UI' });
  });

  // Right: manifest
  card(s, 6.6, 1.15, 6.2, 3.0);
  s.addText('Parse Status Manifest', { x: 6.8, y: 1.22, w: 5.8, h: 0.3, fontSize: 12, bold: true, color: C.green, fontFace: 'Segoe UI' });
  const manifestSample = `{
  "project_id": "proj_rfp_001",
  "generated_at": "2026-03-18T14:22:00Z",
  "total_files": 8,
  "success_count": 6,
  "partial_count": 1,
  "failed_count": 1,
  "entries": [
    { "source": "rfp_2026.pdf",
      "parse_status": "success",
      "chunks_written": 18 },
    { "source": "scan.pdf",
      "parse_status": "partial",
      "warnings": ["Sparse text..."] }
  ]
}`;
  s.addText(manifestSample, { x: 6.8, y: 1.6, w: 5.8, h: 2.35, fontSize: 8, color: C.green, fontFace: 'Consolas' });
  codeRef(s, 6.8, 3.97, 2.5, 'types.ts:228 ParseManifest');

  card(s, 6.6, 4.35, 6.2, 2.5);
  s.addText('Manifest Design Decisions', { x: 6.8, y: 4.42, w: 5.8, h: 0.3, fontSize: 12, bold: true, color: C.green, fontFace: 'Segoe UI' });
  const mDecs = [
    { t: 'JSON over Markdown', d: 'Manifests are consumed programmatically by retry scripts and dashboards. JSON is schema-validatable and machine-readable without a parser.' },
    { t: 'Overwrite, never append', d: 'A manifest represents current batch state, not history. Historical records belong in CloudWatch/Datadog — not a file that grows unboundedly.' },
    { t: 'Written even on total failure', d: 'An all-failed manifest is still valuable diagnostic data. Operators know exactly what failed and can build a retry list from failed entries.' },
    { t: 'Collocated with chunks', d: '<outputDir>/<project_id>/manifest.json lives alongside the chunk files it describes. Relative paths remain valid as long as directory structure is preserved.' },
  ];
  mDecs.forEach((d, i) => {
    const y = 4.8 + i * 0.58;
    s.addText('▸ ' + d.t, { x: 6.8, y, w: 5.8, h: 0.24, fontSize: 10, bold: true, color: C.text, fontFace: 'Segoe UI' });
    s.addText(d.d, { x: 6.8, y: y + 0.22, w: 5.8, h: 0.3, fontSize: 9, color: C.muted, fontFace: 'Segoe UI' });
  });
}

// ─── SLIDE 11 — Orchestrator: ingest() & ingestBatch() ───────────────────────
{
  const s = slide('Orchestrator: ingest() and ingestBatch()', 'src/index.ts — never throws, bounded concurrency, deterministic IDs');

  // ingest() flow
  card(s, 0.5, 1.15, 5.8, 4.5);
  s.addText('ingest(source, options)', { x: 0.7, y: 1.22, w: 5.4, h: 0.32, fontSize: 12, bold: true, color: C.accent, fontFace: 'Consolas' });

  const flow = [
    { step: '1', label: 'route(source)', detail: 'Detect format → return parser instance + detectedType', code: 'index.ts:102' },
    { step: '2', label: 'parser.parse()', detail: 'Extract raw content into ParsedDocument', code: 'index.ts:107' },
    { step: '3', label: 'Inject parser_used', detail: 'Set after parsing — keeps parsers stateless', code: 'index.ts:111' },
    { step: '4', label: 'chunk(parsed)', detail: 'Split into token-bounded, overlapping ChunkedDocuments', code: 'index.ts:114' },
    { step: '5', label: 'save(chunks)', detail: 'Write .md files; return written paths', code: 'index.ts:117' },
    { step: '6', label: 'return IngestResult', detail: 'Never throws — any exception becomes parse_status: failed', code: 'index.ts:130–143' },
  ];

  flow.forEach((f, i) => {
    const y = 1.62 + i * 0.62;
    s.addShape(pptx.ShapeType.roundRect, { x: 0.7, y: y + 0.04, w: 0.32, h: 0.32, rectRadius: 0.16, fill: { color: C.accent }, line: { type: 'none' } });
    s.addText(f.step,   { x: 0.7, y: y + 0.04, w: 0.32, h: 0.32, fontSize: 10, bold: true, color: C.bg, align: 'center', fontFace: 'Segoe UI' });
    s.addText(f.label,  { x: 1.1, y, w: 4.9, h: 0.26, fontSize: 10.5, bold: true, color: C.text, fontFace: 'Consolas' });
    s.addText(f.detail, { x: 1.1, y: y + 0.25, w: 4.9, h: 0.24, fontSize: 9.5, color: C.muted, fontFace: 'Segoe UI' });
    codeRef(s, 1.1, y + 0.48, 2.2, f.code);
    // connector line
    if (i < flow.length - 1) {
      s.addShape(pptx.ShapeType.rect, { x: 0.84, y: y + 0.36, w: 0.03, h: 0.26, fill: { color: C.muted }, line: { type: 'none' } });
    }
  });

  s.addText('Error boundary: try/catch wraps entire pipeline. Partial failures produce an IngestResult with parse_status: "failed" — callers never need their own try/catch.', {
    x: 0.7, y: 5.45, w: 5.4, h: 0.55, fontSize: 9.5, color: C.yellow, fontFace: 'Segoe UI', italic: true,
  });
  codeRef(s, 0.7, 6.0, 3.0, 'index.ts:14–18 (design decisions comment)');

  // ingestBatch()
  card(s, 6.6, 1.15, 6.2, 4.5);
  s.addText('ingestBatch(sources, options, concurrency=3)', { x: 6.8, y: 1.22, w: 5.8, h: 0.32, fontSize: 10, bold: true, color: C.green, fontFace: 'Consolas' });

  s.addText('Bounded Concurrency Pattern', { x: 6.8, y: 1.65, w: 5.8, h: 0.28, fontSize: 11, bold: true, color: C.text, fontFace: 'Segoe UI' });
  const concCode = `for (let i = 0; i < sources.length; i += concurrency) {
  const batch = sources.slice(i, i + concurrency);
  const results = await Promise.all(
    batch.map(s => ingest(s, options))
  );
  allResults.push(...results);
}`;
  card(s, 6.8, 1.98, 5.8, 1.3, '1C2128');
  s.addText(concCode, { x: 6.9, y: 2.0, w: 5.6, h: 1.26, fontSize: 8.5, color: C.green, fontFace: 'Consolas' });
  codeRef(s, 6.8, 3.32, 2.5, 'index.ts:179–183');

  const batchDecs = [
    { t: 'Why bounded concurrency?', d: 'Unconstrained parallelism risks exhausting file handles, Whisper/Jina rate limits, and memory on large batches. Default 3 is conservative and production-safe.' },
    { t: 'Manifest written after all sources', d: 'Not per-file — the manifest describes a complete, consistent snapshot. A partial manifest would be misleading.' },
    { t: 'Deterministic chunk_id prevents duplicates', d: 'Re-running ingestBatch() on the same sources produces the same chunk_id values. Vector store upsert skips previously-ingested chunks.' },
  ];
  batchDecs.forEach((d, i) => {
    const y = 3.65 + i * 0.75;
    s.addText('▸ ' + d.t, { x: 6.8, y, w: 5.8, h: 0.26, fontSize: 10, bold: true, color: C.green, fontFace: 'Segoe UI' });
    s.addText(d.d, { x: 6.8, y: y + 0.25, w: 5.8, h: 0.42, fontSize: 9.5, color: C.muted, fontFace: 'Segoe UI' });
  });

  // Retry strategy
  card(s, 0.5, 6.1, 12.3, 0.8, '1A2A1A');
  s.addText('Retry Strategy:', { x: 0.7, y: 6.16, w: 1.5, h: 0.3, fontSize: 10, bold: true, color: C.green, fontFace: 'Segoe UI' });
  s.addText('Filter manifest entries where parse_status === "failed" → re-run ingestBatch() with only those sources. Deterministic chunk_id prevents duplicates from accumulating in the store.', {
    x: 2.2, y: 6.16, w: 10.4, h: 0.58, fontSize: 9.5, color: C.text, fontFace: 'Segoe UI',
  });
}

// ─── SLIDE 12 — Failure Handling ──────────────────────────────────────────────
{
  const s = slide('Failure Handling & Recovery', 'No file ever halts the batch — every failure surfaces a recovery path');

  // ParseStatus definitions
  card(s, 0.5, 1.15, 12.3, 1.5);
  s.addText('Parse Status Definitions', { x: 0.7, y: 1.22, w: 11.9, h: 0.3, fontSize: 12, bold: true, color: C.accent, fontFace: 'Segoe UI' });

  const statuses = [
    { s: 'success', color: C.green,  d: 'All content extracted cleanly. Confidence ≥ 0.9.' },
    { s: 'partial', color: C.yellow, d: 'Some content extracted; warnings explain what was lost. Example: scanned PDF flagged with ocr_required: true.' },
    { s: 'failed',  color: C.red,    d: 'No usable content. Human review or retry required. Chunk still written to store for manifest visibility.' },
  ];
  statuses.forEach((st, i) => {
    const x = 0.7 + i * 4.0;
    s.addShape(pptx.ShapeType.roundRect, { x, y: 1.56, w: 3.7, h: 0.36, rectRadius: 0.08, fill: { color: tint(st.color, 0.13) }, line: { color: st.color, width: 1 } });
    s.addText(st.s, { x, y: 1.56, w: 1.3, h: 0.36, fontSize: 11, bold: true, color: st.color, align: 'center', fontFace: 'Consolas', valign: 'middle' });
    s.addText(st.d, { x: x + 1.35, y: 1.56, w: 2.3, h: 0.36, fontSize: 9, color: C.muted, fontFace: 'Segoe UI', valign: 'middle' });
  });
  codeRef(s, 0.7, 2.52, 2.5, 'types.ts:36 ParseStatus');

  // Failure scenarios table
  s.addText('Failure Scenarios & Recovery Paths', { x: 0.5, y: 2.85, w: 12.3, h: 0.32, fontSize: 12, bold: true, color: C.accent, fontFace: 'Segoe UI' });

  const scenarios = [
    { scenario: 'Corrupt / password-protected PDF', status: 'failed', recovery: 'PdfParser catches exception → warnings["PDF parse failed: ..."] → operator removes/replaces file', code: 'pdf.ts:110–114' },
    { scenario: 'Scanned PDF (image-only)',          status: 'partial', recovery: 'ocr_required: true flagged in frontmatter → route to Tesseract/Textract → re-ingest cleaned file', code: 'pdf.ts:93–105' },
    { scenario: 'YouTube transcript unavailable',    status: 'failed', recovery: 'yt-dlp command surfaced in warnings[] → download audio → re-ingest via MediaParser', code: 'youtube.ts:158–165' },
    { scenario: 'Audio file > 25 MB',               status: 'failed', recovery: 'ffmpeg split command in warnings[] → segment into parts → re-ingest each part', code: 'media.ts:156–166' },
    { scenario: 'Unsupported file extension',        status: 'failed', recovery: 'route() throws with extension + supported list + registerParser() hint', code: 'router.ts:125–131' },
    { scenario: 'Network error (web/YouTube)',       status: 'failed', recovery: 'Exception caught in orchestrator → parse_status: failed with error message → retry from manifest', code: 'index.ts:130–143' },
  ];

  scenarios.forEach((sc, i) => {
    const y = 3.28 + i * 0.62;
    const statusColor = sc.status === 'failed' ? C.red : C.yellow;
    card(s, 0.5, y, 12.3, 0.56);
    s.addShape(pptx.ShapeType.roundRect, { x: 0.6, y: y + 0.1, w: 1.2, h: 0.3, rectRadius: 0.06, fill: { color: tint(statusColor, 0.20) }, line: { color: statusColor, width: 0.5 } });
    s.addText(sc.status, { x: 0.6, y: y + 0.1, w: 1.2, h: 0.3, fontSize: 8.5, color: statusColor, align: 'center', fontFace: 'Consolas', valign: 'middle' });
    s.addText(sc.scenario, { x: 1.9, y: y + 0.04, w: 3.2, h: 0.26, fontSize: 9.5, bold: true, color: C.text, fontFace: 'Segoe UI' });
    s.addText(sc.recovery, { x: 1.9, y: y + 0.28, w: 3.2, h: 0.24, fontSize: 8.5, color: C.muted, fontFace: 'Segoe UI' });
    s.addText('→ ' + sc.recovery.split('→').slice(-1)[0].trim(), { x: 5.2, y: y + 0.1, w: 6.8, h: 0.36, fontSize: 9.5, color: C.text, fontFace: 'Segoe UI', valign: 'middle' });
    codeRef(s, 11.9, y + 0.16, 0.85, sc.code.split(':')[1] ? sc.code : '');
    s.addText(sc.code, { x: 10.9, y: y + 0.16, w: 1.8, h: 0.26, fontSize: 8, color: C.purple, fontFace: 'Consolas', align: 'right' });
  });
}

// ─── SLIDE 13 — Key Decisions Summary ────────────────────────────────────────
{
  const s = slide('Design Decision Scorecard', 'Every decision has a rationale — revisit any you can\'t articulate');

  const decisions = [
    { q: 'How do we handle all input types consistently?', a: 'Pluggable parser registry in router.ts. One registerParser() call adds any new format.', code: 'router.ts:89', color: C.accent },
    { q: 'Why Markdown + YAML frontmatter for output?', a: 'Human-readable, git-diffable, no DB client needed. Downstream tools (vector stores, S3) can ingest text files directly.', code: 'store.ts:6', color: C.purple },
    { q: 'Why 1750-token chunks with 12% overlap?', a: 'Fits all major embedding model contexts. Overlap prevents mid-argument chunk boundaries. Both are configurable.', code: 'chunker.ts:7', color: C.yellow },
    { q: 'Do we keep all data?', a: 'No. Layout, images, and styling are dropped. Text content + semantic structure (headings, timestamps) is preserved — everything retrieval needs.', code: 'types.ts:50', color: C.green },
    { q: 'Where is output stored, and why?', a: '<outputDir>/<project_id>/ — multi-tenant isolated, filesystem-safe. Module boundary makes S3 swap trivial.', code: 'store.ts:17', color: C.accent },
    { q: 'When do we use an LLM?', a: 'Only for audio/video transcription (Whisper) — no deterministic path exists for speech. All other parsers are deterministic.', code: 'media.ts:13', color: C.yellow },
    { q: 'How do we handle parse failures?', a: 'Never abort the batch. Every failure → parse_status: failed + warnings[] with actionable recovery commands.', code: 'index.ts:14', color: C.red },
    { q: 'How do we prevent duplicate chunks on re-ingest?', a: 'chunk_id is deterministic: <sanitised_source>_chunk_NNNN. Vector store upsert can match and skip.', code: 'chunker.ts:153', color: C.green },
  ];

  decisions.forEach((d, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = 0.5 + col * 6.5;
    const y = 1.15 + row * 1.45;

    card(s, x, y, 6.25, 1.35);
    s.addShape(pptx.ShapeType.rect, { x, y, w: 6.25, h: 0.04, fill: { color: d.color }, line: { type: 'none' } });

    s.addText('Q: ' + d.q, { x: x + 0.15, y: y + 0.1, w: 5.95, h: 0.32, fontSize: 9.5, bold: true, color: C.text, fontFace: 'Segoe UI' });
    s.addText('A: ' + d.a, { x: x + 0.15, y: y + 0.44, w: 5.95, h: 0.55, fontSize: 9.5, color: C.muted, fontFace: 'Segoe UI' });
    codeRef(s, x + 0.15, y + 1.04, 2.5, d.code);
  });
}

// ─── SLIDE 14 — What's Next ───────────────────────────────────────────────────
{
  const s = slide('What\'s Next — Open Decisions & Phase 2', 'Known gaps and the next logical steps');

  card(s, 0.5, 1.15, 5.8, 5.4);
  s.addText('Open Decisions from Spec', { x: 0.7, y: 1.22, w: 5.4, h: 0.32, fontSize: 12, bold: true, color: C.yellow, fontFace: 'Segoe UI' });

  const open = [
    { t: 'Unstructured.io vs self-hosted OCR', d: 'Currently using pdf-parse. Scanned PDFs flagged with ocr_required: true for manual routing. Decision pending on cost/accuracy tradeoff.' },
    { t: 'S3 adapter for document store', d: 'store.ts is the only module that writes to disk. Swapping it for an S3 writer requires no changes to the rest of the pipeline.' },
    { t: 'MIME type routing', d: 'Extension-based routing works for all practical cases. MIME-based routing is a future option if files arrive without extensions (multipart uploads).' },
    { t: 'PDF table reconstruction', d: 'pdf-parse drops table structure. An LLM post-processing step could recover it — deferred until evaluation shows table loss harms proposal quality.' },
    { t: 'Speaker diarisation in transcripts', d: 'Whisper does not attribute speech to speakers. A diarisation model (pyannote.audio) could add speaker labels — deferred to Phase 2 evaluation.' },
  ];
  open.forEach((o, i) => {
    const y = 1.62 + i * 0.9;
    s.addText('⚠ ' + o.t, { x: 0.7, y, w: 5.4, h: 0.26, fontSize: 10, bold: true, color: C.yellow, fontFace: 'Segoe UI' });
    s.addText(o.d, { x: 0.7, y: y + 0.26, w: 5.4, h: 0.54, fontSize: 9.5, color: C.muted, fontFace: 'Segoe UI' });
  });

  card(s, 6.6, 1.15, 6.2, 5.4);
  s.addText('Phase 2 Natural Next Steps', { x: 6.8, y: 1.22, w: 5.8, h: 0.32, fontSize: 12, bold: true, color: C.green, fontFace: 'Segoe UI' });

  const next = [
    { t: 'Embeddings + Vector Store', d: 'Feed chunked .md files into an embedding model (ada-002 / text-embedding-3-small). Store vectors in Pinecone, Weaviate, or pgvector for semantic retrieval.' },
    { t: 'Retrieval API', d: 'Query the vector store by project_id + client_id (already in frontmatter). Return top-K chunks with confidence-weighted ranking.' },
    { t: 'Proposal Generation', d: 'Pass retrieved chunks as context to a generation LLM. The ingestion layer ensures context is clean, attributed, and within the model\'s context window.' },
    { t: 'Re-ingest hooks', d: 'Watch directories for new files → auto-trigger ingestBatch(). Deterministic chunk_id prevents duplicate vectors on re-runs.' },
    { t: 'Quality dashboard', d: 'Read manifest.json across projects → track parse success rates, confidence distribution, OCR backlog. Already machine-readable.' },
  ];
  next.forEach((n, i) => {
    const y = 1.62 + i * 0.9;
    s.addText('→ ' + n.t, { x: 6.8, y, w: 5.8, h: 0.26, fontSize: 10, bold: true, color: C.green, fontFace: 'Segoe UI' });
    s.addText(n.d, { x: 6.8, y: y + 0.26, w: 5.8, h: 0.54, fontSize: 9.5, color: C.muted, fontFace: 'Segoe UI' });
  });

  // Final principle
  card(s, 0.5, 6.8, 12.3, 0.55, '1A2A1A');
  s.addText('The ingestion layer is the foundation. Its job is to make all inputs retrievable, attributable, and quality-graded. Phase 2 builds on that — not around it.', {
    x: 0.7, y: 6.85, w: 11.9, h: 0.44, fontSize: 10.5, color: C.text, fontFace: 'Segoe UI', italic: true, align: 'center',
  });
}

// ─── Write file ───────────────────────────────────────────────────────────────
const outPath = 'C:/Users/shawn/Desktop/Intellibus/Ingestion/Intellibus_Ingestion_Phase1.pptx';
pptx.writeFile({ fileName: outPath }).then(() => {
  console.log('Written:', outPath);
}).catch(err => {
  console.error('Failed:', err);
  process.exit(1);
});
