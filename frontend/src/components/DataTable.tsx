"use client";

export function DataTable<T extends Record<string, unknown>>({
  columns,
  rows,
  maxHeight = 480,
  emptyLabel = "No rows",
}: {
  columns: string[];
  rows: T[];
  maxHeight?: number;
  emptyLabel?: string;
}) {
  if (rows.length === 0) {
    return (
      <div className="rounded-lg border border-[var(--border)] p-8 text-center text-sm text-[var(--text-muted)]">
        {emptyLabel}
      </div>
    );
  }

  return (
    <div
      className="rounded-lg border border-[var(--border)] overflow-auto bg-[var(--bg-elevated)]"
      style={{ maxHeight }}
    >
      <table
        className="w-full table-fixed border-collapse text-sm"
        style={{ minWidth: `${Math.max(columns.length * 180, 720)}px` }}
      >
        <colgroup>
          {columns.map((col) => (
            <col key={col} style={{ width: getColumnWidth(col) }} />
          ))}
        </colgroup>
        <thead className="sticky top-0 z-10 bg-[var(--bg-elevated)] shadow-[0_1px_0_var(--border)]">
          <tr>
            {columns.map((col) => (
              <th
                key={col}
                className="mono border-b border-r border-[var(--border)] px-3 py-2 text-left text-xs font-medium last:border-r-0"
                title={col}
              >
                <span className="block overflow-hidden text-ellipsis whitespace-nowrap">{col}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr
              key={rowIndex}
              className="border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--accent-soft)]"
            >
              {columns.map((col) => {
                const value = String(row[col] ?? "");
                return (
                  <td
                    key={col}
                    className="h-11 border-r border-[var(--border)] px-3 py-2 align-middle last:border-r-0"
                    title={value}
                  >
                    <span className="block overflow-hidden text-ellipsis whitespace-nowrap">
                      {value || "\u00a0"}
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function getColumnWidth(column: string): string {
  const normalized = column.toLowerCase();

  if (normalized === "reason") return "420px";
  if (normalized.includes("email") || normalized.includes("address")) return "260px";
  if (normalized.includes("remark") || normalized.includes("note") || normalized.includes("description")) {
    return "320px";
  }
  if (normalized.includes("contact") || normalized.includes("phone") || normalized.includes("mobile")) {
    return "180px";
  }
  if (normalized.includes("organisation") || normalized.includes("organization") || normalized.includes("company")) {
    return "220px";
  }

  return "160px";
}
