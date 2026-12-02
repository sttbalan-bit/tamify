import { EncodingType, OCRProcessResult, TableBlock } from '../types';
import { convertLegacyToUnicode, detectEncoding, isLikelyPlainEnglishText } from './legacyConverters';
import {
  normalizeTamilScript,
  enrichWordTokens,
  extractTamilDocumentStructureAndMetadata
} from './tamilMorphology';
import { createEvidenceLedger } from './evidenceLedger';
import { buildOcrClaimDecisions } from './ocrDecisionBoundary';
import {
  getStoredGeminiKey,
  getStoredServerUrl,
  isAndroidApp
} from './androidBridge';
import { callGeminiWithFallback } from './geminiRestClient';
import { extractPdfLocally } from './pdfExtractor';
import { runOfflineOcr, OfflineOcrImage, OfflineOcrProgress } from './offlineOcrEngine';

/** Max scanned PDF pages rendered for image OCR (each page is one image request/recognition). */
export const MAX_SCANNED_PDF_PAGES = 15;

export interface OcrRequestPayload {
  imageBase64?: string;
  mimeType?: string;
  rawText?: string;
  requestedEncoding: EncodingType;
  userHint?: string;
  renderedImages?: Array<{ pageNumber?: number; base64: string; mimeType: string }>;
  /** Real page count of the source PDF (renderedImages may be capped). */
  totalPageCount?: number;
  /** Progress callback for on-device OCR. */
  onProgress?: OfflineOcrProgress;
}

function truncationNotice(payload: OcrRequestPayload): string[] {
  const rendered = payload.renderedImages?.length || 0;
  const total = payload.totalPageCount || rendered;
  return rendered > 0 && total > rendered
    ? [`⚠ Only the first ${rendered} of ${total} pages were recognised. Split the PDF to process the remaining pages.`]
    : [];
}



const SYSTEM_INSTRUCTION = `You are the ultimate Tamil Document Archival & OCR Engine.
Your task is to transcribe, repair, and convert any Tamil document (Government Orders, school/college forms, declarations, applications, typewriter letters, land deeds, certificates, tables, and legacy font scans) into pristine, standard Unicode Tamil with 100% fidelity.

STRICT FIDELITY REQUIREMENTS:
1. EXACT CONTENT ONLY: Transcribe ONLY what is present in the provided image/PDF. NEVER fabricate, hallucinate, or append unrequested government departments, secretariat seals, or generic government order headers unless they are explicitly present in the document.
2. TITLES & FORM LABELS: If the document is a form or declaration (e.g. "உறுதிமொழி படிவம்"), preserve that exact title in metadata.documentTitle and as the primary header line. Accurately transcribe field labels (e.g. "பள்ளியின் பெயர்:", "Unique No:", "தலைமையாசிரியர் பெயர்:").
3. TABLES & MATRICES: If any table or grid is present (e.g. "வ.எண் | ஆசிரியர் பெயர் | ஆசிரியர் பதவி"), transcribe all column headers and all rows (including numbered blank rows 1, 2, 3, 4) in the 'tables' array and maintain row continuity in 'lines'.
4. NUMBERED LISTS & CLAUSES: Preserve numbering like "1.", "2.", "(அல்லது)", "(1)", "(2)" exactly.
5. PULLI & VOWEL ACCURACY: Ensure precise consonants with dots (க், ச், த், ப், ற், ன், ண்) and correct short/long kombu vowels (ெ, ே, ை, ொ, ோ, ௌ).
6. SANDHI & MORPHOLOGY: Keep natural, standard Tamil spelling and fix OCR glyph transpositions (e.g. "பறெுநர்" -> "பெறுநர்").`;

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    detectedEncoding: {
      type: 'string',
      description: 'The detected original medium (e.g. SCANNED_IMAGE_OCR, BAMINI, TYPEWRITER, UNICODE)'
    },
    encodingConfidence: { type: 'number' },
    metadata: {
      type: 'object',
      properties: {
        documentTitle: { type: 'string' },
        department: { type: 'string' },
        orderNumber: { type: 'string' },
        dateStr: { type: 'string' },
        place: { type: 'string' },
        subject: { type: 'string' },
        reference: { type: 'string' },
        signatory: { type: 'string' },
        sealText: { type: 'string' },
        pageCount: { type: 'number' }
      },
      required: ['documentTitle']
    },
    fullUnicodeText: { type: 'string' },
    lines: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          lineNumber: { type: 'integer' },
          type: {
            type: 'string',
            description: 'One of HEADER, PARAGRAPH, TABLE_ROW, SIGNATURE, REFERENCE, SUBJECT, SEAL_METADATA'
          },
          tamilText: { type: 'string' },
          confidence: { type: 'number' },
          notes: { type: 'string' }
        },
        required: ['lineNumber', 'type', 'tamilText', 'confidence']
      }
    },
    tables: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          caption: { type: 'string' },
          headers: {
            type: 'array',
            items: { type: 'string' }
          },
          rows: {
            type: 'array',
            items: {
              type: 'array',
              items: { type: 'string' }
            }
          }
        },
        required: ['headers', 'rows']
      }
    },
    overallConfidence: { type: 'number' },
    morphologyNotes: {
      type: 'array',
      items: { type: 'string' }
    }
  },
  required: ['metadata', 'fullUnicodeText', 'lines', 'overallConfidence']
};

export function runDeterministicOfflineOcr(
  rawText: string,
  requestedEncoding: EncodingType = 'AUTO_DETECT',
  userHint?: string,
  extraTables?: TableBlock[],
  pageCountOverride?: number,
  extraLogs?: string[]
): OCRProcessResult {
  const startTime = Date.now();
  let effectiveEncoding = requestedEncoding;

  if (effectiveEncoding === 'AUTO_DETECT') {
    effectiveEncoding = detectEncoding(rawText).detectedEncoding;
  }

  let converted = rawText;
  const conversionPerformed =
    effectiveEncoding === 'BAMINI' ||
    effectiveEncoding === 'TSCII' ||
    effectiveEncoding === 'TAM' ||
    effectiveEncoding === 'TAB' ||
    effectiveEncoding === 'SHREELIPI' ||
    effectiveEncoding === 'SOFTVIEW';

  if (conversionPerformed) {
    converted = convertLegacyToUnicode(rawText, effectiveEncoding);
  }

  const { normalized, fixesCount } = normalizeTamilScript(converted);
  const docStructure = extractTamilDocumentStructureAndMetadata(normalized, userHint);
  const flattenedWords = docStructure.lines.flatMap((line) => line.words);

  const ledger = createEvidenceLedger({
    rawText,
    normalizedText: normalized,
    requestedEncoding,
    conversionPerformed,
    normalizationFixes: fixesCount,
    words: flattenedWords,
    decisionState: 'DETERMINISTIC'
  });

  const claimDecisions = buildOcrClaimDecisions(
    flattenedWords.map((word) => ({
      observedValue: word.originalText || word.text,
      proposedValue: word.text,
      sourceAgreementCount: 1,
      independentSourceCount: 1
    }))
  );

  const convertedExtraTables: TableBlock[] = (extraTables || []).map((tbl) => {
    const mapCell = (cell: string) => {
      const trimmed = (cell || '').trim();
      if (!trimmed) return '';
      if (isLikelyPlainEnglishText(trimmed)) {
        return trimmed
          .replace(/(?:^|\n)[ \t]*Page\s+\d+\s+Table\s+\d+[ \t]*(?=\n|$)/gi, ' ')
          .replace(/\*{4,}/g, ' ')
          .replace(/[ \t]{2,}/g, ' ')
          .trim();
      }
      const cellHasUnicode = /[\u0B80-\u0BFF]/.test(trimmed);
      let decoded = trimmed;

      // Never re-run 8-bit TSCII/TAM decoding over cells that already contain Tamil Unicode
      // (hybrid PDFs are handled safely inside normalizeTamilScript -> repairMixedLegacyArtifacts).
      if (!cellHasUnicode) {
        const cellDetected =
          conversionPerformed || (effectiveEncoding !== 'UNICODE' && effectiveEncoding !== 'AUTO_DETECT')
            ? effectiveEncoding
            : detectEncoding(trimmed).detectedEncoding;
        if (cellDetected && cellDetected !== 'UNICODE' && cellDetected !== 'AUTO_DETECT') {
          decoded = convertLegacyToUnicode(trimmed, cellDetected);
        }
      }
      return normalizeTamilScript(decoded).normalized;
    };
    return {
      ...tbl,
      caption:
        tbl.caption && !/^Page\s+\d+\s+Table\s+\d+$/i.test(tbl.caption.trim())
          ? normalizeTamilScript(tbl.caption).normalized
          : undefined,
      headers: tbl.headers.map(mapCell),
      rows: tbl.rows.map((r) => r.map(mapCell))
    };
  });

  const mergedTables =
    convertedExtraTables.length > 0 ? convertedExtraTables : docStructure.tables;

  const finalMetadata = {
    ...docStructure.metadata,
    pageCount: pageCountOverride || docStructure.metadata.pageCount || 1
  };

  return {
    detectedEncoding: effectiveEncoding,
    encodingConfidence: 0.98,
    processingMethod: 'DETERMINISTIC_ONLY',
    metadata: finalMetadata,
    fullUnicodeText: normalized,
    lines: docStructure.lines,
    tables: mergedTables,
    overallConfidence: 0.97,
    highConfidenceCount: docStructure.highCount,
    mediumConfidenceCount: docStructure.medCount,
    lowConfidenceCount: docStructure.lowCount,
    morphologyStats: {
      sandhiAdjusted: docStructure.sandhiCount,
      govTermsIdentified: docStructure.govTermsCount,
      ligaturesFixed: fixesCount,
      archaicGlyphsResolved: 0
    },
    processingTimeMs: Date.now() - startTime,
    provenance: ledger.provenance,
    evidence: ledger.evidence,
    decisionState: ledger.provenance.decisionState,
    claimDecisions,
    logs: [
      `Offline Tamil conversion completed (${effectiveEncoding})`,
      `Extracted ${docStructure.lines.length} lines & ${mergedTables.length} tables`,
      `Normalized ${fixesCount} Tamil ligatures with TAU-Marutham formatting`,
      ...(extraLogs || [])
    ]
  };
}

async function callGeminiVisionRequest(
  apiKey: string,
  parts: any[],
  timeoutMs = 65000
): Promise<{ parsedData: any; modelUsed: string }> {
  const result = await callGeminiWithFallback({
    apiKey,
    parts,
    systemInstruction: SYSTEM_INSTRUCTION,
    responseSchema: RESPONSE_SCHEMA,
    temperature: 0.1,
    maxOutputTokens: 16384,
    timeoutMs
  });

  return {
    parsedData: result.parsedData,
    modelUsed: result.modelUsed
  };
}

async function runDirectGeminiVisionOcr(
  payload: OcrRequestPayload,
  missingKeyHint?: string
): Promise<OCRProcessResult> {
  const startTime = Date.now();
  const apiKey = getStoredGeminiKey();

  if (!apiKey) {
    throw new Error(
      missingKeyHint ||
        'MISSING_GEMINI_KEY: ஸ்கேன் செய்யப்பட்ட படம் / PDF OCR செய்ய அமைப்புகள் (Key Icon) மூலம் உங்கள் இலவச Google AI Studio Gemini API Key-ஐ உள்ளிடவும். (Digital PDF மற்றும் Legacy BAMINI/TSCII உரை மாற்றம் கீ இல்லாமல் ஆஃப்லைனில் செயல்படும்.)'
    );
  }

  const promptText = `Analyze this Tamil document / scan with high precision. Transcribe all text, labels, numbered clauses, tables, and layout structure completely into standard Tamil Unicode.

Document Name / User Hint: ${payload.userHint || 'Tamil Document'}
Requested Mode: ${payload.requestedEncoding || 'AUTO_DETECT'}`;

  let parsedData: any = null;
  let modelUsed = 'gemini-3.8-flash';

  if (payload.renderedImages && payload.renderedImages.length > 0) {
    // Batch multi-page scanned PDFs into chunks of 2 pages so mobile requests don't time out or truncate JSON
    const batchSize = 2;
    const mergedLines: any[] = [];
    const mergedTables: any[] = [];
    const textChunks: string[] = [];
    let firstMeta: any = null;
    let totalConf = 0;
    let batchCount = 0;

    for (let i = 0; i < payload.renderedImages.length; i += batchSize) {
      const slice = payload.renderedImages.slice(i, i + batchSize);
      const parts: any[] = slice.map((img) => ({
        inlineData: {
          data: img.base64,
          mimeType: img.mimeType || 'image/jpeg'
        }
      }));
      const pageRangeLabel = slice.map((s, idx) => s.pageNumber ?? i + idx + 1).join(', ');
      parts.push({
        text: `${promptText}\n\nNote: Attached page(s) ${pageRangeLabel} from scanned PDF "${payload.userHint || 'document.pdf'}".`
      });

      const batchRes = await callGeminiVisionRequest(apiKey, parts, 65000);
      modelUsed = batchRes.modelUsed;
      const chunk = batchRes.parsedData;
      if (!firstMeta && chunk.metadata) firstMeta = chunk.metadata;
      if (Array.isArray(chunk.lines)) mergedLines.push(...chunk.lines);
      if (Array.isArray(chunk.tables)) mergedTables.push(...chunk.tables);
      if (chunk.fullUnicodeText) textChunks.push(chunk.fullUnicodeText);
      totalConf += Number(chunk.overallConfidence || 0.94);
      batchCount++;
    }

    parsedData = {
      detectedEncoding: 'SCANNED_IMAGE_OCR',
      encodingConfidence: 0.96,
      metadata: {
        ...(firstMeta || { documentTitle: payload.userHint || 'தமிழ் ஆவணம்' }),
        pageCount: payload.totalPageCount || payload.renderedImages.length
      },
      fullUnicodeText: textChunks.join('\n\n'),
      lines: mergedLines,
      tables: mergedTables,
      overallConfidence: batchCount > 0 ? totalConf / batchCount : 0.95
    };
  } else {
    const parts: any[] = [];
    if (payload.imageBase64) {
      let cleanData = payload.imageBase64;
      let effectiveMime = payload.mimeType || 'image/jpeg';

      if (payload.imageBase64.includes(';base64,')) {
        const split = payload.imageBase64.split(';base64,');
        const match = split[0].match(/^data:([^;]+)/);
        if (match) effectiveMime = match[1];
        cleanData = split[1];
      } else if (payload.imageBase64.includes(',')) {
        cleanData = payload.imageBase64.split(',')[1];
      }

      if (
        (payload.userHint && payload.userHint.toLowerCase().endsWith('.pdf')) ||
        effectiveMime.toLowerCase().includes('pdf')
      ) {
        effectiveMime = 'application/pdf';
      }

      cleanData = cleanData.replace(/\s+/g, '');
      parts.push({
        inlineData: {
          data: cleanData,
          mimeType: effectiveMime
        }
      });
      parts.push({ text: promptText });
    } else if (payload.rawText) {
      parts.push({
        text: `${promptText}\n\nDOCUMENT TEXT TO TRANSCRIBE & FUSE:\n${payload.rawText}`
      });
    } else {
      throw new Error('Either image/PDF file or Tamil text is required.');
    }

    const singleRes = await callGeminiVisionRequest(apiKey, parts, 65000);
    parsedData = singleRes.parsedData;
    modelUsed = singleRes.modelUsed;
  }

  let highCount = 0;
  let medCount = 0;
  let lowCount = 0;
  let sandhiCount = 0;
  let govTermsCount = 0;
  let totalLigaturesFixed = 0;

  const enrichedLines = (parsedData.lines || []).map((line: any, idx: number) => {
    const { normalized, fixesCount } = normalizeTamilScript(line.tamilText || '');
    totalLigaturesFixed += fixesCount;

    const words = normalized.split(/\s+/).filter(Boolean);
    const enrichedWords = enrichWordTokens(words);

    for (const w of enrichedWords) {
      if (w.confidence >= 0.95) highCount++;
      else if (w.confidence >= 0.8) medCount++;
      else lowCount++;
      if (w.hasSandhi) sandhiCount++;
      if (w.isGovernmentTerm) govTermsCount++;
    }

    return {
      id: `line-${idx + 1}-${Date.now() % 10000}`,
      lineNumber: idx + 1,
      type: line.type || 'PARAGRAPH',
      tamilText: normalized,
      originalRawText: line.tamilText,
      confidence: line.confidence || 0.95,
      words: enrichedWords,
      notes: line.notes
    };
  });

  const flattenedWords = enrichedLines.flatMap((line: any) => line.words);
  const normalizedLines = enrichedLines.map((l: any) => l.tamilText);
  const fullNormalized = normalizeTamilScript(
    parsedData.fullUnicodeText || normalizedLines.join('\n')
  ).normalized;

  const cleanedTables = (parsedData.tables || []).map((t: any, tidx: number) => ({
    id: `tbl-${tidx + 1}`,
    caption:
      t.caption && !/^Page\s+\d+\s+Table\s+\d+$/i.test(String(t.caption).trim())
        ? normalizeTamilScript(String(t.caption)).normalized
        : undefined,
    headers: (t.headers || []).map((h: string) => normalizeTamilScript(h || '').normalized),
    rows: (t.rows || []).map((row: string[]) =>
      row.map((cell: string) => normalizeTamilScript(cell || '').normalized)
    )
  }));

  const ledger = createEvidenceLedger({
    rawText: payload.rawText,
    normalizedText: fullNormalized,
    requestedEncoding: payload.requestedEncoding || 'AUTO_DETECT',
    conversionPerformed: false,
    normalizationFixes: totalLigaturesFixed,
    words: flattenedWords,
    selectedGeminiModel: modelUsed,
    decisionState: 'SELECTED'
  });

  const claimDecisions = buildOcrClaimDecisions(
    flattenedWords.map((word: any) => ({
      observedValue: word.originalText || word.text,
      proposedValue: word.text,
      sourceAgreementCount: 1,
      independentSourceCount: 1
    }))
  );

  return {
    detectedEncoding: parsedData.detectedEncoding || 'SCANNED_IMAGE_OCR',
    encodingConfidence: parsedData.encodingConfidence || 0.96,
    processingMethod: 'OCR_ENSEMBLE',
    metadata: {
      documentTitle: parsedData.metadata?.documentTitle || payload.userHint || 'தமிழ் ஆவணம் (Tamil Document)',
      department: parsedData.metadata?.department || '',
      orderNumber: parsedData.metadata?.orderNumber || '',
      dateStr: parsedData.metadata?.dateStr || '',
      place: parsedData.metadata?.place || '',
      subject: parsedData.metadata?.subject || '',
      reference: parsedData.metadata?.reference || '',
      signatory: parsedData.metadata?.signatory || '',
      sealText: parsedData.metadata?.sealText || '',
      pageCount: parsedData.metadata?.pageCount || 1
    },
    fullUnicodeText: fullNormalized,
    lines: enrichedLines,
    tables: cleanedTables,
    overallConfidence: parsedData.overallConfidence || 0.95,
    highConfidenceCount: highCount,
    mediumConfidenceCount: medCount,
    lowConfidenceCount: lowCount,
    morphologyStats: {
      sandhiAdjusted: sandhiCount,
      govTermsIdentified: govTermsCount,
      ligaturesFixed: totalLigaturesFixed,
      archaicGlyphsResolved: 0
    },
    processingTimeMs: Date.now() - startTime,
    provenance: ledger.provenance,
    evidence: ledger.evidence,
    decisionState: ledger.provenance.decisionState,
    claimDecisions,
    logs: [
      `Mobile Gemini OCR completed with ${modelUsed}`,
      `Extracted ${enrichedLines.length} lines & ${(parsedData.tables || []).length} structured tables`,
      `Identified ${govTermsCount} Tamil official terms and ${sandhiCount} sandhi junctions`,
      ...truncationNotice(payload)
    ]
  };
}

/**
 * Unified OCR entry point for both Web (Express backend) and Standalone Android APK.
 * Digital PDFs and legacy BAMINI/TSCII text run 100% offline with zero API key needed.
 * Scanned image PDFs and camera photos use direct Gemini Vision REST OCR.
 */
export async function runTamifyOcrEnsemble(payload: OcrRequestPayload): Promise<OCRProcessResult> {
  const customServer = getStoredServerUrl();
  const runningInsideAndroid = isAndroidApp();

  // 1. Offline PDF inspection FIRST for .pdf inputs (digital text + coordinate tables extracted locally)
  const isPdfInput = Boolean(
    payload.imageBase64 &&
      (payload.mimeType?.toLowerCase().includes('pdf') ||
        payload.userHint?.toLowerCase().endsWith('.pdf') ||
        payload.imageBase64.startsWith('data:application/pdf'))
  );

  let scannedPdfPayload: OcrRequestPayload | null = null;
  let brokenTextLayerFallback: OCRProcessResult | null = null;
  let scannedPdfMissingKeyHint: string | undefined;

  if (isPdfInput && payload.imageBase64) {
    try {
      const pdfExtraction = await extractPdfLocally(payload.imageBase64, {
        renderScannedPages: true,
        maxScannedPages: MAX_SCANNED_PDF_PAGES
      });

      if (pdfExtraction.textLayerBroken && pdfExtraction.extractedText.trim()) {
        // Keep the garbled text only as a last resort if every OCR route fails.
        brokenTextLayerFallback = runDeterministicOfflineOcr(
          pdfExtraction.extractedText,
          payload.requestedEncoding,
          payload.userHint,
          pdfExtraction.tables,
          pdfExtraction.pageCount,
          [
            `PDF text layer is garbled (${pdfExtraction.textLayerIssue}) — OCR was unavailable, so this text may contain wrong letters`
          ]
        );
      }

      if (!pdfExtraction.isScannedImagePdf && !pdfExtraction.textLayerBroken && pdfExtraction.extractedText.trim().length > 0) {
        const offlineResult = runDeterministicOfflineOcr(
          pdfExtraction.extractedText,
          payload.requestedEncoding,
          payload.userHint,
          pdfExtraction.tables,
          pdfExtraction.pageCount,
          [
            `Offline PDF text extraction succeeded across ${pdfExtraction.pageCount} page(s)`,
            `Detected ${pdfExtraction.tables.length} coordinate-aligned table(s)`
          ]
        );
        return offlineResult;
      }

      if (pdfExtraction.renderedPageImages.length > 0) {
        scannedPdfPayload = {
          ...payload,
          renderedImages: pdfExtraction.renderedPageImages,
          totalPageCount: pdfExtraction.pageCount
        };
      }
      scannedPdfMissingKeyHint =
        `MISSING_GEMINI_KEY: இது ஸ்கேன் செய்யப்பட்ட பட PDF (${pdfExtraction.pageCount} பக்கம் / Scanned Image PDF). இதைப் படிக்க Settings-ல் உங்கள் இலவச Gemini API Key-ஐ உள்ளிடவும். (Digital Text PDF-கள் கீ இல்லாமல் ஆஃப்லைனில் மாறும்.)`;
    } catch (pdfErr) {
      console.warn('Offline PDF extraction failed:', pdfErr);
      // Fall through to server / Gemini PDF handling if PDF.js fails on malformed stream
    }
  }

  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  // Server failures are not fatal: we fall through to Gemini-direct or on-device OCR,
  // and only surface this error if every other route also fails.
  let serverError: Error | null = null;

  // 2. If running in regular web browser (without Android) OR user configured a custom LAN server URL
  if (!isOffline && (customServer || (!runningInsideAndroid && typeof window !== 'undefined'))) {
    const endpoint = `${customServer}/api/ocr-ensemble`;
    try {
      // Garbled text layer: send the rendered page images, not the PDF, so the model reads
      // the letters visually instead of copying the broken embedded text.
      if (brokenTextLayerFallback && scannedPdfPayload?.renderedImages?.length) {
        const texts: string[] = [];
        for (const img of scannedPdfPayload.renderedImages) {
          const res = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              imageBase64: img.base64,
              mimeType: img.mimeType,
              requestedEncoding: 'UNICODE',
              userHint: `${payload.userHint || 'document'} (page ${img.pageNumber ?? texts.length + 1})`
            })
          });
          if (!res.ok) {
            const errorData = await res.json().catch(() => ({}));
            throw new Error(errorData.error || `Server error (${res.status})`);
          }
          const pageResult: OCRProcessResult = await res.json();
          texts.push(pageResult.fullUnicodeText || pageResult.lines.map((l) => l.tamilText).join('\n'));
        }
        const merged = runDeterministicOfflineOcr(texts.join('\n\n'), 'UNICODE', payload.userHint, [], texts.length, [
          'PDF text layer was garbled by its font — pages were re-read visually with Gemini OCR'
        ]);
        merged.processingMethod = 'OCR_ENSEMBLE';
        return merged;
      }

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: payload.imageBase64,
          mimeType: payload.mimeType,
          rawText: payload.rawText,
          requestedEncoding: payload.requestedEncoding || 'AUTO_DETECT',
          userHint: payload.userHint
        })
      });

      if (res.ok) {
        return await res.json();
      }

      const errorData = await res.json().catch(() => ({}));
      serverError = new Error(errorData.error || `Server error (${res.status})`);
    } catch (err: any) {
      serverError = err;
    }
  }

  // 3. Offline Legacy / Plain Text -> Deterministic Converter (No API Key needed)
  if (payload.rawText && payload.rawText.trim().length > 0 && !payload.imageBase64) {
    return runDeterministicOfflineOcr(
      payload.rawText,
      payload.requestedEncoding,
      payload.userHint
    );
  }

  // 4. Scanned Image PDF or Camera / Gallery Image -> Direct Gemini Vision REST API,
  //    falling back to on-device Tesseract OCR when offline, keyless, or Gemini fails.
  const target = scannedPdfPayload || payload;
  let geminiError: any = null;
  if (getStoredGeminiKey() && !isOffline) {
    try {
      return await runDirectGeminiVisionOcr(target, scannedPdfMissingKeyHint);
    } catch (err) {
      geminiError = err;
      if (/API key not valid|API_KEY_INVALID|invalid api key/i.test(String((err as any)?.message))) throw err;
    }
  }

  const offlineImages = collectOfflineOcrImages(target);
  if (offlineImages.length === 0) {
    if (brokenTextLayerFallback) return brokenTextLayerFallback;
    throw geminiError || serverError || new Error(
      scannedPdfMissingKeyHint ||
        'MISSING_GEMINI_KEY: இந்தக் கோப்பை சாதனத்திலேயே படிக்க முடியவில்லை. Settings-ல் Gemini API Key-ஐ சேர்க்கவும்.'
    );
  }

  try {
    const failure = geminiError || serverError;
    return await runOnDeviceOcr(target, offlineImages, failure ? String(failure.message || failure) : isOffline ? 'offline' : 'no-key');
  } catch (offlineErr: any) {
    if (brokenTextLayerFallback) return brokenTextLayerFallback;
    throw geminiError || serverError || new Error(
      `ஆஃப்லைன் OCR தோல்வி (On-device OCR failed): ${offlineErr?.message || offlineErr}. ` +
        'முதல் முறை இணைய இணைப்புடன் "Offline OCR தயார் செய்" பொத்தானை அழுத்தவும்.'
    );
  }
}

function collectOfflineOcrImages(payload: OcrRequestPayload): OfflineOcrImage[] {
  if (payload.renderedImages?.length) {
    return payload.renderedImages.map((img, i) => ({ base64: img.base64, mimeType: img.mimeType, pageNumber: img.pageNumber ?? i + 1 }));
  }
  if (payload.imageBase64) {
    const mime = (payload.imageBase64.match(/^data:([^;]+)/)?.[1] || payload.mimeType || '').toLowerCase();
    if (mime.startsWith('image/')) return [{ base64: payload.imageBase64, mimeType: mime }];
  }
  return [];
}

async function runOnDeviceOcr(payload: OcrRequestPayload, images: OfflineOcrImage[], reason: string): Promise<OCRProcessResult> {
  const startTime = Date.now();
  const ocr = await runOfflineOcr(images, payload.onProgress);
  const reasonLog =
    reason === 'offline'
      ? 'No internet connection — used on-device OCR'
      : reason === 'no-key'
        ? 'No Gemini key — used on-device OCR (add a key in Settings for higher accuracy)'
        : `Cloud OCR unavailable (${reason.slice(0, 120)}) — used on-device OCR`;
  const base = runDeterministicOfflineOcr(
    ocr.text,
    'UNICODE',
    payload.userHint,
    undefined,
    payload.totalPageCount || images.length,
    [reasonLog, `Tesseract (tam+eng) mean confidence ${Math.round(ocr.meanConfidence * 100)}%`, ...truncationNotice(payload)]
  );
  return {
    ...base,
    detectedEncoding: 'SCANNED_IMAGE_OCR',
    encodingConfidence: ocr.meanConfidence,
    processingMethod: 'OFFLINE_OCR',
    overallConfidence: ocr.meanConfidence,
    processingTimeMs: Date.now() - startTime
  };
}
