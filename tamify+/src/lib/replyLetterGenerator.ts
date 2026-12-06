/**
 * Return (Reply) Letter Generator for Uploaded Tamil & English Official Letters
 * Extracts Sender, Recipient, Reference No, Date, Subject (பொருள்), Reference (பார்வை),
 * and core request, then generates a formal administrative reply ready for TAU-Marutham DOCX export.
 */
import { OCRProcessResult } from '../types';
import { getStoredGeminiKey } from './androidBridge';
import { runDeterministicOfflineOcr } from './clientOcrEngine';
import { generateTamilDocxBlob } from './docxGenerator';
import { callGeminiWithFallback } from './geminiRestClient';

export type ReplyStance =
  | 'APPROVE'
  | 'ACKNOWLEDGE_REVIEW'
  | 'REQUEST_CLARIFICATION'
  | 'DECLINE';

export type ReplyLanguage = 'TAMIL' | 'ENGLISH' | 'BILINGUAL';

export interface ExtractedLetterBrief {
  originalSender: string;
  originalRecipient: string;
  referenceNumber: string;
  letterDate: string;
  subject: string;
  referenceLine: string;
  coreRequestSummary: string;
}

export interface ReturnLetterOptions {
  stance: ReplyStance;
  language: ReplyLanguage;
  replyFromName?: string;
  replyFromDesignation?: string;
  replyRefNumber?: string;
  customInstruction?: string;
}

export interface ReturnLetterDraft {
  title: string;
  bodyText: string;
  generatedBy: 'GEMINI_AI' | 'OFFLINE_TEMPLATE' | 'MODEL_LETTER';
  /** Department model letter kept as an exact-format template; bodyText is then the reply content only. */
  template?: import('./modelTemplate').ModelTemplate;
  brief: ExtractedLetterBrief;
}

export function extractLetterBrief(result: OCRProcessResult): ExtractedLetterBrief {
  const cleanText = (s: string) => s.replace(/\s*\|\s*/g, ' ').replace(/\s{2,}/g, ' ').trim();
  const lines = result.lines.map((l) => cleanText(l.tamilText)).filter(Boolean);
  let originalSender = '';
  let originalRecipient = '';
  let subject = result.metadata?.subject ? cleanText(result.metadata.subject) : '';
  let referenceLine = result.metadata?.reference ? cleanText(result.metadata.reference) : '';
  const referenceNumber = result.metadata?.orderNumber ? cleanText(result.metadata.orderNumber) : '';
  const letterDate =
    result.metadata?.dateStr || new Date().toLocaleDateString('en-IN');

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!originalSender && /^(அனுப்புநர்|From)[:\s-]*/i.test(line)) {
      const inlineVal = line.replace(/^(அனுப்புநர்|From)[:\s-]*/i, '').trim();
      const nextLines = lines
        .slice(i + 1, i + 4)
        .filter((nl) => !/^(பெறுநர்|To|பொருள்|பார்வை|ஐயா|Subject|நகல்)/i.test(nl));
      originalSender = [inlineVal, ...nextLines].filter(Boolean).join(', ');
    }
    if (!originalRecipient && /^(பெறுநர்|To)[:\s-]*/i.test(line)) {
      const inlineVal = line.replace(/^(பெறுநர்|To)[:\s-]*/i, '').trim();
      const nextLines = lines
        .slice(i + 1, i + 4)
        .filter((nl) => !/^(பொருள்|பார்வை|ஐயா|மதிப்பிற்குரிய|Subject|Sir|நகல்)/i.test(nl));
      originalRecipient = [inlineVal, ...nextLines].filter(Boolean).join(', ');
    }
    if (!subject && /(பொருள்|Subject)\s*:/i.test(line)) {
      subject = line.replace(/^.*?(?:பொருள்|Subject)\s*[:\s-]*/i, '').trim();
    }
    if (!referenceLine && /(பார்வை|Ref|Reference)\s*:/i.test(line)) {
      referenceLine = line.replace(/^.*?(?:பார்வை|Ref|Reference)\s*[:\s-]*/i, '').trim();
    }
  }

  const bodyLines = lines.filter(
    (l) =>
      !/^(அனுப்புநர்|பெறுநர்|பொருள்|பார்வை|From|To|Subject|Reference|\/\/)/i.test(l)
  );
  const coreRequestSummary =
    subject ||
    bodyLines.slice(0, 3).join(' ').slice(0, 220) ||
    result.metadata?.documentTitle ||
    'தங்களின் கடிதத்தில் கோரப்பட்டுள்ள விவரம்';

  return {
    originalSender: originalSender || (result.metadata?.signatory ? cleanText(result.metadata.signatory) : '') || 'அனுப்புநர்',
    originalRecipient:
      originalRecipient || (result.metadata?.department ? cleanText(result.metadata.department) : '') || 'தொடர்புடைய அலுவலர்',
    referenceNumber: referenceNumber || 'முந்தைய கடிதம்',
    letterDate,
    subject: subject || result.metadata?.documentTitle || 'கடிதப் பொருள்',
    referenceLine,
    coreRequestSummary
  };
}

const ENGLISH_DECISION: Record<ReplyStance, string> = {
    APPROVE:
      'After careful verification of the cited records and enclosures, your request has been approved. Necessary administrative action is hereby ordered accordingly.',
    ACKNOWLEDGE_REVIEW:
      'Receipt of your letter referenced above is hereby acknowledged. The matter is currently under administrative scrutiny, and final orders will be communicated in due course.',
    REQUEST_CLARIFICATION:
      'Upon scrutinizing your representation, additional supporting documents / clarifications are required to proceed further. Kindly furnish the attested copies within 7 working days.',
    DECLINE:
      'After examining the existing rules and records, I regret to inform you that your request cannot be acceded to under the extant guidelines.'
};

const TAMIL_DECISION: Record<ReplyStance, string> = {
    APPROVE:
      'பார்வையில் காணும் தங்களின் கடிதம் மற்றும் இணைப்பு ஆவணங்கள் கவனமாகப் பரிசீலிக்கப்பட்டு, தங்களின் கோரிக்கைக்கு ஒப்புதல் அளிக்கப்படுகிறது. அதன்படி உரிய மேல் நடவடிக்கை எடுக்க ஆணையிடப்படுகிறது.',
    ACKNOWLEDGE_REVIEW:
      'பார்வையில் காணும் தங்களின் கடிதம் இவ்வலுவலகத்தில் பெற்றுக்கொள்ளப்பட்டது. அக்கடிதத்தில் கோரப்பட்டுள்ள பொருள் குறித்து உரிய ஆவணங்கள் சரிபார்க்கப்பட்டு வருகின்றன; பரிசீலனைக்குப் பின்னர் இறுதி ஆணை வழங்கப்படும்.',
    REQUEST_CLARIFICATION:
      'பார்வையில் காணும் தங்களின் கடிதத்தின் மீது மேல் நடவடிக்கை மேற்கொள்ள, தொடர்புடைய சான்றளிக்கப்பட்ட கூடுதல் ஆவணங்கள் மற்றும் விளக்க அறிக்கையை 7 வேலை நாட்களுக்குள் சமர்ப்பிக்குமாறு கேட்டுக்கொள்ளப்படுகிறது.',
    DECLINE:
      'பார்வையில் காணும் தங்களின் கடிதம் நடைமுறையில் உள்ள அரசு விதிகளின்படி ஆய்வு செய்யப்பட்டது. தற்போதைய விதிமுறைகளின்படி தங்களின் கோரிக்கையை ஏற்க இயலாது என்பதை வருத்தத்துடன் தெரிவித்துக்கொள்கிறோம்.'
};

/**
 * Reply content only (no address / subject / signature): the decision paragraph
 * and the officer's own instruction. Used inside a department model letter.
 */
export function buildReplyParagraphs(options: Pick<ReturnLetterOptions, 'stance' | 'language' | 'customInstruction'>): string[] {
  const own = options.customInstruction?.trim();
  if (options.language === 'ENGLISH') return [ENGLISH_DECISION[options.stance], ...(own ? [own] : [])];
  const out = [TAMIL_DECISION[options.stance], ...(own ? [own] : [])];
  if (options.language === 'BILINGUAL') out.push(ENGLISH_DECISION[options.stance]);
  return out;
}

export function buildOfflineReturnLetterDraft(
  result: OCRProcessResult,
  options: ReturnLetterOptions,
  briefInput?: ExtractedLetterBrief
): ReturnLetterDraft {
  const brief = briefInput || extractLetterBrief(result);
  const todayStr = new Date().toLocaleDateString('en-IN');
  const replyFrom =
    [options.replyFromName, options.replyFromDesignation].filter(Boolean).join(', ') ||
    brief.originalRecipient;
  const replyTo = brief.originalSender;
  const refCite = [brief.referenceNumber, brief.letterDate].filter(Boolean).join(' • நாள்: ');

  if (options.language === 'ENGLISH') {
    const decisionPara = ENGLISH_DECISION[options.stance];

    const extra = options.customInstruction?.trim()
      ? `\nAdditional Remarks: ${options.customInstruction.trim()}\n`
      : '';

    const bodyText = `OFFICIAL REPLY LETTER

From:
${replyFrom}

To:
${replyTo}

Ref No: ${options.replyRefNumber || 'Rc.No. / Reply / ' + new Date().getFullYear()} | Date: ${todayStr}

Sir / Madam,

Sub: ${brief.subject} — Reply — Reg.
Ref: Your Letter ${brief.referenceNumber} dated ${brief.letterDate}.

With reference to your letter cited above regarding "${brief.coreRequestSummary}", you are informed as follows:

${decisionPara}
${extra}
Yours faithfully,

${options.replyFromDesignation?.split('\n')[0].trim() || 'Authorized Signatory'}`;

    return {
      title: `Reply - ${brief.subject.slice(0, 40)}`,
      bodyText,
      generatedBy: 'OFFLINE_TEMPLATE',
      brief
    };
  }


  const tamilDecision = TAMIL_DECISION[options.stance];

  const extraTamil = options.customInstruction?.trim()
    ? `\nகூடுதல் குறிப்பு: ${options.customInstruction.trim()}\n`
    : '';

  const bilingualSection =
    options.language === 'BILINGUAL'
      ? `\n--------------------------------------------------\n[ENGLISH SUMMARY FOR RECORD]\nSub: ${brief.subject}\nRef: Letter ${brief.referenceNumber} (${brief.letterDate})\nAction: ${
          options.stance === 'APPROVE'
            ? 'Request Approved.'
            : options.stance === 'ACKNOWLEDGE_REVIEW'
            ? 'Acknowledged & Under Review.'
            : options.stance === 'REQUEST_CLARIFICATION'
            ? 'Additional documents / clarification requested.'
            : 'Request declined as per extant rules.'
        }\n`
      : '';

  const bodyText = `பதில் கடிதம் (OFFICIAL RETURN LETTER)

அனுப்புநர்
${replyFrom}

பெறுநர்
${replyTo}

ந.க.எண்: ${options.replyRefNumber || `பதில்/${new Date().getFullYear()}`}    நாள்: ${todayStr}

மதிப்பிற்குரிய ஐயா / அம்மையீர்,

பொருள்: ${brief.subject} - பதில் தெரிவித்தல் - தொடர்பாக.
பார்வை: தங்களின் கடிதம் (${refCite}).

மேற்காணும் பொருள் தொடர்பாக, பார்வையில் காணும் தங்களின் கடிதத்தில் குறிப்பிடப்பட்டுள்ள ("${brief.coreRequestSummary}") விவரங்களின் அடிப்படையில் பின்வருமாறு தெரிவிக்கப்படுகிறது:

${tamilDecision}
${extraTamil}${bilingualSection}
தங்கள் உண்மையுள்ள,

${options.replyFromDesignation?.split('\n')[0].trim() || 'அலுவலர் கையொப்பம்'}`;

  return {
    title: `பதில்_கடிதம்_${brief.subject.slice(0, 30)}`,
    bodyText,
    generatedBy: 'OFFLINE_TEMPLATE',
    brief
  };
}

export async function generateReturnLetterDraft(
  result: OCRProcessResult,
  options: ReturnLetterOptions,
  briefOverride?: ExtractedLetterBrief
): Promise<ReturnLetterDraft> {
  const brief = briefOverride || extractLetterBrief(result);
  const apiKey = getStoredGeminiKey();

  if (!apiKey) {
    return buildOfflineReturnLetterDraft(result, options, brief);
  }

  try {
    const stanceDesc = {
      APPROVE: 'Approve the request clearly and state next administrative steps.',
      ACKNOWLEDGE_REVIEW: 'Acknowledge receipt politely and state the file is under review.',
      REQUEST_CLARIFICATION: 'Request missing supporting documents / clarification within 7 days.',
      DECLINE: 'Politely decline the request citing regulatory/procedural infeasibility.'
    }[options.stance];

    const langInstruction =
      options.language === 'ENGLISH'
        ? 'Draft the complete official reply letter in formal administrative English.'
        : options.language === 'BILINGUAL'
        ? 'Draft the complete official reply letter in formal Tamil Nadu Government Tamil format followed by a concise English official summary.'
        : 'Draft the complete formal Tamil Nadu official reply letter (அனுப்புநர், பெறுநர், ந.க.எண், நாள், பொருள், பார்வை, உடல், தங்கள் உண்மையுள்ள) in standard Unicode Tamil.';

    const prompt = `You are a Senior Government & Legal Administrative Officer drafting an authentic Return (Reply) Letter.

ORIGINAL UPLOADED LETTER METADATA:
- Original Sender: ${brief.originalSender}
- Original Recipient: ${brief.originalRecipient}
- Reference / Order No: ${brief.referenceNumber}
- Original Date: ${brief.letterDate}
- Subject: ${brief.subject}

ORIGINAL LETTER CONTENT:
${result.fullUnicodeText.slice(0, 6000)}

REPLY REQUIREMENTS:
- ${langInstruction}
- Decision / Stance: ${stanceDesc}
- Reply Sender (From): ${[options.replyFromName, options.replyFromDesignation].filter(Boolean).join(', ') || brief.originalRecipient}
- Reply To (Recipient): ${brief.originalSender}
- Reply Reference No: ${options.replyRefNumber || `Reply/${new Date().getFullYear()}`}
- Extra User Instructions: ${options.customInstruction || 'None'}

Respond in JSON with fields: title (short document title) and bodyText (clean formatted letter ready for DOCX export, no markdown asterisks).`;

    const aiResult = await callGeminiWithFallback<{ title?: string; bodyText?: string }>({
      apiKey,
      parts: [{ text: prompt }],
      temperature: 0.2,
      responseSchema: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          bodyText: { type: 'string' }
        },
        required: ['title', 'bodyText']
      },
      timeoutMs: 45000
    });

    const parsed = aiResult?.parsedData;
    if (parsed?.bodyText) {
      return {
        title: parsed.title || `பதில் கடிதம் - ${brief.subject}`,
        bodyText: parsed.bodyText,
        generatedBy: 'GEMINI_AI',
        brief
      };
    }
  } catch (err) {
    console.warn('Gemini reply draft fallback to offline template:', err);
  }

  return buildOfflineReturnLetterDraft(result, options, brief);
}

export async function generateReturnLetterDocxBlob(
  draft: ReturnLetterDraft,
  fontFamily: import('./tamilFonts').TamilWordFont = 'TAU-Marutham'
): Promise<Blob> {
  const ocrLike = runDeterministicOfflineOcr(draft.bodyText, 'UNICODE', draft.title);
  return await generateTamilDocxBlob(ocrLike, {
    documentTitle: draft.title,
    fontSize: 12,
    fontFamily,
    includeHeaderLetterhead: false,
    includeDocumentMetadata: false,
    tableBorderColor: 'CBD5E0',
    lineSpacing: 1.2,
    pageOrientation: 'portrait',
    includePronunciationAppendix: false,
    includeConfidenceSummary: false
  });
}
