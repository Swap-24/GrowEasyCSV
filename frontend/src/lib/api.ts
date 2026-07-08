const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

export interface PreviewResponse {
  uploadId: string;
  columns: string[];
  rowCount: number;
  preview: Record<string, unknown>[];
}

export interface CrmRecord {
  [key: string]: unknown;
  created_at: string;
  name: string;
  email: string;
  country_code: string;
  mobile_without_country_code: string;
  company: string;
  city: string;
  state: string;
  country: string;
  lead_owner: string;
  crm_status: string;
  crm_note: string;
  data_source: string;
  possession_time: string;
  description: string;
}

export interface ImportResponse {
  totalImported: number;
  totalSkipped: number;
  imported: CrmRecord[];
  skipped: { row: Record<string, unknown>; reason: string }[];
}

async function handleJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Request failed (${res.status})`);
  }
  return res.json();
}

export async function uploadCsvForPreview(file: File): Promise<PreviewResponse> {
  const formData = new FormData();
  formData.append("file", file);
  const res = await fetch(`${API_BASE}/api/csv/preview`, { method: "POST", body: formData });
  return handleJson(res);
}

export async function confirmImport(uploadId: string): Promise<ImportResponse> {
  const res = await fetch(`${API_BASE}/api/csv/import`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ uploadId }),
  });
  return handleJson(res);
}
