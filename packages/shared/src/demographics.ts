export type VoterGender = "male" | "female" | "non_binary" | "other";
export type AgeBucket = "<18" | "18-24" | "25-34" | "35-44" | "45-54" | "55+";

export interface VoterDemographicProfile {
  voterHash: string;
  gender: VoterGender;
  birthDateIso: string;
  ageBucket: AgeBucket;
  nationality: string;
  updatedAtIso: string;
}

export interface PollDemographicStats {
  byGender: Record<string, number>;
  byAgeBucket: Record<string, number>;
  byNationality: Record<string, number>;
}

export function createEmptyDemographicStats(): PollDemographicStats {
  return {
    byGender: {},
    byAgeBucket: {},
    byNationality: {},
  };
}

export function computeAgeBucket(birthDateIso: string, now = new Date()): AgeBucket {
  const birth = new Date(`${birthDateIso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(birth.getTime())) return "18-24";
  let age = now.getUTCFullYear() - birth.getUTCFullYear();
  const mDiff = now.getUTCMonth() - birth.getUTCMonth();
  if (mDiff < 0 || (mDiff === 0 && now.getUTCDate() < birth.getUTCDate())) {
    age--;
  }
  if (age < 18) return "<18";
  if (age <= 24) return "18-24";
  if (age <= 34) return "25-34";
  if (age <= 44) return "35-44";
  if (age <= 54) return "45-54";
  return "55+";
}

export function normalizeGender(raw: string): VoterGender | undefined {
  const s = raw.trim().toLowerCase();
  if (["h", "homme", "m", "male", "masculin"].includes(s)) return "male";
  if (["f", "femme", "female", "féminin", "feminin"].includes(s)) return "female";
  if (["nb", "non_binary", "non-binary", "non binaire", "non-binaire"].includes(s)) {
    return "non_binary";
  }
  if (["o", "other", "autre", "a"].includes(s)) return "other";
  return undefined;
}

export function parseBirthDateToIso(raw: string): string | undefined {
  const s = raw.trim();
  let yyyy = 0;
  let mm = 0;
  let dd = 0;
  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const frMatch = s.match(/^(\d{2})[/.-](\d{2})[/.-](\d{4})$/);
  if (isoMatch) {
    yyyy = Number(isoMatch[1]);
    mm = Number(isoMatch[2]);
    dd = Number(isoMatch[3]);
  } else if (frMatch) {
    dd = Number(frMatch[1]);
    mm = Number(frMatch[2]);
    yyyy = Number(frMatch[3]);
  } else {
    return undefined;
  }
  if (yyyy < 1900 || yyyy > new Date().getUTCFullYear() || mm < 1 || mm > 12 || dd < 1 || dd > 31) {
    return undefined;
  }
  const candidate = new Date(Date.UTC(yyyy, mm - 1, dd));
  if (
    candidate.getUTCFullYear() !== yyyy ||
    candidate.getUTCMonth() !== mm - 1 ||
    candidate.getUTCDate() !== dd
  ) {
    return undefined;
  }
  return `${String(yyyy).padStart(4, "0")}-${String(mm).padStart(2, "0")}-${
    String(dd).padStart(2, "0")
  }`;
}

export function normalizeNationality(raw: string): string | undefined {
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z]/g, "");
  if (cleaned.length < 2) return undefined;
  if (cleaned.length === 2) return cleaned;
  const map: Record<string, string> = {
    FRANCE: "FR",
    FRANCAIS: "FR",
    FRANCAISE: "FR",
    BELGIQUE: "BE",
    BELGE: "BE",
    SUISSE: "CH",
    CANADA: "CA",
    CANADIEN: "CA",
    USA: "US",
    ETATSUNIS: "US",
    ALLEMAGNE: "DE",
    ESPAGNE: "ES",
    ITALIE: "IT",
    ROYAUMEUNI: "GB",
    UK: "GB",
  };
  return map[cleaned] ?? cleaned.slice(0, 2);
}
