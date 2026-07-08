import { GoogleGenerativeAI, SchemaType } from "@google/generative-ai";
import { CRM_STATUS_VALUES, DATA_SOURCE_VALUES, CrmRecord } from "./types";

const BATCH_SIZE = 10;
const MAX_RETRIES = 3;

const responseSchema = {
  type: SchemaType.OBJECT,
  properties: {
    records: {
      type: SchemaType.ARRAY,
      items: {
        type: SchemaType.OBJECT,
        properties: {
          source_row_index: { type: SchemaType.NUMBER },
          status: { type: SchemaType.STRING, enum: ["imported", "skipped"] },
          skip_reason: { type: SchemaType.STRING },
          created_at: { type: SchemaType.STRING },
          name: { type: SchemaType.STRING },
          email: { type: SchemaType.STRING },
          country_code: { type: SchemaType.STRING },
          mobile_without_country_code: { type: SchemaType.STRING },
          company: { type: SchemaType.STRING },
          city: { type: SchemaType.STRING },
          state: { type: SchemaType.STRING },
          country: { type: SchemaType.STRING },
          lead_owner: { type: SchemaType.STRING },
          crm_status: { type: SchemaType.STRING, enum: [...CRM_STATUS_VALUES, "UNKNOWN"] },
          crm_note: { type: SchemaType.STRING },
          data_source: { type: SchemaType.STRING, enum: [...DATA_SOURCE_VALUES, "UNKNOWN"] },
          possession_time: { type: SchemaType.STRING },
          description: { type: SchemaType.STRING },
        },
        required: ["source_row_index", "status"],
      },
    },
  },
  required: ["records"],
};

const SYSTEM_PROMPT = `You are a CRM data extraction engine for GrowEasy. You receive raw CSV rows from
arbitrary, unknown-format sources (Facebook lead exports, Google Ads exports, real estate CRM
exports, sales reports, manually made spreadsheets, etc). Column names are NOT fixed and vary
per file. Your job is to map each row's available fields into the fixed GrowEasy CRM schema below,
using semantic understanding of column headers and values, not literal string matching.

TARGET SCHEMA (per record):
- created_at: lead creation date/timestamp. Must be parseable by JavaScript's \`new Date(...)\`.
  If the source has no date, use the ingestion date you are given for the whole batch.
- name: the lead's full name (combine first+last name columns if split).
- email: the lead's PRIMARY email address (see multi-value rule below).
- country_code: phone country code, e.g. "+91". Infer from context if the source clearly implies
  one country (e.g. all Indian phone formats) and none is explicit; otherwise leave blank.
- mobile_without_country_code: the PRIMARY phone number, digits only, without the country code.
- company: company/organisation name if present.
- city, state, country: location fields if present or confidently inferable.
- lead_owner: the sales rep / owner / assigned agent for this lead, if present.
- crm_status: MUST be exactly one of ${CRM_STATUS_VALUES.join(", ")}, or "UNKNOWN" if nothing in the row
  maps confidently to one of these. Never invent a new status string.
- crm_note: free-text notes, remarks, follow-up comments, or ANY extra useful information that does
  not fit another field (see rules below for extra emails/phones).
- data_source: MUST be exactly one of ${DATA_SOURCE_VALUES.join(", ")}, or "UNKNOWN" if the row does not
  confidently indicate one of these known sources. Do not guess.
- possession_time: property possession timeframe, only relevant for real-estate style data.
- description: any additional descriptive text that isn't a note/remark.

MAPPING RULES:
1. Column headers are unreliable. A column called "Phone", "Mobile", "Contact", "WhatsApp Number",
   or similar all map to mobile_without_country_code. "Full Name", "Lead Name", "Customer" map to
   name. Use both header semantics and the actual cell values to decide, since headers can be
   generic (e.g. "Value1", "Field3") or misleading.
2. Multiple emails in one row: use the first as email, append the rest into crm_note prefixed
   clearly (e.g. "Additional email: ...").
3. Multiple phone numbers in one row: use the first as mobile_without_country_code, append the
   rest into crm_note prefixed clearly (e.g. "Additional phone: ...").
4. SKIP a row (status: "skipped") if it has NEITHER a usable email NOR a usable mobile number.
   Give a short skip_reason. Do not skip for any other reason.
5. Never fabricate data. If a field cannot be confidently derived, leave it as an empty string.
6. crm_status and data_source enums are strict allow-lists — if you are not confident, use "UNKNOWN"
   rather than pick the closest-sounding value.
7. Preserve source_row_index exactly as given so results can be matched back to input rows.
8. Output must keep each record as a single logical entry — do not split one row into multiple
   records or merge multiple rows into one.

Return ONLY the structured JSON matching the provided schema. No prose, no markdown fences.`;

interface RawRow {
  index: number;
  data: Record<string, unknown>;
}

function buildBatchPrompt(rows: RawRow[], ingestionDate: string): string {
  return `Ingestion date (use if a row has no date field): ${ingestionDate}\n\nRows to extract (JSON array, each with its original index and raw column data):\n${JSON.stringify(
    rows,
    null,
    0
  )}`;
}

async function callGeminiWithRetry(prompt: string, attempt = 1): Promise<any> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "your_key_here") {
    throw new Error("GEMINI_API_KEY is not configured. Add it to backend/.env and restart the backend.");
  }

  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({
    model: "gemini-2.5-flash",
    systemInstruction: SYSTEM_PROMPT,
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: responseSchema as any,
      temperature: 0.1,
    },
  });

  try {
    const result = await model.generateContent(prompt);
    let text = result.response.text();
    // Clean up markdown code blocks if present
    if (text.startsWith("```")) {
      text = text.replace(/^```json\s*/i, "").replace(/```$/, "").trim();
    }
    return JSON.parse(text);
  } catch (err: any) {
    if (attempt < MAX_RETRIES) {
      let backoffMs = 1000 * 2 ** (attempt - 1);
      // Wait significantly longer on 429/rate-limit/quota errors (10s, 20s, etc)
      if (err.status === 429 || err.message?.includes("429") || err.message?.includes("Quota exceeded")) {
        backoffMs = 10000 * attempt;
      }
      await new Promise((r) => setTimeout(r, backoffMs));
      return callGeminiWithRetry(prompt, attempt + 1);
    }
    throw err;
  }
}

function getExtractionErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return "Unknown AI provider error";
}

export async function extractCrmRecords(
  rawRows: Record<string, unknown>[]
): Promise<{ imported: CrmRecord[]; skipped: { row: Record<string, unknown>; reason: string }[] }> {
  const ingestionDate = new Date().toISOString();
  const indexed: RawRow[] = rawRows.map((data, index) => ({ index, data }));
  const batches: RawRow[][] = [];
  for (let i = 0; i < indexed.length; i += BATCH_SIZE) {
    batches.push(indexed.slice(i, i + BATCH_SIZE));
  }

  const imported: CrmRecord[] = [];
  const skipped: { row: Record<string, unknown>; reason: string }[] = [];

  const CONCURRENCY = 2;
  for (let i = 0; i < batches.length; i += CONCURRENCY) {
    const slice = batches.slice(i, i + CONCURRENCY);
    const results = await Promise.allSettled(
      slice.map((batch) => callGeminiWithRetry(buildBatchPrompt(batch, ingestionDate)))
    );

    results.forEach((res, sliceIdx) => {
      const batch = slice[sliceIdx];
      if (res.status === "rejected") {
        const reason = `AI extraction failed after retries: ${getExtractionErrorMessage(res.reason)}`;
        batch.forEach((r) =>
          skipped.push({ row: r.data, reason })
        );
        return;
      }

      const records = res.value?.records || [];
      const seenIndices = new Set<number>();

      for (const rec of records) {
        seenIndices.add(rec.source_row_index);
        const original = batch.find((b) => b.index === rec.source_row_index)?.data || {};

        if (rec.status === "skipped") {
          skipped.push({ row: original, reason: rec.skip_reason || "No email or mobile number" });
          continue;
        }

        imported.push({
          created_at: rec.created_at || ingestionDate,
          name: rec.name || "",
          email: rec.email || "",
          country_code: rec.country_code || "",
          mobile_without_country_code: rec.mobile_without_country_code || "",
          company: rec.company || "",
          city: rec.city || "",
          state: rec.state || "",
          country: rec.country || "",
          lead_owner: rec.lead_owner || "",
          crm_status: (CRM_STATUS_VALUES as readonly string[]).includes(rec.crm_status)
            ? rec.crm_status
            : "",
          crm_note: rec.crm_note || "",
          data_source: (DATA_SOURCE_VALUES as readonly string[]).includes(rec.data_source)
            ? rec.data_source
            : "",
          possession_time: rec.possession_time || "",
          description: rec.description || "",
        });
      }

      batch.forEach((b) => {
        if (!seenIndices.has(b.index)) {
          skipped.push({ row: b.data, reason: "Row not returned by AI extraction" });
        }
      });
    });
  }

  return { imported, skipped };
}
