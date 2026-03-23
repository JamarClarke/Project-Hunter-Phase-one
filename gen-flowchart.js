// Generates intellibus-ingestion-flow.excalidraw
const fs = require('fs');

const els = [];
let _id = 1;
const uid = () => `e${_id++}`;
const ts  = 1700000000000;

const CX = 520, W = 380, LX = CX - W / 2;

// ── helpers ──────────────────────────────────────────────────────────────────

function rect(label, y, h, opts = {}) {
  const {
    stroke = '#1971c2', bg = '#e7f5ff',
    strokeStyle = 'solid', type = 'rectangle',
    fontSize = 13
  } = opts;

  const shapeId = uid();
  const textId  = uid();

  const base = {
    angle: 0, strokeWidth: 2, strokeStyle, roughness: 0,
    opacity: 100, groupIds: [], frameId: null, seed: _id * 37,
    version: 1, versionNonce: _id, isDeleted: false,
    updated: ts, link: null, locked: false
  };

  els.push({
    ...base,
    id: shapeId, type,
    x: LX, y, width: W, height: h,
    strokeColor: stroke, backgroundColor: bg,
    fillStyle: 'solid',
    roundness: type === 'ellipse' ? null : { type: 3 },
    boundElements: [{ id: textId, type: 'text' }]
  });

  const lines   = label.split('\n');
  const lineH   = fontSize * 1.35;
  const textH   = lines.length * lineH;

  els.push({
    ...base,
    id: textId, type: 'text',
    x: LX, y: y + (h - textH) / 2,
    width: W, height: textH,
    strokeColor: stroke, backgroundColor: 'transparent',
    fillStyle: 'solid', strokeWidth: 1, strokeStyle: 'solid',
    roundness: null, boundElements: [],
    containerId: shapeId, originalText: label,
    text: label, fontSize, fontFamily: 2,
    textAlign: 'center', verticalAlign: 'middle',
    baseline: fontSize, lineHeight: 1.35
  });

  return { shapeId, bottom: y + h };
}

function arrow(fromY, toY) {
  const arrowId = uid();
  els.push({
    id: arrowId, type: 'arrow',
    x: CX, y: fromY, width: 0, height: toY - fromY,
    angle: 0,
    strokeColor: '#343a40', backgroundColor: 'transparent',
    fillStyle: 'solid', strokeWidth: 2, strokeStyle: 'solid',
    roughness: 0, opacity: 100,
    groupIds: [], frameId: null, seed: _id * 13,
    version: 1, versionNonce: _id, isDeleted: false,
    updated: ts, link: null, locked: false,
    points: [[0, 0], [0, toY - fromY]],
    lastCommittedPoint: null,
    startBinding: null, endBinding: null,
    startArrowhead: null, endArrowhead: 'arrow',
    boundElements: [], roundness: null
  });
}

// ── stages ───────────────────────────────────────────────────────────────────

const GAP = 30;
let cursor = 20;

const stages = [
  {
    label: 'ingest( )  /  ingestBatch( )',
    h: 60, type: 'ellipse',
    stroke: '#2f9e44', bg: '#d3f9d8'
  },
  {
    label: '1 · ROUTE\nYouTube regex → YoutubeParser\nHTTP/S URL → WebParser  (Jina Reader)\nFile extension → PDF / DOCX / PPTX / TXT / Media',
    h: 90
  },
  {
    label: '2 · PARSE\nparser.parse(source) → ParsedDocument\n{ content, metadata, parse_status, warnings }',
    h: 80
  },
  {
    label: '3 · IMAGE EXTRACTION  [optional]\nextractImages() from PDF / DOCX / PPTX\ndescribeImage() via GPT-4o Vision → append to content',
    h: 80, strokeStyle: 'dashed',
    stroke: '#e67700', bg: '#fff3bf'
  },
  {
    label: '4 · CHUNK\nStandard: heading-boundary, 1 750 tok, 12 % overlap\nSemantic: embedBatch → merge sections cosine ≥ 0.75',
    h: 80
  },
  {
    label: '5 · DB DOCUMENT UPSERT  [optional]\nupsertDocument() — bump current_version\nold chunks / images → is_latest = false',
    h: 80, strokeStyle: 'dashed',
    stroke: '#e67700', bg: '#fff3bf'
  },
  {
    label: '6 · SAVE .md FILES\noutputDir / project_id / base_chunk_NNNN.md\nYAML frontmatter + chunk content',
    h: 80
  },
  {
    label: '7 · DB CHUNKS + EMBEDDINGS  [optional]\nsaveChunksToDB() → embedBatch() (1 536-dim)\nupdateChunkEmbedding() + image embeddings',
    h: 80, strokeStyle: 'dashed',
    stroke: '#e67700', bg: '#fff3bf'
  },
  {
    label: 'IngestResult\n{ success, chunks_written, output_paths,\n  db_chunk_ids, parse_status, warnings }',
    h: 70, type: 'ellipse',
    stroke: '#2f9e44', bg: '#d3f9d8'
  }
];

let prevBottom = null;

for (const s of stages) {
  if (prevBottom !== null) {
    arrow(prevBottom, cursor);
  }
  const { bottom } = rect(s.label, cursor, s.h, {
    type: s.type,
    stroke: s.stroke,
    bg: s.bg,
    strokeStyle: s.strokeStyle,
    fontSize: s.fontSize ?? 13
  });
  prevBottom = bottom;
  cursor = bottom + GAP;
}

// ── legend ───────────────────────────────────────────────────────────────────

const lx = LX + W + 60;
const legendStages = [
  { label: 'Required stage',  stroke: '#1971c2', bg: '#e7f5ff', strokeStyle: 'solid'  },
  { label: 'Optional stage',  stroke: '#e67700', bg: '#fff3bf', strokeStyle: 'dashed' }
];

let ly = 20;
for (const l of legendStages) {
  const legId  = uid();
  const legTxt = uid();
  els.push({
    id: legId, type: 'rectangle',
    x: lx, y: ly, width: 160, height: 40,
    angle: 0, strokeColor: l.stroke, backgroundColor: l.bg,
    fillStyle: 'solid', strokeWidth: 2, strokeStyle: l.strokeStyle,
    roughness: 0, opacity: 100, groupIds: [], frameId: null,
    roundness: { type: 3 }, seed: _id * 7, version: 1,
    versionNonce: _id, isDeleted: false, updated: ts,
    link: null, locked: false,
    boundElements: [{ id: legTxt, type: 'text' }]
  });
  els.push({
    id: legTxt, type: 'text',
    x: lx, y: ly + 10, width: 160, height: 20,
    angle: 0, strokeColor: l.stroke, backgroundColor: 'transparent',
    fillStyle: 'solid', strokeWidth: 1, strokeStyle: 'solid',
    roughness: 0, opacity: 100, groupIds: [], frameId: null,
    roundness: null, seed: _id * 5, version: 1,
    versionNonce: _id, isDeleted: false, updated: ts,
    link: null, locked: false,
    text: l.label, fontSize: 13, fontFamily: 2,
    textAlign: 'center', verticalAlign: 'middle',
    baseline: 13, containerId: legId,
    originalText: l.label, lineHeight: 1.35,
    boundElements: []
  });
  ly += 60;
}

// ── write file ────────────────────────────────────────────────────────────────

const out = {
  type: 'excalidraw',
  version: 2,
  source: 'https://excalidraw.com',
  elements: els,
  appState: { gridSize: null, viewBackgroundColor: '#ffffff' },
  files: {}
};

const outPath = './intellibus-ingestion-flow.excalidraw';
fs.writeFileSync(outPath, JSON.stringify(out, null, 2));
console.log(`Written: ${outPath}  (${els.length} elements)`);
