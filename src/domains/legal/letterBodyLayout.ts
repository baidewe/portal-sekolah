export interface LetterKeyValueRow {
  label: string;
  value: string;
  boldValue?: boolean;
}

export type LetterBodyBlock =
  | { type: 'blank' }
  | { type: 'paragraph'; text: string; bold?: boolean }
  | { type: 'kv_block'; rows: LetterKeyValueRow[] };

const KNOWN_SINGLE_KV_LABELS = new Set<string>([
  'hari, tanggal',
  'hari / tanggal',
  'hari/tanggal',
  'hari',
  'tanggal',
  'waktu',
  'pukul',
  'jam',
  'tempat',
  'lokasi',
  'acara',
  'agenda',
  'keperluan',
  'keterangan',
  'nama',
  'nama lengkap',
  'nama siswa',
  'nama peserta didik',
  'nama orang tua',
  'nama wali',
  'kelas',
  'rombel',
  'nis',
  'nisn',
  'nip',
  'nuptk',
  'jabatan',
  'pangkat / golongan',
  'pangkat/golongan',
  'unit kerja',
  'tempat, tanggal lahir',
  'tempat/tanggal lahir',
  'ttl',
  'jenis kelamin',
  'agama',
  'alamat',
  'no. hp',
  'no. wa',
  'telepon',
]);

function stripBoldMarkers(raw: string): { text: string; isBold: boolean } {
  const trimmed = raw.trim();
  const fullBoldMatch = trimmed.match(/^\*\*(.+)\*\*$/);
  if (fullBoldMatch) {
    return { text: fullBoldMatch[1].trim(), isBold: true };
  }
  // Remove inline ** if mixed, keeping readable text clean
  if (trimmed.includes('**')) {
    return { text: trimmed.replace(/\*\*/g, '').trim(), isBold: false };
  }
  return { text: trimmed, isBold: false };
}

function parseCandidateKvLine(rawLine: string): LetterKeyValueRow | null {
  const trimmed = rawLine.trim();
  if (!trimmed) return null;

  // Exclude bullet/numbered sentences that aren't field definitions (e.g. "1. Membawa alat tulis: pensil...")
  // while still allowing short field lines like "Hari, tanggal : ..." or "No. HP : ..."
  const colonIdx = trimmed.indexOf(':');
  if (colonIdx < 2) return null;

  const rawLabel = trimmed.slice(0, colonIdx).trim();
  const rawValue = trimmed.slice(colonIdx + 1).trim();

  if (!rawLabel || rawLabel.length > 34) return null;

  // Reject URLs, timestamps, or narrative lead-ins ending in "berikut" / "sebagai berikut"
  const lowerLabel = rawLabel.toLowerCase();
  if (
    lowerLabel.startsWith('http') ||
    lowerLabel.startsWith('https') ||
    lowerLabel.startsWith('mailto') ||
    /^\d{1,2}$/.test(lowerLabel) ||
    /berikut$/i.test(lowerLabel) ||
    /di bawah ini$/i.test(lowerLabel) ||
    /tersebut$/i.test(lowerLabel) ||
    /yaitu$/i.test(lowerLabel) ||
    /adalah$/i.test(lowerLabel)
  ) {
    return null;
  }

  // Reject sentence-like labels containing ? or !, or too many words
  if (/[?!]/.test(rawLabel)) return null;
  const wordCount = rawLabel.split(/\s+/).filter(Boolean).length;
  if (wordCount > 5) return null;

  // Reject labels with period unless it's a known abbreviation (No., Tgl., Jml., Telp., dkk.)
  if (/\./.test(rawLabel) && !/^(no|tgl|jml|telp|hp|wa|dr|drs|ir|prof)\./i.test(rawLabel)) {
    return null;
  }

  // Reject narrative notes like "Catatan: Harap hadir tepat waktu..." when standalone (handled by >=2 rule too)
  if (rawValue === '' && !KNOWN_SINGLE_KV_LABELS.has(lowerLabel)) {
    return null;
  }

  const { text: cleanValue, isBold } = stripBoldMarkers(rawValue);
  return {
    label: rawLabel.replace(/\*\*/g, '').trim(),
    value: cleanValue,
    boldValue: isBold,
  };
}

/**
 * Parses an Indonesian official letter body into structured blocks so Key-Value detail blocks
 * (e.g., Hari/tanggal, Pukul, Tempat, Acara, Nama, NISN, Kelas, Alamat) render with exact
 * vertical colon alignment (`:`) across PDF printing and on-screen previews.
 */
export function parseOfficialLetterBody(content: string): LetterBodyBlock[] {
  const normalized = String(content || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rawLines = normalized.split('\n');
  const blocks: LetterBodyBlock[] = [];

  let i = 0;
  while (i < rawLines.length) {
    const line = rawLines[i];
    if (!line.trim()) {
      // Avoid duplicate consecutive blank blocks
      if (blocks.length > 0 && blocks[blocks.length - 1].type !== 'blank') {
        blocks.push({ type: 'blank' });
      }
      i++;
      continue;
    }

    const firstKv = parseCandidateKvLine(line);
    if (firstKv) {
      // Look ahead to collect consecutive KV rows into a single aligned block
      const kvRows: LetterKeyValueRow[] = [firstKv];
      let j = i + 1;
      while (j < rawLines.length) {
        const nextKv = parseCandidateKvLine(rawLines[j]);
        if (!nextKv) break;
        kvRows.push(nextKv);
        j++;
      }

      const isSingleKnownField =
        kvRows.length === 1 &&
        KNOWN_SINGLE_KV_LABELS.has(kvRows[0].label.toLowerCase()) &&
        kvRows[0].value.length > 0;

      if (kvRows.length >= 2 || isSingleKnownField) {
        blocks.push({ type: 'kv_block', rows: kvRows });
        i = j;
        continue;
      }
    }

    // Normal narrative paragraph line
    const { text, isBold } = stripBoldMarkers(line);
    blocks.push({ type: 'paragraph', text, bold: isBold });
    i++;
  }

  // Trim trailing blank block
  while (blocks.length > 0 && blocks[blocks.length - 1].type === 'blank') {
    blocks.pop();
  }

  return blocks;
}
