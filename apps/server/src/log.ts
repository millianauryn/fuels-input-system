// Log error server yang aman: hanya nama error + baris pertama pesan.
// DrizzleQueryError menaruh nilai parameter query (bisa PII/kredensial) di
// baris `params:` setelah newline, dan cause mysql2 bisa memuat nilai duplikat;
// keduanya tidak pernah dicetak.

/** `Name: first line`, tanpa baris `params:` dan tanpa detail cause. */
export function safeErrorMessage(err: unknown): string {
  const name = err instanceof Error ? err.name : 'Error';
  const raw = err instanceof Error ? err.message : String(err);
  const firstLine = raw.split('\n')[0].replace(/params\s*:.*$/, '').trim();
  return `${name}: ${firstLine}`;
}

export function logError(scope: string, err: unknown): void {
  console.error(`[${scope}] ${safeErrorMessage(err)}`);
}
