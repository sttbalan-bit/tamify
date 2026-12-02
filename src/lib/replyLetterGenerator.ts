/**
 * Return (Reply) Letter Generator for Uploaded Tamil & English Official Letters
 * Extracts Sender, Recipient, Reference No, Date, Subject (பொருள்), Reference (பார்வை),
 * and core request, then generates a formal administrative reply ready for TAU-Marutham DOCX export.
 */
import { OCRProcessResult } from '../types';
import { getStoredGeminiKey } from './androidBridge';
import { callGeminiWithFallback } from './geminiRestClient';
import {
  OfficialLetter,
  buildOfficialLetterDocx,
  composeReply,
  emptyLetter,
  formatOfficialLetter,
  parseOfficialLetter,
  postOf,
  replyFromLinesOf
} from './officialLetter';

export type ReplyStance =
  | 'SUBMIT_DETAILS'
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
  /** Address lines of the uploaded letter's அனுப்புநர் (becomes our பெறுநர்). */
  senderLines?: string[];
  /** Address lines of the uploaded letter's பெறுநர் (becomes our அனுப்புநர்). */
  recipientLines?: string[];
  /** Full structure of the uploaded letter. */
  letter?: OfficialLetter;
}

export interface ReturnLetterOptions {
  stance: ReplyStance;
  language: ReplyLanguage;
  replyFromName?: string;
  replyFromDesignation?: string;
  /** Full multi-line sender address block (அனுப்புநர்). Overrides name/designation in the From block. */
  fromAddress?: string;
  /** Full multi-line recipient address block (பெறுநர்). Overrides the extracted original sender. */
  toAddress?: string;
  replyRefNumber?: string;
  customInstruction?: string;
  /** இணைப்பு line, e.g. "1. மாணவர்கள் விவரங்கள் பட்டியல்". */
  enclosure?: string;
}

export interface ReturnLetterDraft {
  title: string;
  bodyText: string;
  generatedBy: 'GEMINI_AI' | 'OFFLINE_TEMPLATE';
  brief: ExtractedLetterBrief;
  /** Structured reply (the same content as bodyText, in the official layout). */
  letter?: OfficialLetter;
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

  // Structural parse of the official letter layout (handles side-by-side அனுப்புநர் | பெறுநர் columns).
  const letter = parseOfficialLetter(result.lines.map((l) => l.tamilText));
  if (letter.fromLines.length) originalSender = letter.fromLines.join(', ');
  if (letter.toLines.length) originalRecipient = letter.toLines.join(', ');
  if (letter.subject) subject = letter.subject;
  if (letter.references.length) referenceLine = letter.references.join('; ');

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
    referenceNumber: letter.refNo || referenceNumber || 'முந்தைய கடிதம்',
    letterDate: letter.date || letterDate,
    // No பொருள் in the letter: leave it empty (not the file name) so the reply can name the
    // circular's quoted topic instead; the field is editable.
    subject: subject || '',
    referenceLine,
    coreRequestSummary: letter.body[0]?.slice(0, 220) || coreRequestSummary,
    senderLines: letter.fromLines,
    // Our side of the reply (empty when a proceedings went to several offices: use the saved address).
    recipientLines: replyFromLinesOf(letter),
    letter
  };
}

/** Rebuilds the incoming letter structure from a (possibly user-edited) brief. */
function incomingFromBrief(brief: ExtractedLetterBrief): OfficialLetter {
  const base = brief.letter ? { ...brief.letter } : emptyLetter();
  const split = (s: string) => s.split(/\s*,\s*(?=\S)/).map((x) => x.trim()).filter(Boolean);
  // The brief fields are editable in the UI; they win over the parsed structure.
  base.fromLines = brief.senderLines?.length && brief.senderLines.join(', ') === brief.originalSender ? brief.senderLines : split(brief.originalSender);
  base.toLines = brief.recipientLines?.length && brief.recipientLines.join(', ') === brief.originalRecipient ? brief.recipientLines : split(brief.originalRecipient);
  base.subject = brief.subject;
  base.refNo = brief.referenceNumber === 'முந்தைய கடிதம்' ? base.refNo : brief.referenceNumber;
  base.date = brief.letterDate || base.date;
  return base;
}

export function buildOfflineReturnLetterDraft(
  result: OCRProcessResult,
  options: ReturnLetterOptions,
  briefInput?: ExtractedLetterBrief,
  bodyOverride?: string[],
  subjectOverride?: string
): ReturnLetterDraft {
  const brief = briefInput || extractLetterBrief(result);
  const incoming = incomingFromBrief(brief);
  const english = options.language === 'ENGLISH';

  // Our அனுப்புநர் = the uploaded letter's பெறுநர் (unless the user typed/dictated one);
  // our பெறுநர் = the uploaded letter's அனுப்புநர்.
  const fallbackFrom = [options.replyFromName, options.replyFromDesignation].filter(Boolean).join('\n');
  const fromAddress = options.fromAddress?.trim() || (incoming.toLines.length ? '' : fallbackFrom);

  const extra: string[] = [];
  if (options.customInstruction?.trim()) extra.push(options.customInstruction.trim());
  if (options.language === 'BILINGUAL' && !bodyOverride) {
    extra.push(
      `(English summary: Reply to letter ${incoming.refNo || ''}${incoming.date ? ` dated ${incoming.date}` : ''} regarding "${incoming.subject}". ` +
        { SUBMIT_DETAILS: 'Details are enclosed.', APPROVE: 'Request approved.', ACKNOWLEDGE_REVIEW: 'Acknowledged; action in progress.', REQUEST_CLARIFICATION: 'Further details requested.', DECLINE: 'Request declined as per rules.' }[options.stance] +
        ')'
    );
  }

  const letter = composeReply(incoming, {
    stance: options.stance,
    english,
    fromAddress,
    toAddress: options.toAddress,
    refNo: options.replyRefNumber,
    enclosure: options.enclosure,
    extraParagraph: extra.join(' '),
    bodyOverride,
    subjectOverride
  });

  const post = postOf(letter.fromLines) || (english ? 'Reply' : 'பதில்');
  return {
    title: english ? `Reply - ${incoming.subject.slice(0, 40)}` : `பதில்_${(incoming.subject || post).slice(0, 30)}`,
    bodyText: formatOfficialLetter(letter, english),
    generatedBy: bodyOverride ? 'GEMINI_AI' : 'OFFLINE_TEMPLATE',
    brief,
    letter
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
      SUBMIT_DETAILS: 'Submit the details / documents asked for in the incoming letter (they are enclosed), humbly forwarded.',
      APPROVE: 'Approve the request clearly and state next administrative steps.',
      ACKNOWLEDGE_REVIEW: 'Acknowledge receipt politely and state the file is under review.',
      REQUEST_CLARIFICATION: 'Request missing supporting documents / clarification within 7 days.',
      DECLINE: 'Politely decline the request citing regulatory/procedural infeasibility.'
    }[options.stance];

    const langInstruction =
      options.language === 'ENGLISH'
        ? 'Write in formal Indian administrative English.'
        : options.language === 'BILINGUAL'
        ? 'Write in formal Tamil Nadu Government Tamil, then add one short English summary paragraph.'
        : 'Write in formal Tamil Nadu Government office Tamil (Unicode), in the style "… இத்துடன் இணைக்கப்பட்டு தங்களுக்குப் பணிந்து அனுப்பப்படுகிறது."';

    const prompt = `You are drafting the BODY of an official reply letter from a Tamil Nadu government office/school.
The address blocks, reference line, salutation, enclosure and signature are added automatically — do NOT write them.

INCOMING LETTER (we are replying to it):
- From: ${brief.originalSender}
- To (us): ${brief.originalRecipient}
- Ref No: ${brief.referenceNumber}  Date: ${brief.letterDate}
- Subject: ${brief.subject}
- Full text:
${result.fullUnicodeText.slice(0, 6000)}

REPLY:
- Stance: ${stanceDesc}
- ${langInstruction}
- Extra instructions from the user: ${options.customInstruction || 'None'}
- Enclosure we attach: ${options.enclosure || 'None'}

Return JSON: "subject" = the reply subject line in the same style as the incoming one, ending with "– சார்பு." (or "– Reg." in English), changing requests like "கோருதல்" to "அனுப்புதல்";
"bodyParagraphs" = 1 to 3 short formal paragraphs only (no From/To, no "ஐயா", no signature, no headers/footers, no markdown).`;

    const aiResult = await callGeminiWithFallback<{ subject?: string; bodyParagraphs?: string[] }>({
      apiKey,
      parts: [{ text: prompt }],
      temperature: 0.2,
      responseSchema: {
        type: 'object',
        properties: {
          subject: { type: 'string' },
          bodyParagraphs: { type: 'array', items: { type: 'string' } }
        },
        required: ['subject', 'bodyParagraphs']
      },
      timeoutMs: 45000
    });

    const parsed = aiResult?.parsedData;
    const paras = (parsed?.bodyParagraphs || []).map((p) => p.replace(/\*+/g, '').trim()).filter(Boolean);
    if (paras.length) {
      return buildOfflineReturnLetterDraft(
        result,
        { ...options, customInstruction: undefined },
        brief,
        paras,
        parsed?.subject?.replace(/\*+/g, '').trim()
      );
    }
  } catch (err) {
    console.warn('Gemini reply draft fallback to offline template:', err);
  }

  return buildOfflineReturnLetterDraft(result, options, brief);
}

export async function generateReturnLetterDocxBlob(
  draft: ReturnLetterDraft,
  fontFamily: 'TAU-Marutham' | 'Nirmala UI' | 'Noto Sans Tamil' | 'Latha' = 'TAU-Marutham'
): Promise<Blob> {
  // The editable text is the source of truth: re-read it into the official layout.
  const english = /^\s*From\b/i.test(draft.bodyText);
  const letter = parseOfficialLetter(draft.bodyText);
  return buildOfficialLetterDocx(letter, { font: fontFamily, fontSizePt: 11, english });
}
