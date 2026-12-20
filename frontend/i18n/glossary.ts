export type Lang = "en" | "hi";

export const ROLE_I18N: Record<string, [string, string]> = {
  admin: ["Admin", "प्रशासक"],
  coordinator: ["Coordinator", "समन्वयक"],
  point_manager: ["Point Manager", "संग्रह केंद्र प्रबंधक"],
  shelter_staff: ["Shelter Staff", "आश्रय स्थल कर्मी"],
  volunteer: ["Volunteer", "स्वयंसेवक"],
  system: ["System", "सिस्टम"],
};

export const STATUS_I18N: Record<string, [string, string]> = {
  // Operational / priority / weather risk
  Normal: ["Normal", "सामान्य"],
  Elevated: ["Elevated", "बढ़ा हुआ"],
  High: ["High", "उच्च"],
  Critical: ["Critical", "गंभीर"],
  Unknown: ["Unknown", "अज्ञात"],
  Auto: ["Auto", "स्वतः"],
  // Weather freshness
  fresh: ["Updated", "अद्यतन"],
  stale: ["Outdated", "पुराना"],
  unavailable: ["Unavailable", "अनुपलब्ध"],
  invalid: ["Invalid data", "अमान्य डेटा"],
  Updated: ["Updated", "अद्यतन"],
  Outdated: ["Outdated", "पुराना"],
  Unavailable: ["Unavailable", "अनुपलब्ध"],
  "Invalid data": ["Invalid data", "अमान्य डेटा"],
  // Sites, lots, needs, accounts, invites
  active: ["Active", "सक्रिय"],
  Active: ["Active", "सक्रिय"],
  inactive: ["Inactive", "निष्क्रिय"],
  archived: ["Archived", "संग्रहीत"],
  open: ["Open", "खुला"],
  paused: ["Paused", "रोका गया"],
  cancelled: ["Cancelled", "रद्द"],
  invited: ["Invited", "आमंत्रित"],
  pending: ["Pending", "लंबित"],
  approved: ["Approved", "स्वीकृत"],
  accepted: ["Accepted", "स्वीकार किया गया"],
  rejected: ["Rejected", "अस्वीकृत"],
  suspended: ["Suspended", "निलंबित"],
  revoked: ["Revoked", "निरस्त"],
  expired: ["Expired", "समाप्त"],
  // Claims
  Reserved: ["Reserved", "आरक्षित"],
  Collected: ["Collected", "एकत्रित"],
  "En route": ["En route", "मार्ग में"],
  Delivered: ["Delivered", "वितरित"],
  Released: ["Released", "मुक्त किया गया"],
  Expired: ["Expired", "समाप्त"],
  // Conditions
  New: ["New", "नया"],
  Good: ["Good", "अच्छा"],
  "Needs wash": ["Awaiting cleaning", "धुलाई आवश्यक"],
  Damaged: ["Damaged", "क्षतिग्रस्त"],
  // Priority / shortage / occupancy chips
  "Severe shortage": ["Severe shortage", "गंभीर कमी"],
  "Shortage open": ["Shortage open", "कमी बनी हुई"],
  "No shortage": ["No shortage", "कोई कमी नहीं"],
  Recorded: ["Recorded", "दर्ज"],
  "Not recorded": ["Not recorded", "दर्ज नहीं"],
  "None confirmed": ["None confirmed", "पुष्टि नहीं"],
  // Risk badge strings
  "Normal risk": ["Normal risk", "सामान्य जोखिम"],
  "Elevated risk": ["Elevated risk", "बढ़ा हुआ जोखिम"],
  "High risk": ["High risk", "उच्च जोखिम"],
  "Critical risk": ["Critical risk", "गंभीर जोखिम"],
  "Unknown risk": ["Unknown risk", "अज्ञात जोखिम"],
  Transit: ["In transit", "मार्ग में"],
  // Audit / kinds
  point: ["Collection centre", "संग्रह केंद्र"],
  shelter: ["Shelter", "आश्रय स्थल"],
  ops: ["Operations", "संचालन"],
  security: ["Security", "सुरक्षा"],
  warning: ["Warning", "चेतावनी"],
  info: ["Info", "सूचना"],
  critical: ["Critical", "गंभीर"],
};

export const ITEM_I18N: Record<string, [string, string]> = {
  Blanket: ["Blanket", "कंबल"],
  Jacket: ["Jacket", "जैकेट"],
  Sweater: ["Sweater", "स्वेटर"],
  "Sleeping bag": ["Sleeping bag", "स्लीपिंग बैग"],
  Cap: ["Cap", "टोपी"],
  Socks: ["Socks", "मोज़े"],
};

export const SIZE_I18N: Record<string, [string, string]> = {
  Any: ["Any", "कोई भी"],
  S: ["S", "छोटा (S)"],
  M: ["M", "मध्यम (M)"],
  L: ["L", "बड़ा (L)"],
  XL: ["XL", "अतिरिक्त बड़ा (XL)"],
  Child: ["Child", "बच्चा"],
};

export const VEHICLE_I18N: Record<string, [string, string]> = {
  Walk: ["Walk", "पैदल"],
  "Two-wheeler": ["Two-wheeler", "दोपहिया"],
  Auto: ["Auto", "ऑटो"],
  Car: ["Car", "कार"],
  Van: ["Van", "वैन"],
};

export const WMO_I18N: Record<string, [string, string]> = {
  Clear: ["Clear", "साफ़"],
  "Partly cloudy": ["Partly cloudy", "आंशिक बादल"],
  Fog: ["Fog", "कोहरा"],
  Drizzle: ["Drizzle", "बूंदाबांदी"],
  Rain: ["Rain", "बारिश"],
  Snow: ["Snow", "बर्फ़बारी"],
  Showers: ["Showers", "बौछारें"],
  Thunderstorm: ["Thunderstorm", "आंधी-तूफ़ान"],
  Unknown: ["Unknown", "अज्ञात"],
};

export function translateLookup(
  map: Record<string, [string, string]>,
  raw: string | undefined | null,
  lang: Lang,
): string {
  if (!raw) return "";
  const pair = map[raw];
  if (pair) return lang === "hi" ? pair[1] : pair[0];
  return raw;
}
