// Semua waktu yang disimpan proyek ini memakai WIB (UTC+7), format 'YYYY-MM-DDTHH:mm:ss' tanpa zona.
// Jangan pakai toISOString() langsung (itu UTC).
const WIB_MS = 7 * 3600e3;

/** Waktu WIB 'YYYY-MM-DDTHH:mm:ss' dari Date (default: sekarang), tidak bergantung zona waktu mesin. */
export const wib = (d: Date | number = new Date()) => new Date(new Date(d).getTime() + WIB_MS).toISOString().slice(0, 19);

/** Kebalikan `wib`: string WIB (dengan/tanpa detik) → Date. */
export const parseWib = (s: string) => new Date(`${s.length === 16 ? `${s}:00` : s}+07:00`);
