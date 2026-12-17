import {RedactionEvent} from '../types';

const HIDDEN = '[HIDDEN]';

const SECRET_PATTERNS: RegExp[] = [
  /AIza[0-9A-Za-z\-_]{20,}/g,
  /\bsk-[A-Za-z0-9\-_]{16,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}/g,
  /\bxox[baprs]-[A-Za-z0-9\-]{12,}/g,
  /\bBearer\s+[A-Za-z0-9\-._~+/=]{16,}/gi,
  /\b\d{5,}:AA[0-9A-Za-z_-]{20,}/g, // Telegram bot tokens
];

const LABELLED_SECRET_RE =
  /\b(api[_\s-]?key|token|password|passwd|secret|otp|pin|passcode)(\s*[:=]\s*)([^\s,;]+)/gi;

const OTP_RE = /\b(otp|verification\s+code|one[- ]time\s+code)\s+(?:is\s+)?(\d{4,8})\b/gi;

const CARD_CANDIDATE_RE = /\b(?:\d[ -]*?){13,19}\b/g;

function passesLuhn(digits: string): boolean {
  let sum = 0;
  let dbl = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = Number(digits[i]);
    if (Number.isNaN(d)) return false;
    if (dbl) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}

export function redactSensitiveText(input: string): {text: string; redactedCount: number} {
  if (!input) return {text: input, redactedCount: 0};
  let count = 0;
  let out = input;

  for (const pat of SECRET_PATTERNS) {
    out = out.replace(pat, () => {
      count += 1;
      return HIDDEN;
    });
  }

  out = out.replace(LABELLED_SECRET_RE, (_m, label, sep) => {
    count += 1;
    return `${label}${sep}${HIDDEN}`;
  });

  out = out.replace(OTP_RE, (_m, label) => {
    count += 1;
    return `${label} ${HIDDEN}`;
  });

  out = out.replace(CARD_CANDIDATE_RE, (match) => {
    const digits = match.replace(/\D/g, '');
    if (digits.length >= 13 && digits.length <= 19 && passesLuhn(digits)) {
      count += 1;
      return HIDDEN;
    }
    return match;
  });

  return {text: out, redactedCount: count};
}

export function looksSecretFilename(filename: string): boolean {
  const lower = filename.toLowerCase();
  return (
    lower === '.env' ||
    lower.endsWith('.env') ||
    lower.includes('secret') ||
    lower.includes('token') ||
    lower.includes('password') ||
    lower.includes('credential') ||
    lower.endsWith('.pem') ||
    lower.endsWith('.key') ||
    lower.endsWith('.pfx') ||
    lower.includes('id_rsa') ||
    lower.includes('id_ed25519')
  );
}

export function applyCreatorMask(text: string, displayName: string, enabled: boolean): string {
  if (!enabled || !displayName.trim()) return text;
  const escaped = displayName.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return text.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), '[USER_NAME]');
}

export function restoreCreatorMask(text: string, displayName: string, enabled: boolean): string {
  if (!enabled || !displayName.trim()) return text;
  return text.replace(/\[USER_NAME\]/g, displayName.trim());
}

export function recordRedactionEvent(count: number, destination: string): void {
  if (count <= 0) return;
  try {
    const raw = localStorage.getItem('openultron.redactions');
    const list: RedactionEvent[] = raw ? JSON.parse(raw) : [];
    const next: RedactionEvent[] = [
      {
        id: `red-${Date.now()}`,
        timestamp: new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'}),
        count,
        destination,
      },
      ...list,
    ].slice(0, 30);
    localStorage.setItem('openultron.redactions', JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

export function getRedactionEvents(): RedactionEvent[] {
  try {
    const raw = localStorage.getItem('openultron.redactions');
    return raw ? (JSON.parse(raw) as RedactionEvent[]) : [];
  } catch {
    return [];
  }
}
