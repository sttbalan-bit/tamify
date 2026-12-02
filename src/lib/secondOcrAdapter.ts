import { spawn } from 'child_process';
import { mkdtemp, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import path from 'path';

export interface SecondOcrBox { x: number; y: number; width: number; height: number; text?: string; }
export interface SecondOcrResult { source: 'TESSERACT'; text: string; words: string[]; boxes: SecondOcrBox[]; confidence?: number; diagnostics: string[]; available: boolean; }
export interface DisagreementDiagnostics { exactLineAgreement: number; wordDisagreementCount: number; tamilWordDisagreementCount: number; numericDateDisagreementCount: number; boundingBoxOverlap: number | null; }

const wordsOf = (text: string) => text.split(/\s+/).filter(Boolean);
const tamilWord = (word: string) => /[\u0B80-\u0BFF]/.test(word);
const numericDate = (word: string) => /\d/.test(word);

export function unavailableSecondOcr(message: string): SecondOcrResult { return { source: 'TESSERACT', text: '', words: [], boxes: [], diagnostics: [message], available: false }; }

export async function runSecondOcr(input: { data: Buffer; mimeType: string }): Promise<SecondOcrResult> {
  const extension = input.mimeType.includes('pdf') ? '.pdf' : input.mimeType.includes('png') ? '.png' : '.jpg';
  const work = await mkdtemp(path.join(tmpdir(), 'tamify-tesseract-'));
  const filePath = path.join(work, `input${extension}`);
  try {
    await writeFile(filePath, input.data);
    const python = process.env.PYTHON || 'python';
    const code = "import sys,json; from tamil_ocr_engine import run_offline_ocr; print(json.dumps(run_offline_ocr(sys.argv[1]),ensure_ascii=False))";
    const output = await new Promise<string>((resolve, reject) => {
      const child = spawn(python, ['-c', code, filePath], { cwd: path.join(process.cwd(), 'python_offline_suite') });
      const timeoutMs = Number(process.env.SECOND_OCR_TIMEOUT_MS) || 60000;
      const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error(`Python OCR timed out after ${timeoutMs}ms`)); }, timeoutMs);
      child.on('close', () => clearTimeout(timer));
      let stdout = ''; let stderr = '';
      child.stdout.on('data', chunk => { stdout += chunk; }); child.stderr.on('data', chunk => { stderr += chunk; });
      child.on('error', reject); child.on('close', exit => exit === 0 ? resolve(stdout) : reject(new Error(stderr || `Python exited ${exit}`)));
    });
    const parsed = JSON.parse(output);
    const text = parsed.fullUnicodeText || '';
    if (/\[OCR library pytesseract not installed/i.test(text)) return unavailableSecondOcr('Tesseract is unavailable in the local Python environment.');
    return { source: 'TESSERACT', text, words: wordsOf(text), boxes: [], confidence: parsed.overallConfidence, diagnostics: ['Python offline OCR completed.'], available: true };
  } catch (error: any) { return unavailableSecondOcr(error.message || 'Python/Tesseract adapter failed.'); }
  finally { await rm(work, { recursive: true, force: true }); }
}

export function compareOcrCandidates(geminiText: string, tesseract: SecondOcrResult): DisagreementDiagnostics {
  if (!tesseract.available) return { exactLineAgreement: 0, wordDisagreementCount: 0, tamilWordDisagreementCount: 0, numericDateDisagreementCount: 0, boundingBoxOverlap: null };
  const geminiLines = geminiText.split('\n').filter(Boolean); const tessLines = tesseract.text.split('\n').filter(Boolean);
  const exactLineAgreement = Math.min(geminiLines.length, tessLines.length) === 0 ? 0 : geminiLines.filter((line, i) => line === tessLines[i]).length;
  const geminiWords = wordsOf(geminiText); const max = Math.max(geminiWords.length, tesseract.words.length); let wordDisagreementCount = 0; let tamilWordDisagreementCount = 0; let numericDateDisagreementCount = 0;
  for (let i = 0; i < max; i++) if (geminiWords[i] !== tesseract.words[i]) { wordDisagreementCount++; if (tamilWord(geminiWords[i] || '') || tamilWord(tesseract.words[i] || '')) tamilWordDisagreementCount++; if (numericDate(geminiWords[i] || '') || numericDate(tesseract.words[i] || '')) numericDateDisagreementCount++; }
  return { exactLineAgreement, wordDisagreementCount, tamilWordDisagreementCount, numericDateDisagreementCount, boundingBoxOverlap: tesseract.boxes.length ? 0 : null };
}
