import express from 'express';
import path from 'path';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import { setGlobalDispatcher, Agent } from 'undici';
import { detectEncoding, convertLegacyToUnicode } from './src/lib/legacyConverters.ts';
import { normalizeTamilScript, enrichWordTokens, GOV_LEGAL_LEXICON, extractTamilDocumentStructureAndMetadata } from './src/lib/tamilMorphology.ts';
import { createEvidenceLedger } from './src/lib/evidenceLedger.ts';
import { buildOcrClaimDecisions } from './src/lib/ocrDecisionBoundary.ts';
import { compareOcrCandidates, runSecondOcr, unavailableSecondOcr } from './src/lib/secondOcrAdapter.ts';

dotenv.config();

// Configure undici HTTP agent with generous timeouts to prevent HeadersTimeoutError
try {
  setGlobalDispatcher(
    new Agent({
      headersTimeout: 180000, // 3 minutes
      bodyTimeout: 180000,    // 3 minutes
      connectTimeout: 45000,
      keepAliveTimeout: 60000
    })
  );
} catch (e) {
  console.warn('Could not set global undici dispatcher:', e);
}

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const MAX_BODY = process.env.MAX_BODY_SIZE || '25mb';

app.disable('x-powered-by');
app.set('trust proxy', 1);

// Body parsers sized for high-res scans & multi-page documents
app.use(express.json({ limit: MAX_BODY }));
app.use(express.urlencoded({ extended: true, limit: MAX_BODY }));

// ==========================================
// ABUSE PROTECTION FOR PAID GEMINI ENDPOINTS
// ==========================================
// The Gemini key lives on the server, so anyone who can reach the OCR endpoint
// spends it. Limit by IP, cap concurrency, reject cross-site browser requests,
// and optionally require a shared token (TAMIFY_ACCESS_TOKEN) for non-browser
// clients such as the Android app's LAN-server mode.
const RATE_WINDOW_MS = 60_000;
const RATE_MAX = Number(process.env.OCR_RATE_LIMIT_PER_MIN) || 8;
const MAX_CONCURRENT_OCR = Number(process.env.OCR_MAX_CONCURRENT) || 4;
const ACCESS_TOKEN = process.env.TAMIFY_ACCESS_TOKEN || '';
// Android WebView origin (Tamify APK in LAN-server mode) plus any extra origins from env.
const ALLOWED_ORIGINS = new Set([
  'https://appassets.androidplatform.net',
  ...(process.env.ALLOWED_ORIGINS || '').split(',').map((o) => o.trim()).filter(Boolean)
]);
const rateBuckets = new Map<string, number[]>();
let activeOcrRequests = 0;

setInterval(() => {
  const cutoff = Date.now() - RATE_WINDOW_MS;
  for (const [ip, hits] of rateBuckets) {
    const recent = hits.filter((t) => t > cutoff);
    if (recent.length) rateBuckets.set(ip, recent);
    else rateBuckets.delete(ip);
  }
}, RATE_WINDOW_MS).unref();

function guardPaidEndpoint(req: express.Request, res: express.Response, next: express.NextFunction) {
  const origin = req.get('origin');
  const host = req.get('x-forwarded-host') || req.get('host');
  const token = req.get('x-tamify-token') || '';
  const hasValidToken = Boolean(ACCESS_TOKEN) && token === ACCESS_TOKEN;

  if (origin && !hasValidToken) {
    let originHost = '';
    try { originHost = new URL(origin).host; } catch { /* malformed origin */ }
    if (originHost !== host && !ALLOWED_ORIGINS.has(origin)) {
      return res.status(403).json({ error: 'Cross-origin requests are not allowed.' });
    }
  }
  if (!origin && ACCESS_TOKEN && !hasValidToken) {
    return res.status(401).json({ error: 'Missing or invalid access token.' });
  }

  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const hits = (rateBuckets.get(ip) || []).filter((t) => t > now - RATE_WINDOW_MS);
  if (hits.length >= RATE_MAX) {
    res.setHeader('Retry-After', String(Math.ceil(RATE_WINDOW_MS / 1000)));
    return res.status(429).json({ error: 'அதிக கோரிக்கைகள் — ஒரு நிமிடம் கழித்து முயற்சிக்கவும் (Too many requests, try again in a minute).' });
  }
  hits.push(now);
  rateBuckets.set(ip, hits);

  if (activeOcrRequests >= MAX_CONCURRENT_OCR) {
    res.setHeader('Retry-After', '15');
    return res.status(503).json({ error: 'Server busy — please retry shortly.' });
  }
  activeOcrRequests++;
  let released = false;
  const release = () => { if (!released) { released = true; activeOcrRequests--; } };
  res.on('finish', release);
  res.on('close', release);
  next();
}

// Lazy-initialized Gemini AI client
function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY environment variable is missing.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build'
      },
      timeout: 120000 // 2 minutes timeout
    }
  });
}

// ==========================================
// 1. HEALTH CHECK
// ==========================================
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'Tamil Legacy OCR & DOCX Engine' });
});

// ==========================================
// 2. ENCODING DETECTION
// ==========================================
app.post('/api/detect-encoding', (req, res) => {
  try {
    const { text } = req.body;
    const result = detectEncoding(text || '');
    res.json(result);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Detection failed' });
  }
});

// ==========================================
// 3. DETERMINISTIC CONVERTER
// ==========================================
app.post('/api/convert-legacy', (req, res) => {
  try {
    const { text, encoding } = req.body;
    if (!text) {
      return res.json({ unicodeText: '', lines: [], count: 0 });
    }
    const converted = convertLegacyToUnicode(text, encoding || 'BAMINI');
    const { normalized, fixesCount } = normalizeTamilScript(converted);

    const rawLines = normalized.split('\n');
    const lines = rawLines.map((lineStr, idx) => {
      const words = lineStr.split(/\s+/).filter(Boolean);
      const enriched = enrichWordTokens(words);
      let lineType: 'HEADER' | 'PARAGRAPH' | 'SIGNATURE' | 'REFERENCE' | 'SUBJECT' = 'PARAGRAPH';
      if (idx === 0 || lineStr.includes('அரசாணை') || lineStr.includes('அரசு')) lineType = 'HEADER';
      else if (lineStr.startsWith('பார்வை') || lineStr.startsWith('பார்வை:')) lineType = 'REFERENCE';
      else if (lineStr.startsWith('பொருள்') || lineStr.startsWith('பொருள்:')) lineType = 'SUBJECT';
      else if (lineStr.includes('செயலாளர்') || lineStr.includes('ஒப்பம்') || lineStr.includes('ஆணைப்படி')) lineType = 'SIGNATURE';

      return {
        id: `line-${idx}`,
        lineNumber: idx + 1,
        type: lineType,
        tamilText: lineStr,
        confidence: 0.98,
        words: enriched
      };
    });

    res.json({
      unicodeText: normalized,
      lines,
      fixesCount,
      encoding: encoding || 'BAMINI'
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Conversion failed' });
  }
});

// ==========================================
// 4. OCR ENSEMBLE & MORPHOLOGICAL FUSION (MULTI-MODEL RESILIENT)
// ==========================================

// Helper for calling Gemini with retry backoff and fallback models
async function generateWithModelFallback(
  ai: GoogleGenAI,
  contents: any,
  systemInstruction: string,
  responseSchema: any
): Promise<{ parsedData: any; modelUsed: string }> {
  // Official, valid models in priority order
  const candidateModels = ['gemini-3.7-flash', 'gemini-3.1-flash-lite'];
  let lastError: any = null;

  for (const model of candidateModels) {
    // Up to 3 attempts per model with exponential backoff
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        console.log(`[OCR Engine] Transcribing with ${model} (attempt ${attempt + 1}/3)...`);

        const config: any = {
          systemInstruction,
          temperature: 0.1,
          maxOutputTokens: 16384,
          responseMimeType: 'application/json',
          responseSchema
        };

        if (model.includes('3.7-flash')) {
          config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
        }

        const response = await ai.models.generateContent({
          model,
          contents,
          config
        });

        if (response.text) {
          let cleanText = response.text.trim();
          // Remove Markdown code block if present
          if (cleanText.startsWith('```json')) {
            cleanText = cleanText.replace(/^```json\s*/, '').replace(/\s*```$/, '');
          } else if (cleanText.startsWith('```')) {
            cleanText = cleanText.replace(/^```\s*/, '').replace(/\s*```$/, '');
          }

          const parsed = JSON.parse(cleanText);
          console.log(`[OCR Engine] Transcription succeeded with model: ${model}`);
          return { parsedData: parsed, modelUsed: model };
        }
      } catch (err: any) {
        lastError = err;
        const errMsg = err.message || '';
        const isTransient =
          errMsg.includes('503') ||
          errMsg.includes('UNAVAILABLE') ||
          errMsg.includes('high demand') ||
          errMsg.includes('429') ||
          errMsg.includes('RESOURCE_EXHAUSTED') ||
          errMsg.includes('overloaded') ||
          errMsg.includes('fetch failed') ||
          errMsg.includes('timeout');

        console.warn(`[OCR Engine] ${model} attempt ${attempt + 1} error: ${errMsg}`);

        if (isTransient && attempt < 2) {
          // Wait with exponential backoff + jitter (1.5s, 3s)
          const waitTime = (attempt + 1) * 1500 + Math.random() * 500;
          console.log(`[OCR Engine] Retrying ${model} in ${Math.round(waitTime)}ms...`);
          await new Promise((resolve) => setTimeout(resolve, waitTime));
        } else {
          break;
        }
      }
    }
  }

  throw lastError || new Error('All model transcription attempts exhausted.');
}

app.post('/api/ocr-ensemble', guardPaidEndpoint, async (req, res) => {
  const startTime = Date.now();
  try {
    const { imageBase64, mimeType, rawText, userHint, requestedEncoding } = req.body;

    const ai = getGeminiClient();

    const systemInstruction = `You are the ultimate Tamil Document Archival & OCR Engine.
Your task is to transcribe, repair, and convert any Tamil document (Government Orders, school/college forms, declarations, applications, typewriter letters, land deeds, certificates, tables, and legacy font scans) into pristine, standard Unicode Tamil with 100% fidelity.

STRICT FIDELITY REQUIREMENTS:
1. EXACT CONTENT ONLY: Transcribe ONLY what is present in the provided image/PDF. NEVER fabricate, hallucinate, or append unrequested government departments, secretariat seals, or generic government order headers unless they are explicitly present in the document.
2. TITLES & FORM LABELS: If the document is a form or declaration (e.g. "உறுதிமொழி படிவம்"), preserve that exact title in metadata.documentTitle and as the primary header line. Accurately transcribe field labels (e.g. "பள்ளியின் பெயர்:", "Unique No:", "தலைமையாசிரியர் பெயர்:").
3. TABLES & MATRICES: If any table or grid is present (e.g. "வ.எண் | ஆசிரியர் பெயர் | ஆசிரியர் பதவி"), transcribe all column headers and all rows (including numbered blank rows 1, 2, 3, 4) in the 'tables' array and maintain row continuity in 'lines'.
4. NUMBERED LISTS & CLAUSES: Preserve numbering like "1.", "2.", "(அல்லது)", "(1)", "(2)" exactly.
5. PULLI & VOWEL ACCURACY: Ensure precise consonants with dots (க், ச், த், ப், ற், ன், ண்) and correct short/long kombu vowels (ெ, ே, ை, ொ, ோ, ௌ).
6. SANDHI & MORPHOLOGY: Keep natural, standard Tamil spelling and fix OCR glyph transpositions (e.g. "பறெுநர்" -> "பெறுநர்").`;

    const promptText = `Analyze this Tamil document / scan with high precision. Transcribe all text, labels, numbered clauses, tables, and layout structure completely into standard Tamil Unicode.

Document Name / User Hint: ${userHint || 'Tamil Document'}
Requested Mode: ${requestedEncoding || 'AUTO_DETECT'}`;

    let contents: any;

    if (imageBase64) {
      // Clean base64 data regardless of whether it is an image or PDF
      let cleanData = imageBase64;
      let effectiveMime = mimeType || 'image/jpeg';
      if (imageBase64.includes(';base64,')) {
        const parts = imageBase64.split(';base64,');
        const header = parts[0];
        const match = header.match(/^data:([^;]+)/);
        if (match) {
          effectiveMime = match[1];
        }
        cleanData = parts[1];
      } else if (imageBase64.includes(',')) {
        cleanData = imageBase64.split(',')[1];
      }

      if ((userHint && userHint.toLowerCase().endsWith('.pdf')) || effectiveMime.toLowerCase().includes('pdf')) {
        effectiveMime = 'application/pdf';
      }

      cleanData = cleanData.replace(/\s+/g, '');

      contents = {
        parts: [
          {
            inlineData: {
              data: cleanData,
              mimeType: effectiveMime
            }
          },
          { text: promptText }
        ]
      };
    } else if (rawText) {
      contents = {
        parts: [
          { text: `${promptText}\n\nDOCUMENT TEXT TO TRANSCRIBE & FUSE:\n${rawText}` }
        ]
      };
    } else {
      return res.status(400).json({ error: 'Either imageBase64 or rawText is required.' });
    }

    const responseSchema = {
      type: Type.OBJECT,
      properties: {
        detectedEncoding: {
          type: Type.STRING,
          description: 'The detected original medium (e.g. SCANNED_IMAGE_OCR, BAMINI, TYPEWRITER, UNICODE)'
        },
        encodingConfidence: { type: Type.NUMBER },
        metadata: {
          type: Type.OBJECT,
          properties: {
            documentTitle: { type: Type.STRING },
            department: { type: Type.STRING },
            orderNumber: { type: Type.STRING },
            dateStr: { type: Type.STRING },
            place: { type: Type.STRING },
            subject: { type: Type.STRING },
            reference: { type: Type.STRING },
            signatory: { type: Type.STRING },
            sealText: { type: Type.STRING },
            pageCount: { type: Type.NUMBER }
          },
          required: ['documentTitle']
        },
        fullUnicodeText: { type: Type.STRING },
        lines: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              lineNumber: { type: Type.INTEGER },
              type: {
                type: Type.STRING,
                description: 'One of HEADER, PARAGRAPH, TABLE_ROW, SIGNATURE, REFERENCE, SUBJECT, SEAL_METADATA'
              },
              tamilText: { type: Type.STRING },
              confidence: { type: Type.NUMBER },
              notes: { type: Type.STRING }
            },
            required: ['lineNumber', 'type', 'tamilText', 'confidence']
          }
        },
        tables: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              caption: { type: Type.STRING },
              headers: {
                type: Type.ARRAY,
                items: { type: Type.STRING }
              },
              rows: {
                type: Type.ARRAY,
                items: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING }
                }
              }
            },
            required: ['headers', 'rows']
          }
        },
        overallConfidence: { type: Type.NUMBER },
        morphologyNotes: {
          type: Type.ARRAY,
          items: { type: Type.STRING }
        }
      },
      required: ['metadata', 'fullUnicodeText', 'lines', 'overallConfidence']
    };

    let parsedData: any = null;
    let modelUsed: string = 'gemini-3.7-flash';

    try {
      const genResult = await generateWithModelFallback(ai, contents, systemInstruction, responseSchema);
      parsedData = genResult.parsedData;
      modelUsed = genResult.modelUsed;
    } catch (genError: any) {
      console.error('Gemini API call error after fallback attempts:', genError.message);
      
      if (rawText && rawText.trim().length > 0) {
        let fallbackText = rawText;
        if (requestedEncoding && requestedEncoding !== 'AUTO_DETECT') {
          fallbackText = convertLegacyToUnicode(fallbackText, requestedEncoding);
        }
        const { normalized } = normalizeTamilScript(fallbackText);
        const docStructure = extractTamilDocumentStructureAndMetadata(normalized, userHint);
        modelUsed = 'deterministic-fallback';
        parsedData = {
          detectedEncoding: requestedEncoding || 'UNICODE',
          encodingConfidence: 0.95,
          metadata: docStructure.metadata,
          fullUnicodeText: normalized,
          lines: docStructure.lines.map((l: any, idx: number) => ({
            lineNumber: idx + 1,
            type: l.type,
            tamilText: l.tamilText,
            confidence: 0.9,
            notes: 'Deterministic fallback (Gemini unavailable)'
          })),
          tables: docStructure.tables,
          overallConfidence: 0.95
        };
      } else {
        return res.status(503).json({
          error: `மாதிரி தற்காலிகமாக அதிக தேவையில் உள்ளது (Model is experiencing temporary high demand). தயவுசெய்து சிறிது நேரம் கழித்து மீண்டும் முயற்சிக்கவும்.`,
          details: genError.message || 'Service unavailable'
        });
      }
    }

    const secondOcrCandidate = imageBase64 && process.env.ENABLE_SECOND_OCR === 'true'
      ? await runSecondOcr({ data: Buffer.from((imageBase64.includes(',') ? imageBase64.split(',').pop()! : imageBase64).replace(/\s+/g, ''), 'base64'), mimeType: mimeType || 'image/jpeg' })
      : unavailableSecondOcr(imageBase64
        ? 'Second OCR disabled (set ENABLE_SECOND_OCR=true to enable the Python/Tesseract comparison).'
        : 'Second OCR is only evaluated for image/PDF input.');
    const disagreementDiagnostics = compareOcrCandidates(parsedData.fullUnicodeText || '', secondOcrCandidate);

    // Enrich line tokens with morphological, sandhi, and ISO 15919 transliteration data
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
        else if (w.confidence >= 0.80) medCount++;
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
    const ledger = createEvidenceLedger({
      rawText,
      normalizedText: parsedData.fullUnicodeText || enrichedLines.map((l: any) => l.tamilText).join('\n'),
      requestedEncoding: requestedEncoding || 'AUTO_DETECT',
      conversionPerformed: Boolean(rawText && requestedEncoding && requestedEncoding !== 'AUTO_DETECT' && modelUsed === 'deterministic-fallback'),
      normalizationFixes: totalLigaturesFixed,
      words: flattenedWords,
      selectedGeminiModel: modelUsed === 'deterministic-fallback' ? undefined : modelUsed,
      decisionState: modelUsed === 'deterministic-fallback' ? 'DETERMINISTIC' : 'SELECTED'
    });

    const claimDecisions = buildOcrClaimDecisions(flattenedWords.map((word: any) => ({ observedValue: word.originalText || word.text, proposedValue: word.text, sourceAgreementCount: 1, independentSourceCount: 1 })));

    const result = {
      detectedEncoding: parsedData.detectedEncoding || (imageBase64 ? 'SCANNED_IMAGE_OCR' : 'UNICODE'),
      encodingConfidence: parsedData.encodingConfidence || 0.96,
      processingMethod: imageBase64 ? 'OCR_ENSEMBLE' : 'HYBRID_FUSED',
      metadata: {
        documentTitle: parsedData.metadata?.documentTitle || 'தமிழ் ஆவணம் (Tamil Document)',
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
      fullUnicodeText: parsedData.fullUnicodeText || enrichedLines.map((l: any) => l.tamilText).join('\n'),
      lines: enrichedLines,
      tables: (parsedData.tables || []).map((t: any, tidx: number) => ({
        id: `tbl-${tidx + 1}`,
        caption: t.caption || '',
        headers: t.headers || [],
        rows: t.rows || []
      })),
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
      secondOcr: secondOcrCandidate,
      disagreementDiagnostics,
      logs: [
        modelUsed === 'deterministic-fallback'
          ? 'Gemini unavailable — used deterministic offline converter'
          : `OCR Ensemble completed with ${modelUsed}`,
        `Extracted ${enrichedLines.length} lines and ${(parsedData.tables || []).length} structured tables`,
        `Identified ${govTermsCount} official Tamil terminology tokens and ${sandhiCount} sandhi junctions`,
        `Normalized ${totalLigaturesFixed} ligatures & kombu sequences`
      ]
    };

    res.json(result);
  } catch (error: any) {
    console.error('OCR ensemble error:', error);
    res.status(500).json({
      error: error.message || 'OCR processing failed',
      processingTimeMs: Date.now() - startTime
    });
  }
});

// ==========================================
// 5. MORPHOLOGY & SANDHI ENRICHMENT API
// ==========================================
app.post('/api/morphology-sandhi', (req, res) => {
  try {
    const { text } = req.body;
    if (!text) return res.json({ enrichedLines: [] });

    const { normalized, fixesCount } = normalizeTamilScript(text);
    const rawLines = normalized.split('\n');

    const enrichedLines = rawLines.map((lineStr, idx) => {
      const words = lineStr.split(/\s+/).filter(Boolean);
      const enrichedWords = enrichWordTokens(words);
      return {
        id: `line-${idx + 1}`,
        lineNumber: idx + 1,
        type: 'PARAGRAPH',
        tamilText: lineStr,
        confidence: 0.97,
        words: enrichedWords
      };
    });

    res.json({
      normalizedText: normalized,
      fixesCount,
      enrichedLines
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Morphology analysis failed' });
  }
});

// ==========================================
// VITE MIDDLEWARE / STATIC ASSETS SETUP
// ==========================================
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Tamil DOCX Engine server running at http://localhost:${PORT}`);
  });
}

startServer();
