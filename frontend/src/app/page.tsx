"use client";

import { useState } from "react";
import { UploadZone } from "@/components/UploadZone";
import { DataTable } from "@/components/DataTable";
import { uploadCsvForPreview, confirmImport, PreviewResponse, ImportResponse } from "@/lib/api";

type Stage = "upload" | "preview" | "importing" | "result";

export default function Home() {
  const [stage, setStage] = useState<Stage>("upload");
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [result, setResult] = useState<ImportResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dark, setDark] = useState(false);
  const [fileName, setFileName] = useState<string>("");

  async function handleFile(file: File) {
    setError(null);
    setFileName(file.name);
    try {
      const res = await uploadCsvForPreview(file);
      setPreview(res);
      setStage("preview");
    } catch (e: any) {
      setError(e.message);
    }
  }

  async function handleConfirm() {
    if (!preview) return;
    setStage("importing");
    setError(null);
    try {
      const res = await confirmImport(preview.uploadId);
      setResult(res);
      setStage("result");
    } catch (e: any) {
      setError(e.message);
      setStage("preview");
    }
  }

  function reset() {
    setStage("upload");
    setPreview(null);
    setResult(null);
    setError(null);
    setFileName("");
  }

  return (
    <div className={dark ? "dark" : ""}>
      <main className="min-h-screen bg-[var(--bg)] text-[var(--text)] px-4 py-8 md:px-10">
        <div className="max-w-6xl mx-auto flex flex-col gap-6">
          <header className="flex items-center justify-between">
            <div>
              <h1 className="text-lg font-semibold">GrowEasy CSV Importer</h1>
            </div>
            <button
              onClick={() => setDark((d) => !d)}
              className="mono text-xs border border-[var(--border)] rounded-md px-3 py-1.5 hover:bg-[var(--accent-soft)]"
            >
              {dark ? "Light mode" : "Dark mode"}
            </button>
          </header>

          {error && (
            <div className="rounded-md border border-[var(--danger)] bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]">
              {error}
            </div>
          )}

          {stage === "upload" && (
            <div className="flex flex-col gap-4">
              <UploadZone onFileSelected={handleFile} />
              <div className="flex justify-center">
                <a
                  href="/test_leads.csv"
                  download
                  className="text-xs text-[var(--accent)] hover:underline mono flex items-center gap-1.5"
                >
                  📥 Download sample test CSV (40 rows)
                </a>
              </div>
            </div>
          )}

          {stage === "preview" && preview && (
            <section className="flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium">{fileName}</p>
                  <p className="text-xs text-[var(--text-muted)]">
                    {preview.rowCount} rows detected &middot; showing first {preview.preview.length}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={reset}
                    className="text-sm border border-[var(--border)] rounded-md px-4 py-2 hover:bg-[var(--accent-soft)]"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleConfirm}
                    className="text-sm bg-[var(--accent)] text-white rounded-md px-4 py-2 hover:opacity-90"
                  >
                    Confirm Import
                  </button>
                </div>
              </div>
              <DataTable columns={preview.columns} rows={preview.preview} />
            </section>
          )}

          {stage === "importing" && (
            <div className="flex flex-col items-center gap-3 py-16">
              <div className="h-8 w-8 rounded-full border-2 border-[var(--border)] border-t-[var(--accent)] animate-spin" />
              <p className="text-sm text-[var(--text-muted)]">
                Running AI extraction in batches. This can take a moment for large files.
              </p>
            </div>
          )}

          {stage === "result" && result && (
            <section className="flex flex-col gap-6">
              <div className="flex items-center justify-between">
                <div className="flex gap-6">
                  <Stat label="Total imported" value={result.totalImported} accent />
                  <Stat label="Total skipped" value={result.totalSkipped} />
                </div>
                <button
                  onClick={reset}
                  className="text-sm border border-[var(--border)] rounded-md px-4 py-2 hover:bg-[var(--accent-soft)]"
                >
                  Import another file
                </button>
              </div>

              <div>
                <h2 className="text-sm font-medium mb-2">Imported records</h2>
                <DataTable
                  columns={[
                    "created_at",
                    "name",
                    "email",
                    "country_code",
                    "mobile_without_country_code",
                    "company",
                    "city",
                    "state",
                    "country",
                    "lead_owner",
                    "crm_status",
                    "crm_note",
                    "data_source",
                    "possession_time",
                    "description",
                  ]}
                  rows={result.imported}
                  emptyLabel="No records imported"
                />
              </div>

              {result.skipped.length > 0 && (
                <div>
                  <h2 className="text-sm font-medium mb-2">Skipped records</h2>
                  <DataTable
                    columns={["reason", ...Object.keys(result.skipped[0]?.row || {})]}
                    rows={result.skipped.map((s) => ({ reason: s.reason, ...s.row }))}
                    emptyLabel="No skipped records"
                  />
                </div>
              )}
            </section>
          )}
        </div>
      </main>
    </div>
  );
}

function Stat({ label, value, accent }: { label: string; value: number; accent?: boolean }) {
  return (
    <div>
      <p
        className="mono text-2xl font-medium"
        style={{ color: accent ? "var(--accent)" : "var(--text)" }}
      >
        {value}
      </p>
      <p className="text-xs text-[var(--text-muted)]">{label}</p>
    </div>
  );
}
