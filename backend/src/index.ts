import path from "path";
import dotenv from "dotenv";
import express from "express";
import cors from "cors";
import multer from "multer";
import { parseCsvBuffer } from "./csvParser";
import { extractCrmRecords } from "./extractor";

dotenv.config({ path: path.resolve(__dirname, "../.env") });

const app = express();
app.use(cors());
app.use(express.json({ limit: "5mb" }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, 
  fileFilter: (_req, file, cb) => {
    if (
      file.mimetype === "text/csv" ||
      file.mimetype === "application/vnd.ms-excel" ||
      file.originalname.toLowerCase().endsWith(".csv")
    ) {
      cb(null, true);
    } else {
      cb(new Error("Only CSV files are supported"));
    }
  },
});

app.post("/api/csv/preview", upload.single("file"), (req, res) => {
  if (!req.file) return res.status(400).json({ error: "No file uploaded" });

  try {
    const rows = parseCsvBuffer(req.file.buffer);
    if (rows.length === 0) {
      return res.status(400).json({ error: "CSV has no data rows" });
    }
    const uploadId = cacheRows(rows);
    res.json({
      uploadId,
      columns: Object.keys(rows[0]),
      rowCount: rows.length,
      preview: rows.slice(0, 50),
    });
  } catch (err: any) {
    res.status(400).json({ error: `Failed to parse CSV: ${err.message}` });
  }
});

app.post("/api/csv/import", async (req, res) => {
  const { uploadId } = req.body;
  const rows = uploadId ? getCachedRows(uploadId) : null;
  if (!rows) {
    return res.status(400).json({ error: "Unknown or expired uploadId. Please re-upload." });
  }

  try {
    const { imported, skipped } = await extractCrmRecords(rows);
    res.json({
      totalImported: imported.length,
      totalSkipped: skipped.length,
      imported,
      skipped,
    });
  } catch (err: any) {
    res.status(500).json({ error: `AI extraction failed: ${err.message}` });
  }
});

const uploadCache = new Map<string, { rows: Record<string, unknown>[]; expiresAt: number }>();
const TTL_MS = 15 * 60 * 1000;

function cacheRows(rows: Record<string, unknown>[]): string {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  uploadCache.set(id, { rows, expiresAt: Date.now() + TTL_MS });
  return id;
}

function getCachedRows(id: string): Record<string, unknown>[] | null {
  const entry = uploadCache.get(id);
  if (!entry || entry.expiresAt < Date.now()) {
    uploadCache.delete(id);
    return null;
  }
  return entry.rows;
}

setInterval(() => {
  const now = Date.now();
  for (const [id, entry] of uploadCache) {
    if (entry.expiresAt < now) uploadCache.delete(id);
  }
}, 60 * 1000).unref();

app.get("/health", (_req, res) => res.json({ ok: true }));

app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  res.status(400).json({ error: err.message || "Unexpected error" });
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log(`Backend running on port ${PORT}`));
