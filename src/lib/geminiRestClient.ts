/**
 * Resilient Gemini REST Client for Tamify (Android & Web)
 *
 * Handles live Gemini model priority (`gemini-3.8-flash` first), dynamic model
 * discovery via `/v1beta/models`, strict-schema fallback, and Gemini
 * Interactions API (`/v1beta/interactions`) failover so new API keys do not
 * break when older models such as `gemini-2.0-flash` are retired.
 */

export const GEMINI_V1BETA_BASE = 'https://generativelanguage.googleapis.com/v1beta';

export const DEFAULT_GEMINI_MODELS = [
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash',
  'gemini-2.5-flash'
] as const;

export interface GeminiPart {
  text?: string;
  inlineData?: {
    mimeType: string;
    data: string;
  };
}

export interface GeminiRequestOptions {
  apiKey: string;
  parts: GeminiPart[];
  systemInstruction?: string;
  responseSchema?: Record<string, unknown>;
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
  preferredModels?: string[];
}

export interface GeminiResponseResult<T = any> {
  parsedData: T;
  rawText: string;
  modelUsed: string;
  endpointUsed: 'generateContent' | 'interactions';
}

interface DiscoveredModelCacheEntry {
  models: string[];
  fetchedAt: number;
}

const MAX_DISCOVERED_MODELS_TO_TRY = 3;
const DISCOVERY_CACHE_TTL_MS = 10 * 60 * 1000;
const discoveredModelsCache = new Map<string, DiscoveredModelCacheEntry>();

const EXCLUDED_MODEL_PATTERN =
  /(embedding|aqa|imagen|veo|lyria|chirp|tts|native-audio|robotics|computer-use|gemini-1\.|gemini-2\.0)/i;

/**
 * Computes a deterministic preference rank for sorting discovered Gemini models.
 */
function scoreModelPreference(modelId: string): number {
  const lower = modelId.toLowerCase();
  if (lower === 'gemini-3.8-flash') return 1000;
  if (/^gemini-3\.8-flash/.test(lower)) return 960;

  let score = 500;
  const verMatch = lower.match(/^gemini-(\d+)\.(\d+)/);
  if (verMatch) {
    const major = parseInt(verMatch[1], 10);
    const minor = parseInt(verMatch[2], 10);
    score = 600 + major * 50 + minor * 5;
  } else if (lower.startsWith('gemini-')) {
    score = 550;
  }

  if (lower.includes('-flash-lite')) {
    score += 35;
  } else if (lower.includes('-flash')) {
    score += 45;
  } else if (lower.includes('-pro')) {
    score += 15;
  }

  if (lower.includes('-preview') || lower.includes('-exp')) {
    score -= 10;
  }

  return score;
}

/**
 * Filters and ranks raw `/v1beta/models` response entries into live text/multimodal
 * Gemini model IDs suitable for OCR and official Tamil letter drafting.
 */
export function parseGeminiModelListResponse(payload: any): string[] {
  const rawModels = Array.isArray(payload?.models) ? payload.models : [];
  const seen = new Set<string>();
  const validModels: string[] = [];

  for (const entry of rawModels) {
    const rawName = typeof entry?.name === 'string' ? entry.name.trim() : '';
    if (!rawName) continue;
    const modelId = rawName.replace(/^models\//i, '');
    if (!/^gemini-/i.test(modelId)) continue;
    if (EXCLUDED_MODEL_PATTERN.test(modelId)) continue;

    if (Array.isArray(entry.supportedGenerationMethods)) {
      const methods = entry.supportedGenerationMethods.map((m: unknown) =>
        String(m).toLowerCase()
      );
      const supportsGeneration =
        methods.includes('generatecontent') || methods.includes('createinteraction');
      if (!supportsGeneration) continue;
    }

    if (!seen.has(modelId)) {
      seen.add(modelId);
      validModels.push(modelId);
    }
  }

  return validModels.sort((a, b) => scoreModelPreference(b) - scoreModelPreference(a));
}

/**
 * Extracts raw text output from a standard `generateContent` JSON payload.
 */
export function extractTextFromGenerateContentResponse(payload: any): string {
  const parts = payload?.candidates?.[0]?.content?.parts;
  if (Array.isArray(parts)) {
    const collected = parts
      .filter((p: any) => !p?.thought && typeof p?.text === 'string')
      .map((p: any) => p.text as string)
      .join('\n')
      .trim();
    if (collected) return collected;
  }
  const direct = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
  return typeof direct === 'string' ? direct.trim() : '';
}

/**
 * Extracts raw text output from a Gemini Interactions API (`/v1beta/interactions`) payload.
 */
export function extractTextFromInteractionsResponse(payload: any): string {
  const collectPartsText = (container: any): string => {
    const parts = Array.isArray(container?.parts)
      ? container.parts
      : Array.isArray(container?.content?.parts)
        ? container.content.parts
        : null;
    if (!parts) return '';
    return parts
      .filter((p: any) => !p?.thought && typeof p?.text === 'string')
      .map((p: any) => p.text as string)
      .join('\n')
      .trim();
  };

  if (Array.isArray(payload?.outputs)) {
    const textChunks: string[] = [];
    for (const out of payload.outputs) {
      if (!out || out.type === 'thought') continue;
      if (typeof out.text === 'string' && out.text.trim()) {
        textChunks.push(out.text.trim());
      } else {
        const nested = collectPartsText(out);
        if (nested) textChunks.push(nested);
      }
    }
    if (textChunks.length > 0) {
      return textChunks.join('\n').trim();
    }
  }

  if (typeof payload?.output_text === 'string' && payload.output_text.trim()) {
    return payload.output_text.trim();
  }

  if (Array.isArray(payload?.steps)) {
    for (let i = payload.steps.length - 1; i >= 0; i--) {
      const step = payload.steps[i];
      if (!step || step.type === 'thought') continue;
      const isModelStep =
        step.type === 'model_output' ||
        step.role === 'model' ||
        step.type === 'text' ||
        typeof step.text === 'string';
      if (!isModelStep) continue;
      if (typeof step.text === 'string' && step.text.trim()) {
        return step.text.trim();
      }
      const nested = collectPartsText(step);
      if (nested) return nested;
    }
  }

  return extractTextFromGenerateContentResponse(payload);
}

/**
 * Strips markdown code fences and outer wrapper prose around a JSON object/array string.
 */
export function extractJsonFromModelText(rawText: string): string {
  let cleanText = (rawText || '').trim();
  if (!cleanText) return '';

  const fencedMatch = cleanText.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fencedMatch?.[1]) {
    cleanText = fencedMatch[1].trim();
  } else if (cleanText.startsWith('```')) {
    cleanText = cleanText
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }

  try {
    JSON.parse(cleanText);
    return cleanText;
  } catch {
    const firstObj = cleanText.indexOf('{');
    const lastObj = cleanText.lastIndexOf('}');
    if (firstObj !== -1 && lastObj > firstObj) {
      return cleanText.slice(firstObj, lastObj + 1).trim();
    }

    const firstArr = cleanText.indexOf('[');
    const lastArr = cleanText.lastIndexOf(']');
    if (firstArr !== -1 && lastArr > firstArr) {
      return cleanText.slice(firstArr, lastArr + 1).trim();
    }

    return cleanText;
  }
}

/**
 * Parses model text output into a typed JSON object/array with helpful diagnostics on failure.
 */
function parseJsonPayload<T>(rawText: string): T {
  const jsonText = extractJsonFromModelText(rawText);
  if (!jsonText) {
    throw new Error('Gemini returned an empty response body.');
  }
  return JSON.parse(jsonText) as T;
}

/**
 * Discovers live Gemini models available to the caller's API key.
 */
export async function discoverLiveGeminiModels(
  apiKey: string,
  timeoutMs = 15000
): Promise<string[]> {
  const cacheKey = apiKey.slice(0, 12) + ':' + apiKey.length;
  const cached = discoveredModelsCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < DISCOVERY_CACHE_TTL_MS) {
    return cached.models;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(
      `${GEMINI_V1BETA_BASE}/models`,
      { method: 'GET', headers: { 'x-goog-api-key': apiKey }, signal: controller.signal }
    );
    if (!response.ok) {
      return [];
    }
    const json = await response.json();
    const models = parseGeminiModelListResponse(json);
    if (models.length > 0) {
      discoveredModelsCache.set(cacheKey, { models, fetchedAt: Date.now() });
    }
    return models;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

function isInvalidApiKeyError(status: number, message: string): boolean {
  if (status === 401) return true;
  if (/API_KEY_INVALID|API key not valid|invalid api key|key expired/i.test(message)) {
    return true;
  }
  return status === 403 && !/model/i.test(message);
}

function isModelUnavailableError(status: number, message: string): boolean {
  return (
    status === 404 ||
    /no longer available|not found|not supported for generateContent|deprecated|unknown model|interactions api/i.test(
      message
    )
  );
}

function isSchemaRejectError(status: number, message: string): boolean {
  return (
    status === 400 &&
    /response_schema|responseSchema|response_format|schema|JSON mode|additionalProperties/i.test(
      message
    )
  );
}

async function performSingleGenerateContent(
  apiKey: string,
  model: string,
  options: GeminiRequestOptions,
  includeSchema: boolean
): Promise<{ ok: boolean; status: number; message: string; payload?: any }> {
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? 65000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const generationConfig: Record<string, unknown> = {
    temperature: options.temperature ?? 0.1,
    maxOutputTokens: options.maxOutputTokens ?? 16384,
    responseMimeType: 'application/json'
  };
  if (includeSchema && options.responseSchema) {
    generationConfig.responseSchema = options.responseSchema;
  }

  const body: Record<string, unknown> = {
    contents: [{ role: 'user', parts: options.parts }],
    generationConfig
  };
  if (options.systemInstruction) {
    body.systemInstruction = { parts: [{ text: options.systemInstruction }] };
  }

  try {
    const response = await fetch(
      `${GEMINI_V1BETA_BASE}/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        signal: controller.signal,
        body: JSON.stringify(body)
      }
    );

    if (!response.ok) {
      const errBody = await response.json().catch(() => ({}));
      const msg = errBody?.error?.message || `Gemini API error HTTP ${response.status}`;
      return { ok: false, status: response.status, message: msg };
    }

    const payload = await response.json();
    return { ok: true, status: response.status, message: '', payload };
  } catch (err: any) {
    const msg =
      err?.name === 'AbortError'
        ? `Gemini request timed out after ${Math.round(timeoutMs / 1000)}s.`
        : err?.message || 'Network request failed';
    return { ok: false, status: 0, message: msg };
  } finally {
    clearTimeout(timer);
  }
}

function buildInteractionsInputItems(options: GeminiRequestOptions, prependSystemText: boolean) {
  const items: Array<Record<string, unknown>> = [];
  if (prependSystemText && options.systemInstruction) {
    items.push({
      type: 'text',
      text: `${options.systemInstruction}\n\nReturn strictly valid JSON.`
    });
  }

  for (const part of options.parts) {
    if (typeof part.text === 'string' && part.text.trim()) {
      items.push({ type: 'text', text: part.text });
    } else if (part.inlineData?.data && part.inlineData?.mimeType) {
      const mime = part.inlineData.mimeType.toLowerCase();
      if (mime.startsWith('image/')) {
        items.push({
          type: 'image',
          data: part.inlineData.data,
          mime_type: part.inlineData.mimeType
        });
      } else {
        items.push({
          type: 'document',
          data: part.inlineData.data,
          mime_type: part.inlineData.mimeType
        });
      }
    }
  }
  return items;
}

async function performSingleInteractionsCall(
  apiKey: string,
  model: string,
  options: GeminiRequestOptions,
  useStructuredConfig: boolean
): Promise<{ ok: boolean; status: number; message: string; payload?: any }> {
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? 65000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const body: Record<string, unknown> = {
    model,
    input: buildInteractionsInputItems(options, !useStructuredConfig)
  };

  if (useStructuredConfig) {
    if (options.systemInstruction) {
      body.system_instruction = options.systemInstruction;
    }
    const genCfg: Record<string, unknown> = {
      temperature: options.temperature ?? 0.1
    };
    if (options.responseSchema) {
      genCfg.response_format = {
        type: 'json_object',
        schema: options.responseSchema
      };
    }
    body.generation_config = genCfg;
  }

  try {
    const response = await fetch(`${GEMINI_V1BETA_BASE}/interactions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      signal: controller.signal,
      body: JSON.stringify(body)
    });

    if (!response.ok) {
      const errBody = await response.json().catch(() => ({}));
      const msg = errBody?.error?.message || `Interactions API error HTTP ${response.status}`;
      return { ok: false, status: response.status, message: msg };
    }

    const payload = await response.json();
    return { ok: true, status: response.status, message: '', payload };
  } catch (err: any) {
    const msg =
      err?.name === 'AbortError'
        ? `Gemini Interactions request timed out after ${Math.round(timeoutMs / 1000)}s.`
        : err?.message || 'Interactions network request failed';
    return { ok: false, status: 0, message: msg };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Executes a Gemini JSON request using live models (`gemini-3.8-flash` first),
 * dynamic `/v1beta/models` auto-discovery on 404/deprecation, strict-schema
 * relaxation on 400, and Interactions API fallback when recommended.
 */
export async function callGeminiWithFallback<T = any>(
  options: GeminiRequestOptions
): Promise<GeminiResponseResult<T>> {
  const apiKey = (options.apiKey || '').trim();
  if (!apiKey) {
    throw new Error('Missing Gemini API Key.');
  }

  const initialModels = Array.from(
    new Set([...(options.preferredModels || []), ...DEFAULT_GEMINI_MODELS])
  );
  const triedModels = new Set<string>();
  const queue = [...initialModels];
  let didDiscoverLiveModels = false;
  let shouldPreferInteractionsFallback = false;
  const recordedErrors: string[] = [];

  while (queue.length > 0) {
    const model = queue.shift()!;
    if (triedModels.has(model)) continue;
    triedModels.add(model);

    let attempt = await performSingleGenerateContent(
      apiKey,
      model,
      options,
      Boolean(options.responseSchema)
    );

    if (!attempt.ok && options.responseSchema && isSchemaRejectError(attempt.status, attempt.message)) {
      attempt = await performSingleGenerateContent(apiKey, model, options, false);
    }

    if (attempt.ok && attempt.payload) {
      const rawText = extractTextFromGenerateContentResponse(attempt.payload);
      if (rawText) {
        try {
          return {
            parsedData: parseJsonPayload<T>(rawText),
            rawText,
            modelUsed: model,
            endpointUsed: 'generateContent'
          };
        } catch (parseErr: any) {
          recordedErrors.push(`${model}: Invalid JSON (${parseErr?.message || 'parse error'})`);
          continue;
        }
      }
      recordedErrors.push(`${model}: Empty generateContent output`);
      continue;
    }

    if (isInvalidApiKeyError(attempt.status, attempt.message)) {
      throw new Error(attempt.message);
    }

    recordedErrors.push(`${model}: ${attempt.message}`);
    if (/interactions api/i.test(attempt.message)) {
      shouldPreferInteractionsFallback = true;
    }

    if (!didDiscoverLiveModels && isModelUnavailableError(attempt.status, attempt.message)) {
      didDiscoverLiveModels = true;
      const liveModels = await discoverLiveGeminiModels(apiKey, Math.min(options.timeoutMs ?? 15000, 15000));
      // Only try a few top-ranked discoveries: every attempt is a billable call.
      for (const discovered of liveModels.slice(0, MAX_DISCOVERED_MODELS_TO_TRY).reverse()) {
        if (!triedModels.has(discovered) && !queue.includes(discovered)) {
          queue.unshift(discovered);
        }
      }
    }
  }

  // Fallback to Gemini Interactions API (`/v1beta/interactions`) with live model candidates
  const interactionsQueue = Array.from(
    new Set([
      DEFAULT_GEMINI_MODELS[0],
      ...Array.from(triedModels),
      ...DEFAULT_GEMINI_MODELS
    ])
  ).slice(0, shouldPreferInteractionsFallback ? 4 : 2);

  for (const model of interactionsQueue) {
    let interAttempt = await performSingleInteractionsCall(apiKey, model, options, true);
    if (!interAttempt.ok && interAttempt.status === 400) {
      interAttempt = await performSingleInteractionsCall(apiKey, model, options, false);
    }

    if (interAttempt.ok && interAttempt.payload) {
      const rawText = extractTextFromInteractionsResponse(interAttempt.payload);
      if (rawText) {
        try {
          return {
            parsedData: parseJsonPayload<T>(rawText),
            rawText,
            modelUsed: model,
            endpointUsed: 'interactions'
          };
        } catch (parseErr: any) {
          recordedErrors.push(
            `${model} (interactions): Invalid JSON (${parseErr?.message || 'parse error'})`
          );
          continue;
        }
      }
    } else if (interAttempt.message) {
      if (isInvalidApiKeyError(interAttempt.status, interAttempt.message)) {
        throw new Error(interAttempt.message);
      }
      recordedErrors.push(`${model} (interactions): ${interAttempt.message}`);
    }
  }

  throw new Error(
    recordedErrors[0] || 'Gemini API request failed across all live models. Please verify your API Key.'
  );
}
