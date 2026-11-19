/**
 * Pure client/server-safe catalog of Indian & Global festive holiday icons,
 * theme color tokens, quick presets, and timezone-safe date/weekend helpers.
 */

export type HolidayIconCategory =
  | "INDIAN_FESTIVAL"
  | "REGIONAL_HARVEST"
  | "NATIONAL_CIVIC"
  | "SPIRITUAL_FAITH"
  | "GLOBAL_OTHER"
  | "COMPANY_SPECIAL";

export interface HolidayThemeTokens {
  cardBg: string;
  accentGradient: string;
  badgeBg: string;
  border: string;
  pillBg: string;
  pillText: string;
  pillBorder: string;
  accentHex: string;
}

export type HolidayThemeKey =
  | "amberGold"
  | "fuchsiaPink"
  | "crimsonCoral"
  | "tricolorCivic"
  | "indigoRoyal"
  | "emeraldTeal"
  | "violetPlum"
  | "skyCyan";

export type HolidayArtMode = "svg" | "emoji" | "image";

export interface HolidayIconOption {
  id: string;
  label: string;
  category: HolidayIconCategory;
  defaultType: "PUBLIC" | "FESTIVAL" | "COMPANY" | "OPTIONAL";
  defaultSubtitle: string;
  keywords: string[];
  theme: HolidayThemeTokens;
  themeKey?: HolidayThemeKey;
  artMode?: HolidayArtMode;
  artValue?: string;
  isCustom?: boolean;
  isOverridden?: boolean;
}

export interface CustomHolidayIconRecord {
  id: string;
  label: string;
  category: HolidayIconCategory;
  defaultType: "PUBLIC" | "FESTIVAL" | "COMPANY" | "OPTIONAL";
  defaultSubtitle: string;
  keywords: string[];
  themeKey: HolidayThemeKey;
  artMode: HolidayArtMode;
  artValue: string;
  isBuiltinOverride?: boolean;
}

export interface HolidayQuickTemplate {
  name: string;
  type: "PUBLIC" | "FESTIVAL" | "COMPANY" | "OPTIONAL";
  icon: string;
  notes: string;
}

export interface HolidayTimingMeta {
  dayNumber: string;
  shortMonth: string;
  fullMonth: string;
  monthIndex: number; // 0-11
  year: number;
  weekday: string;
  shortWeekday: string;
  daysDelta: number;
  status: "TODAY" | "UPCOMING" | "PAST";
  countdownLabel: string;
  fallsOnWeeklyOff: boolean;
  isLongWeekend: boolean;
}

export const HOLIDAY_ICON_CATEGORIES: Array<{
  id: "ALL" | HolidayIconCategory;
  label: string;
}> = [
  { id: "ALL", label: "All Icons" },
  { id: "INDIAN_FESTIVAL", label: "Indian Festivals" },
  { id: "REGIONAL_HARVEST", label: "Regional & Harvest" },
  { id: "NATIONAL_CIVIC", label: "National & Civic" },
  { id: "SPIRITUAL_FAITH", label: "Multi-Faith" },
  { id: "GLOBAL_OTHER", label: "Global & Other" },
  { id: "COMPANY_SPECIAL", label: "Company & Special" },
];

const THEMES = {
  amberGold: {
    cardBg: "bg-gradient-to-br from-amber-50/90 via-orange-50/40 to-white",
    accentGradient: "from-amber-500 via-orange-500 to-yellow-500",
    badgeBg: "bg-gradient-to-br from-amber-100 to-orange-100",
    border: "border-amber-200/90",
    pillBg: "bg-amber-50",
    pillText: "text-amber-800",
    pillBorder: "border-amber-200",
    accentHex: "#f59e0b",
  },
  fuchsiaPink: {
    cardBg: "bg-gradient-to-br from-pink-50/90 via-fuchsia-50/40 to-white",
    accentGradient: "from-pink-500 via-fuchsia-500 to-violet-500",
    badgeBg: "bg-gradient-to-br from-pink-100 to-fuchsia-100",
    border: "border-pink-200/90",
    pillBg: "bg-pink-50",
    pillText: "text-pink-800",
    pillBorder: "border-pink-200",
    accentHex: "#ec4899",
  },
  crimsonCoral: {
    cardBg: "bg-gradient-to-br from-rose-50/90 via-red-50/40 to-white",
    accentGradient: "from-rose-500 via-red-500 to-amber-500",
    badgeBg: "bg-gradient-to-br from-rose-100 to-orange-100",
    border: "border-rose-200/90",
    pillBg: "bg-rose-50",
    pillText: "text-rose-800",
    pillBorder: "border-rose-200",
    accentHex: "#e11d48",
  },
  tricolorCivic: {
    cardBg: "bg-gradient-to-br from-orange-50/75 via-white to-emerald-50/75",
    accentGradient: "from-orange-500 via-slate-200 to-emerald-600",
    badgeBg: "bg-gradient-to-br from-orange-100 via-white to-emerald-100",
    border: "border-orange-200/80",
    pillBg: "bg-orange-50",
    pillText: "text-orange-900",
    pillBorder: "border-orange-200",
    accentHex: "#ea580c",
  },
  indigoRoyal: {
    cardBg: "bg-gradient-to-br from-indigo-50/90 via-sky-50/40 to-white",
    accentGradient: "from-indigo-600 via-blue-500 to-cyan-500",
    badgeBg: "bg-gradient-to-br from-indigo-100 to-sky-100",
    border: "border-indigo-200/90",
    pillBg: "bg-indigo-50",
    pillText: "text-indigo-800",
    pillBorder: "border-indigo-200",
    accentHex: "#4f46e5",
  },
  emeraldTeal: {
    cardBg: "bg-gradient-to-br from-emerald-50/90 via-teal-50/40 to-white",
    accentGradient: "from-emerald-500 via-teal-500 to-cyan-500",
    badgeBg: "bg-gradient-to-br from-emerald-100 to-teal-100",
    border: "border-emerald-200/90",
    pillBg: "bg-emerald-50",
    pillText: "text-emerald-800",
    pillBorder: "border-emerald-200",
    accentHex: "#059669",
  },
  violetPlum: {
    cardBg: "bg-gradient-to-br from-violet-50/90 via-purple-50/40 to-white",
    accentGradient: "from-violet-600 via-purple-500 to-indigo-500",
    badgeBg: "bg-gradient-to-br from-violet-100 to-purple-100",
    border: "border-violet-200/90",
    pillBg: "bg-violet-50",
    pillText: "text-violet-800",
    pillBorder: "border-violet-200",
    accentHex: "#7c3aed",
  },
  skyCyan: {
    cardBg: "bg-gradient-to-br from-sky-50/90 via-cyan-50/40 to-white",
    accentGradient: "from-sky-500 via-cyan-500 to-teal-500",
    badgeBg: "bg-gradient-to-br from-sky-100 to-cyan-100",
    border: "border-sky-200/90",
    pillBg: "bg-sky-50",
    pillText: "text-sky-800",
    pillBorder: "border-sky-200",
    accentHex: "#0284c7",
  },
} satisfies Record<HolidayThemeKey, HolidayThemeTokens>;

export const HOLIDAY_THEME_PRESETS: Array<{
  id: HolidayThemeKey;
  label: string;
  accentHex: string;
  theme: HolidayThemeTokens;
}> = [
  { id: "amberGold", label: "Saffron Gold", accentHex: THEMES.amberGold.accentHex, theme: THEMES.amberGold },
  { id: "crimsonCoral", label: "Kumkum Red", accentHex: THEMES.crimsonCoral.accentHex, theme: THEMES.crimsonCoral },
  { id: "fuchsiaPink", label: "Gulal Pink", accentHex: THEMES.fuchsiaPink.accentHex, theme: THEMES.fuchsiaPink },
  { id: "emeraldTeal", label: "Shubh Emerald", accentHex: THEMES.emeraldTeal.accentHex, theme: THEMES.emeraldTeal },
  { id: "indigoRoyal", label: "Royal Indigo", accentHex: THEMES.indigoRoyal.accentHex, theme: THEMES.indigoRoyal },
  { id: "violetPlum", label: "Festive Violet", accentHex: THEMES.violetPlum.accentHex, theme: THEMES.violetPlum },
  { id: "skyCyan", label: "Sky Cyan", accentHex: THEMES.skyCyan.accentHex, theme: THEMES.skyCyan },
  { id: "tricolorCivic", label: "Civic Tricolor", accentHex: THEMES.tricolorCivic.accentHex, theme: THEMES.tricolorCivic },
];

const THEME_KEY_BY_ACCENT = new Map<string, HolidayThemeKey>(
  (Object.keys(THEMES) as HolidayThemeKey[]).map((key) => [
    THEMES[key].accentHex,
    key,
  ])
);

export function getHolidayThemeByKey(key?: string | null): {
  key: HolidayThemeKey;
  theme: HolidayThemeTokens;
} {
  if (key && key in THEMES) {
    const typedKey = key as HolidayThemeKey;
    return { key: typedKey, theme: THEMES[typedKey] };
  }
  return { key: "amberGold", theme: THEMES.amberGold };
}

export function inferThemeKeyFromTokens(theme?: HolidayThemeTokens | null): HolidayThemeKey {
  if (!theme) return "amberGold";
  return THEME_KEY_BY_ACCENT.get(theme.accentHex) || "amberGold";
}

export const HOLIDAY_ICON_OPTIONS: HolidayIconOption[] = [
  // INDIAN FESTIVALS
  {
    id: "dhanteras",
    label: "Dhanteras / Dhantrayodashi",
    category: "INDIAN_FESTIVAL",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Auspicious Wealth, Kalash & Gold Coins",
    keywords: ["dhanteras", "dhantrayodashi", "dhanvantari", "kalash", "gold"],
    theme: THEMES.amberGold,
  },
  {
    id: "kali-chaudas",
    label: "Kali Chaudas / Narak Chaturdashi",
    category: "INDIAN_FESTIVAL",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Choti Diwali, Protection & Four-Flame Diya",
    keywords: ["kali chaudas", "kalichaudas", "narak chaturdashi", "choti diwali", "chhoti diwali", "roop chaudas"],
    theme: THEMES.violetPlum,
  },
  {
    id: "diwali",
    label: "Diwali / Deepavali",
    category: "INDIAN_FESTIVAL",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Festival of Lights, Lamps & Prosperity",
    keywords: ["diwali", "deepavali", "deepawali", "dipawali", "dipavali", "diya", "kali puja", "lakshmi"],
    theme: THEMES.amberGold,
  },
  {
    id: "padatar-divas",
    label: "Padatar Divas / Dhoko",
    category: "INDIAN_FESTIVAL",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Diwali Tithi Transition & Pause Day",
    keywords: ["padatar", "padtar", "padatar divas", "padtar divas", "dhoko", "gap day"],
    theme: THEMES.skyCyan,
  },
  {
    id: "gujarati-new-year",
    label: "Gujarati New Year / Bestu Varas",
    category: "INDIAN_FESTIVAL",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Nutan Varshabhinandan & Vikram Samvat New Year",
    keywords: ["gujarati new year", "gujrati new year", "bestu varas", "besatu varas", "nutan varshabhinandan", "vikram samvat", "kartik ekam"],
    theme: THEMES.crimsonCoral,
  },
  {
    id: "bhai-dooj",
    label: "Bhai Dooj / Bhau Beej",
    category: "INDIAN_FESTIVAL",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Sacred Sibling Blessing & Tilak Ceremony",
    keywords: ["bhai dooj", "bhaidooj", "bhau beej", "bhaubeej", "bhai bij", "yama dwitiya"],
    theme: THEMES.fuchsiaPink,
  },
  {
    id: "govardhan-bhaidooj",
    label: "Govardhan Puja / Annakut",
    category: "INDIAN_FESTIVAL",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Annakut Offering & Govardhan Worship",
    keywords: ["govardhan", "annakut", "annakoot", "bali pratipada"],
    theme: THEMES.amberGold,
  },
  {
    id: "labh-pancham",
    label: "Labh Pancham / Saubhagya Panchami",
    category: "INDIAN_FESTIVAL",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Shubh-Labh Chopda Muhurat & Auspicious Reopening",
    keywords: ["labh pancham", "labhpancham", "labh panchami", "saubhagya panchami", "gyan panchami", "shubh labh", "chopda"],
    theme: THEMES.emeraldTeal,
  },
  {
    id: "dev-diwali",
    label: "Dev Diwali / Kartik Purnima",
    category: "INDIAN_FESTIVAL",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Festival of Lights on Kartik Purnima",
    keywords: ["dev diwali", "dev deepawali", "kartik purnima", "tripurari purnima"],
    theme: THEMES.indigoRoyal,
  },
  {
    id: "holika-dahan",
    label: "Holika Dahan / Chhoti Holi",
    category: "INDIAN_FESTIVAL",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Sacred Bonfire Eve of Victory & Devotion",
    keywords: ["holika dahan", "holika", "chhoti holi", "choti holi"],
    theme: THEMES.amberGold,
  },
  {
    id: "holi",
    label: "Holi / Dhuleti",
    category: "INDIAN_FESTIVAL",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Festival of Colors, Spring & Joy",
    keywords: ["holi", "dhuleti", "dhulandi", "rangwali", "dol jatra"],
    theme: THEMES.fuchsiaPink,
  },
  {
    id: "akshaya-tritiya",
    label: "Akshaya Tritiya / Akha Trij",
    category: "INDIAN_FESTIVAL",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Unending Prosperity & Auspicious Beginnings",
    keywords: ["akshaya tritiya", "akshay tritiya", "akha trij"],
    theme: THEMES.amberGold,
  },
  {
    id: "guru-purnima",
    label: "Guru Purnima",
    category: "INDIAN_FESTIVAL",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Reverence to Spiritual & Academic Teachers",
    keywords: ["guru purnima", "vyasa purnima"],
    theme: THEMES.amberGold,
  },
  {
    id: "sharad-purnima",
    label: "Sharad Purnima / Kojagiri",
    category: "INDIAN_FESTIVAL",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Harvest Full Moon & Raas Celebration",
    keywords: ["sharad purnima", "kojagiri", "raas purnima"],
    theme: THEMES.skyCyan,
  },
  {
    id: "navratri",
    label: "Navratri / Garba",
    category: "INDIAN_FESTIVAL",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Nine Nights of Devotion, Garba & Dandiya",
    keywords: ["navratri", "garba", "dandiya", "ashtami", "navami"],
    theme: THEMES.crimsonCoral,
  },
  {
    id: "dussehra",
    label: "Dussehra / Vijayadashami",
    category: "INDIAN_FESTIVAL",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Triumph of Good Over Evil",
    keywords: ["dussehra", "dashera", "dussera", "dasara", "vijayadashami", "dashahara"],
    theme: THEMES.crimsonCoral,
  },
  {
    id: "ganesh-chaturthi",
    label: "Ganesh Chaturthi",
    category: "INDIAN_FESTIVAL",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Auspicious Festival of Lord Ganesha",
    keywords: ["ganesh", "vinayaka", "chaturthi", "ganpati", "anant chaturdashi"],
    theme: THEMES.amberGold,
  },
  {
    id: "raksha-bandhan",
    label: "Raksha Bandhan",
    category: "INDIAN_FESTIVAL",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Celebration of Sibling Bond & Protection",
    keywords: ["raksha", "rakshabandhan", "rakhi", "purnima"],
    theme: THEMES.fuchsiaPink,
  },
  {
    id: "janmashtami",
    label: "Janmashtami",
    category: "INDIAN_FESTIVAL",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Birth of Lord Krishna & Dahi Handi",
    keywords: ["janmashtami", "janmastami", "krishna", "gokulashtami", "dahi handi"],
    theme: THEMES.indigoRoyal,
  },
  {
    id: "maha-shivratri",
    label: "Maha Shivratri",
    category: "INDIAN_FESTIVAL",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Sacred Night of Lord Shiva",
    keywords: ["shivratri", "shivaratri", "shiva", "mahashivratri"],
    theme: THEMES.violetPlum,
  },
  {
    id: "ram-navami",
    label: "Ram Navami",
    category: "INDIAN_FESTIVAL",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Birth Anniversary of Lord Rama",
    keywords: ["ram navami", "ramanavami", "rama"],
    theme: THEMES.amberGold,
  },
  {
    id: "durga-puja",
    label: "Durga Puja",
    category: "INDIAN_FESTIVAL",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Grand Celebration of Goddess Durga",
    keywords: ["durga", "puja", "saptami", "mahalaya", "pujo"],
    theme: THEMES.crimsonCoral,
  },
  {
    id: "vasant-panchami",
    label: "Vasant Panchami",
    category: "INDIAN_FESTIVAL",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Saraswati Puja & Arrival of Spring",
    keywords: ["vasant", "basant", "panchami", "saraswati"],
    theme: THEMES.amberGold,
  },
  {
    id: "karwa-chauth",
    label: "Karwa Chauth",
    category: "INDIAN_FESTIVAL",
    defaultType: "OPTIONAL",
    defaultSubtitle: "Sacred Moonrise Observance",
    keywords: ["karwa", "karva", "chauth"],
    theme: THEMES.crimsonCoral,
  },
  {
    id: "hanuman-jayanti",
    label: "Hanuman Jayanti",
    category: "INDIAN_FESTIVAL",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Devotion, Strength & Courage",
    keywords: ["hanuman jayanti", "hanuman"],
    theme: THEMES.amberGold,
  },

  // REGIONAL & HARVEST FESTIVALS
  {
    id: "makar-sankranti",
    label: "Makar Sankranti / Kite",
    category: "REGIONAL_HARVEST",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Uttarayan Kite Festival & Harvest Sun",
    keywords: ["sankranti", "makar", "uttarayan", "uttrayan", "utrayan", "kite", "magh", "maghi"],
    theme: THEMES.skyCyan,
  },
  {
    id: "vasi-uttarayan",
    label: "Vasi Uttarayan",
    category: "REGIONAL_HARVEST",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Second Day of Uttarayan Kite Celebrations",
    keywords: ["vasi uttarayan", "vasi uttrayan", "vasi utrayan"],
    theme: THEMES.violetPlum,
  },
  {
    id: "pongal",
    label: "Pongal",
    category: "REGIONAL_HARVEST",
    defaultType: "FESTIVAL",
    defaultSubtitle: "South Indian Harvest Thanksgiving",
    keywords: ["pongal", "mattupongal", "thai pongal"],
    theme: THEMES.amberGold,
  },
  {
    id: "onam",
    label: "Onam / Pookalam",
    category: "REGIONAL_HARVEST",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Kerala Harvest Festival & Floral Rangoli",
    keywords: ["onam", "thiruvonam", "pookalam"],
    theme: THEMES.emeraldTeal,
  },
  {
    id: "gudi-padwa",
    label: "Ugadi / Gudi Padwa / Vishu",
    category: "REGIONAL_HARVEST",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Traditional Indian Lunar New Year",
    keywords: ["ugadi", "gudi padwa", "gudipadwa", "gudhi padwa", "vishu", "puthandu", "pohela boishakh", "cheti chand"],
    theme: THEMES.amberGold,
  },
  {
    id: "baisakhi",
    label: "Baisakhi / Vaisakhi",
    category: "REGIONAL_HARVEST",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Spring Harvest & Khalsa Heritage",
    keywords: ["baisakhi", "vaisakhi"],
    theme: THEMES.amberGold,
  },
  {
    id: "lohri",
    label: "Lohri / Bonfire",
    category: "REGIONAL_HARVEST",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Winter Harvest Bonfire Celebration",
    keywords: ["lohri", "bhogi"],
    theme: THEMES.crimsonCoral,
  },
  {
    id: "bihu",
    label: "Bihu",
    category: "REGIONAL_HARVEST",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Assamese New Year & Harvest Folk Festival",
    keywords: ["bihu", "bohag", "rongali"],
    theme: THEMES.emeraldTeal,
  },
  {
    id: "chhath-puja",
    label: "Chhath Puja",
    category: "REGIONAL_HARVEST",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Vedic Gratitude to the Rising & Setting Sun",
    keywords: ["chhath", "surya shashthi"],
    theme: THEMES.amberGold,
  },
  {
    id: "rath-yatra",
    label: "Rath Yatra",
    category: "REGIONAL_HARVEST",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Sacred Chariot Festival",
    keywords: ["rath yatra", "jagannath", "ratha"],
    theme: THEMES.crimsonCoral,
  },

  // NATIONAL & CIVIC
  {
    id: "republic-day",
    label: "Republic Day",
    category: "NATIONAL_CIVIC",
    defaultType: "PUBLIC",
    defaultSubtitle: "Honoring the Constitution of India",
    keywords: ["republic day", "26 jan", "gantantra"],
    theme: THEMES.tricolorCivic,
  },
  {
    id: "independence-day",
    label: "Independence Day",
    category: "NATIONAL_CIVIC",
    defaultType: "PUBLIC",
    defaultSubtitle: "Celebration of Freedom & Sovereignty",
    keywords: ["independence day", "swatantrata", "15 aug", "freedom"],
    theme: THEMES.tricolorCivic,
  },
  {
    id: "gandhi-jayanti",
    label: "Gandhi Jayanti",
    category: "NATIONAL_CIVIC",
    defaultType: "PUBLIC",
    defaultSubtitle: "Birth Anniversary of Mahatma Gandhi",
    keywords: ["gandhi jayanti", "mahatma gandhi", "non-violence"],
    theme: THEMES.tricolorCivic,
  },
  {
    id: "ambedkar-jayanti",
    label: "Ambedkar Jayanti",
    category: "NATIONAL_CIVIC",
    defaultType: "PUBLIC",
    defaultSubtitle: "Equality & Constitutional Legacy",
    keywords: ["ambedkar", "babasaheb"],
    theme: THEMES.indigoRoyal,
  },
  {
    id: "constitution-day",
    label: "National / Civic Day",
    category: "NATIONAL_CIVIC",
    defaultType: "PUBLIC",
    defaultSubtitle: "Official Civic & State Holiday",
    keywords: ["constitution", "civic", "national", "patel", "netaji", "subhash", "shivaji"],
    theme: THEMES.tricolorCivic,
  },

  // MULTI-FAITH FESTIVALS
  {
    id: "eid-fitr",
    label: "Eid-ul-Fitr / Ramzan Eid",
    category: "SPIRITUAL_FAITH",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Celebration of Gratitude, Peace & Feast",
    keywords: ["eid-ul-fitr", "eid ul fitr", "ramzan eid", "ramadan", "meethi eid", "eid"],
    theme: THEMES.emeraldTeal,
  },
  {
    id: "eid-adha",
    label: "Eid-ul-Adha / Bakrid",
    category: "SPIRITUAL_FAITH",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Festival of Devotion & Charity",
    keywords: ["eid-ul-adha", "eid ul adha", "bakrid", "bakra eid", "zuha"],
    theme: THEMES.emeraldTeal,
  },
  {
    id: "milad-muharram",
    label: "Milad-un-Nabi / Muharram",
    category: "SPIRITUAL_FAITH",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Islamic Lunar Commemoration",
    keywords: ["milad", "muharram", "nabi", "id-e-milad", "eid-e-milad", "mawlid"],
    theme: THEMES.emeraldTeal,
  },
  {
    id: "gurpurab",
    label: "Guru Nanak Jayanti",
    category: "SPIRITUAL_FAITH",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Prakash Utsav & Sikh Heritage",
    keywords: ["guru nanak", "gurpurab", "prakash utsav", "guru gobind"],
    theme: THEMES.amberGold,
  },
  {
    id: "mahavir-jayanti",
    label: "Mahavir Jayanti",
    category: "SPIRITUAL_FAITH",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Ahimsa, Peace & Jain Heritage",
    keywords: ["mahavir jayanti", "mahavir", "paryushan", "samvatsari"],
    theme: THEMES.amberGold,
  },
  {
    id: "buddha-purnima",
    label: "Buddha Purnima",
    category: "SPIRITUAL_FAITH",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Vesak — Enlightenment, Peace & Wisdom",
    keywords: ["buddha", "vesak", "bodhi"],
    theme: THEMES.indigoRoyal,
  },
  {
    id: "navroz",
    label: "Parsi New Year / Navroz",
    category: "SPIRITUAL_FAITH",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Zoroastrian Spring New Year",
    keywords: ["navroz", "parsi", "pateti", "jamshedi"],
    theme: THEMES.amberGold,
  },
  {
    id: "christmas",
    label: "Christmas Day",
    category: "SPIRITUAL_FAITH",
    defaultType: "PUBLIC",
    defaultSubtitle: "Joy, Goodwill & Festive Season",
    keywords: ["christmas", "xmas", "eve"],
    theme: THEMES.crimsonCoral,
  },
  {
    id: "good-friday",
    label: "Good Friday",
    category: "SPIRITUAL_FAITH",
    defaultType: "PUBLIC",
    defaultSubtitle: "Solemn Reflection & Observance",
    keywords: ["good friday", "maundy"],
    theme: THEMES.violetPlum,
  },
  {
    id: "easter",
    label: "Easter",
    category: "SPIRITUAL_FAITH",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Renewal & Spring Celebration",
    keywords: ["easter"],
    theme: THEMES.skyCyan,
  },

  // GLOBAL & OTHER FESTIVALS
  {
    id: "new-year",
    label: "New Year's Day",
    category: "GLOBAL_OTHER",
    defaultType: "PUBLIC",
    defaultSubtitle: "Fresh Beginnings & Celebration",
    keywords: ["new year", "new year's", "january 1"],
    theme: THEMES.violetPlum,
  },
  {
    id: "labour-day",
    label: "Labour / May Day",
    category: "GLOBAL_OTHER",
    defaultType: "PUBLIC",
    defaultSubtitle: "Maharashtra Day & International Workers' Day",
    keywords: ["labour", "labor", "may day", "maharashtra day", "gujarat day", "workers"],
    theme: THEMES.indigoRoyal,
  },
  {
    id: "womens-day",
    label: "Women's Day / Appreciation",
    category: "GLOBAL_OTHER",
    defaultType: "COMPANY",
    defaultSubtitle: "Celebrating Leadership & Inclusivity",
    keywords: ["women", "mother", "appreciation"],
    theme: THEMES.fuchsiaPink,
  },
  {
    id: "earth-day",
    label: "Earth / Environment Day",
    category: "GLOBAL_OTHER",
    defaultType: "OPTIONAL",
    defaultSubtitle: "Sustainability & Green Initiative",
    keywords: ["earth", "environment", "nature", "green"],
    theme: THEMES.emeraldTeal,
  },
  {
    id: "lunar-new-year",
    label: "Lunar New Year / Lantern",
    category: "GLOBAL_OTHER",
    defaultType: "FESTIVAL",
    defaultSubtitle: "Lantern Festival & Lunar Prosperity",
    keywords: ["lunar", "chinese new year", "lantern", "tet", "seollal"],
    theme: THEMES.crimsonCoral,
  },
  {
    id: "thanksgiving",
    label: "Thanksgiving",
    category: "GLOBAL_OTHER",
    defaultType: "PUBLIC",
    defaultSubtitle: "Gratitude & Autumn Harvest Feast",
    keywords: ["thanksgiving", "harvest"],
    theme: THEMES.amberGold,
  },
  {
    id: "halloween",
    label: "Halloween / Autumn Gala",
    category: "GLOBAL_OTHER",
    defaultType: "OPTIONAL",
    defaultSubtitle: "Costumes, Treats & Seasonal Fun",
    keywords: ["halloween", "autumn"],
    theme: THEMES.violetPlum,
  },

  // COMPANY & SPECIAL
  {
    id: "company-founding",
    label: "Company Founding Day",
    category: "COMPANY_SPECIAL",
    defaultType: "COMPANY",
    defaultSubtitle: "Celebrating Our Founding Vision & Journey",
    keywords: ["founding", "company birthday", "foundation", "inception", "started", "established"],
    theme: THEMES.indigoRoyal,
  },
  {
    id: "birthday-cake",
    label: "Birthday Celebration",
    category: "COMPANY_SPECIAL",
    defaultType: "COMPANY",
    defaultSubtitle: "Wishing Joy, Health & Wonderful Year Ahead",
    keywords: ["birthday", "bday", "cake", "born"],
    theme: THEMES.crimsonCoral,
  },
  {
    id: "work-anniversary",
    label: "Work Anniversary",
    category: "COMPANY_SPECIAL",
    defaultType: "COMPANY",
    defaultSubtitle: "Celebrating Dedication & Years of Impact",
    keywords: ["work anniversary", "service", "tenure", "years completed"],
    theme: THEMES.amberGold,
  },
  {
    id: "special-anniversary",
    label: "Special Anniversary",
    category: "COMPANY_SPECIAL",
    defaultType: "COMPANY",
    defaultSubtitle: "Commemorating a Cherished Milestone",
    keywords: ["anniversary", "jubilee", "inauguration"],
    theme: THEMES.fuchsiaPink,
  },
  {
    id: "milestone-launch",
    label: "Milestone / Launch Day",
    category: "COMPANY_SPECIAL",
    defaultType: "COMPANY",
    defaultSubtitle: "Key Organization Launch & Achievement",
    keywords: ["milestone", "launch", "kickoff", "achievement", "growth"],
    theme: THEMES.emeraldTeal,
  },
  {
    id: "celebration-party",
    label: "Special Marked Day",
    category: "COMPANY_SPECIAL",
    defaultType: "COMPANY",
    defaultSubtitle: "Team Celebration & Special Occasion",
    keywords: ["celebration", "party", "event", "townhall", "gala", "marked"],
    theme: THEMES.violetPlum,
  },
  {
    id: "company-day",
    label: "Company Foundation Day",
    category: "COMPANY_SPECIAL",
    defaultType: "COMPANY",
    defaultSubtitle: "Organization Milestone & Celebration",
    keywords: ["foundation", "anniversary", "company", "annual day", "townhall"],
    theme: THEMES.indigoRoyal,
  },
  {
    id: "team-retreat",
    label: "Team Retreat / Offsite",
    category: "COMPANY_SPECIAL",
    defaultType: "COMPANY",
    defaultSubtitle: "Company-Wide Offsite & Bonding",
    keywords: ["retreat", "offsite", "outing", "picnic"],
    theme: THEMES.skyCyan,
  },
  {
    id: "wellness-day",
    label: "Wellness / Recharge Day",
    category: "COMPANY_SPECIAL",
    defaultType: "COMPANY",
    defaultSubtitle: "Rest, Mindfulness & Recharge Off",
    keywords: ["wellness", "recharge", "mental health", "rest"],
    theme: THEMES.emeraldTeal,
  },
  {
    id: "floating-leave",
    label: "Restricted / Floating Off",
    category: "COMPANY_SPECIAL",
    defaultType: "OPTIONAL",
    defaultSubtitle: "Optional Cultural / Restricted Holiday",
    keywords: ["optional", "restricted", "floating"],
    theme: THEMES.amberGold,
  },
  {
    id: "public-holiday",
    label: "General Public Holiday",
    category: "COMPANY_SPECIAL",
    defaultType: "PUBLIC",
    defaultSubtitle: "Scheduled Official Workspace Off",
    keywords: ["public", "holiday", "declared"],
    theme: THEMES.indigoRoyal,
  },
];

export const QUICK_FESTIVAL_TEMPLATES: HolidayQuickTemplate[] = [
  {
    name: "New Year's Day",
    type: "PUBLIC",
    icon: "new-year",
    notes: "Fresh Beginnings & New Year Celebration",
  },
  {
    name: "Makar Sankranti / Uttarayan",
    type: "FESTIVAL",
    icon: "makar-sankranti",
    notes: "Kite Festival & Harvest Sun",
  },
  {
    name: "Vasi Uttarayan",
    type: "FESTIVAL",
    icon: "vasi-uttarayan",
    notes: "Second Day of Uttarayan Kite Celebrations",
  },
  {
    name: "Pongal",
    type: "FESTIVAL",
    icon: "pongal",
    notes: "Traditional Harvest Thanksgiving",
  },
  {
    name: "Lohri",
    type: "FESTIVAL",
    icon: "lohri",
    notes: "Winter Harvest Bonfire Festival",
  },
  {
    name: "Republic Day",
    type: "PUBLIC",
    icon: "republic-day",
    notes: "National Holiday — Constitution of India",
  },
  {
    name: "Maha Shivratri",
    type: "FESTIVAL",
    icon: "maha-shivratri",
    notes: "Sacred Observance of Lord Shiva",
  },
  {
    name: "Holika Dahan",
    type: "FESTIVAL",
    icon: "holika-dahan",
    notes: "Sacred Bonfire Eve of Holi",
  },
  {
    name: "Holi / Dhuleti",
    type: "FESTIVAL",
    icon: "holi",
    notes: "Festival of Colors & Spring",
  },
  {
    name: "Ugadi / Gudi Padwa",
    type: "FESTIVAL",
    icon: "gudi-padwa",
    notes: "Indian Lunar New Year",
  },
  {
    name: "Ram Navami",
    type: "FESTIVAL",
    icon: "ram-navami",
    notes: "Birth Anniversary of Lord Rama",
  },
  {
    name: "Good Friday",
    type: "PUBLIC",
    icon: "good-friday",
    notes: "Solemn Public Holiday",
  },
  {
    name: "Eid-ul-Fitr",
    type: "FESTIVAL",
    icon: "eid-fitr",
    notes: "Celebration of Peace, Charity & Feast",
  },
  {
    name: "Baisakhi",
    type: "FESTIVAL",
    icon: "baisakhi",
    notes: "Spring Harvest Celebration",
  },
  {
    name: "Akshaya Tritiya",
    type: "FESTIVAL",
    icon: "akshaya-tritiya",
    notes: "Unending Prosperity & Auspicious Beginnings",
  },
  {
    name: "Buddha Purnima",
    type: "FESTIVAL",
    icon: "buddha-purnima",
    notes: "Enlightenment & Peace",
  },
  {
    name: "Eid-ul-Adha",
    type: "FESTIVAL",
    icon: "eid-adha",
    notes: "Festival of Devotion & Gratitude",
  },
  {
    name: "Independence Day",
    type: "PUBLIC",
    icon: "independence-day",
    notes: "National Holiday — Independence Day",
  },
  {
    name: "Raksha Bandhan",
    type: "FESTIVAL",
    icon: "raksha-bandhan",
    notes: "Celebration of Sibling Bond",
  },
  {
    name: "Janmashtami",
    type: "FESTIVAL",
    icon: "janmashtami",
    notes: "Birth of Lord Krishna",
  },
  {
    name: "Ganesh Chaturthi",
    type: "FESTIVAL",
    icon: "ganesh-chaturthi",
    notes: "Auspicious Festival of Lord Ganesha",
  },
  {
    name: "Onam",
    type: "FESTIVAL",
    icon: "onam",
    notes: "Harvest Festival & Pookalam",
  },
  {
    name: "Gandhi Jayanti",
    type: "PUBLIC",
    icon: "gandhi-jayanti",
    notes: "National Holiday — Mahatma Gandhi Jayanti",
  },
  {
    name: "Dussehra / Vijayadashami",
    type: "FESTIVAL",
    icon: "dussehra",
    notes: "Navratri Culmination & Triumph of Good",
  },
  {
    name: "Dhanteras",
    type: "FESTIVAL",
    icon: "dhanteras",
    notes: "Auspicious Wealth, Kalash & Gold Coins",
  },
  {
    name: "Kali Chaudas",
    type: "FESTIVAL",
    icon: "kali-chaudas",
    notes: "Choti Diwali, Protection & Four-Flame Diya",
  },
  {
    name: "Diwali / Deepavali",
    type: "FESTIVAL",
    icon: "diwali",
    notes: "Festival of Lights & Prosperity",
  },
  {
    name: "Padatar Divas",
    type: "FESTIVAL",
    icon: "padatar-divas",
    notes: "Diwali Tithi Transition & Pause Day",
  },
  {
    name: "Gujarati New Year",
    type: "FESTIVAL",
    icon: "gujarati-new-year",
    notes: "Bestu Varas — Nutan Varshabhinandan",
  },
  {
    name: "Bhai Dooj",
    type: "FESTIVAL",
    icon: "bhai-dooj",
    notes: "Sacred Sibling Blessing & Tilak Ceremony",
  },
  {
    name: "Labh Pancham",
    type: "FESTIVAL",
    icon: "labh-pancham",
    notes: "Shubh-Labh Chopda Muhurat & Business Reopening",
  },
  {
    name: "Dev Diwali",
    type: "FESTIVAL",
    icon: "dev-diwali",
    notes: "Kartik Purnima — Festival of Lights",
  },
  {
    name: "Guru Nanak Jayanti",
    type: "FESTIVAL",
    icon: "gurpurab",
    notes: "Gurpurab — Light & Devotion",
  },
  {
    name: "Christmas Day",
    type: "PUBLIC",
    icon: "christmas",
    notes: "Winter Holiday & Celebrations",
  },
];

const BUILTIN_OPTION_BY_ID = new Map<string, HolidayIconOption>(
  HOLIDAY_ICON_OPTIONS.map((opt) => [
    opt.id,
    {
      ...opt,
      themeKey: inferThemeKeyFromTokens(opt.theme),
      artMode: "svg",
      artValue: opt.id,
      isCustom: false,
      isOverridden: false,
    },
  ])
);

const globalForIcons = globalThis as unknown as {
  __holidayIconRuntimeState?: {
    customMap: Map<string, CustomHolidayIconRecord>;
    version: number;
  };
};

function getRuntimeIconState() {
  if (!globalForIcons.__holidayIconRuntimeState) {
    globalForIcons.__holidayIconRuntimeState = {
      customMap: new Map<string, CustomHolidayIconRecord>(),
      version: 0,
    };
  }
  return globalForIcons.__holidayIconRuntimeState;
}

export function setRuntimeHolidayIconCustomizations(
  records: CustomHolidayIconRecord[]
): number {
  const state = getRuntimeIconState();
  state.customMap.clear();
  for (const rec of records || []) {
    const cleanId = String(rec.id || "").trim().toLowerCase();
    if (!cleanId) continue;
    state.customMap.set(cleanId, {
      ...rec,
      id: cleanId,
      label: String(rec.label || "").trim() || cleanId,
      category: rec.category || "INDIAN_FESTIVAL",
      defaultType: rec.defaultType || "FESTIVAL",
      defaultSubtitle: String(rec.defaultSubtitle || "").trim() || "Festive Celebration & Holiday",
      keywords: Array.isArray(rec.keywords) ? rec.keywords.filter(Boolean) : [],
      themeKey: getHolidayThemeByKey(rec.themeKey).key,
      artMode:
        rec.artMode === "emoji" || rec.artMode === "image" ? rec.artMode : "svg",
      artValue: String(rec.artValue || "").trim() || "diwali",
      isBuiltinOverride: BUILTIN_OPTION_BY_ID.has(cleanId),
    });
  }
  state.version += 1;
  return state.version;
}

export function getRuntimeHolidayIconVersion(): number {
  return getRuntimeIconState().version;
}

export function getBuiltInHolidayIconOption(
  id?: string | null
): HolidayIconOption | undefined {
  if (!id) return undefined;
  return BUILTIN_OPTION_BY_ID.get(id.trim().toLowerCase());
}

export function getBuiltInSvgMotifOptions(): Array<{ id: string; label: string }> {
  return HOLIDAY_ICON_OPTIONS.map((o) => ({ id: o.id, label: o.label }));
}

function recordToOption(
  rec: CustomHolidayIconRecord,
  builtinBase?: HolidayIconOption
): HolidayIconOption {
  const { key: resolvedThemeKey, theme } = getHolidayThemeByKey(rec.themeKey);
  return {
    id: rec.id,
    label: rec.label || builtinBase?.label || rec.id,
    category: rec.category || builtinBase?.category || "INDIAN_FESTIVAL",
    defaultType: rec.defaultType || builtinBase?.defaultType || "FESTIVAL",
    defaultSubtitle:
      rec.defaultSubtitle ||
      builtinBase?.defaultSubtitle ||
      "Festive Celebration & Holiday",
    keywords:
      rec.keywords.length > 0
        ? Array.from(new Set([...rec.keywords, ...(builtinBase?.keywords || [])]))
        : builtinBase?.keywords || [rec.label.toLowerCase()],
    theme,
    themeKey: resolvedThemeKey,
    artMode: rec.artMode,
    artValue: rec.artValue || (builtinBase ? builtinBase.id : "diwali"),
    isCustom: !builtinBase,
    isOverridden: Boolean(builtinBase),
  };
}

export function getEffectiveHolidayIcons(): HolidayIconOption[] {
  const { customMap } = getRuntimeIconState();
  const customOnly: HolidayIconOption[] = [];
  for (const rec of customMap.values()) {
    if (!BUILTIN_OPTION_BY_ID.has(rec.id)) {
      customOnly.push(recordToOption(rec));
    }
  }
  const builtinsWithOverrides = HOLIDAY_ICON_OPTIONS.map((opt) => {
    const base = BUILTIN_OPTION_BY_ID.get(opt.id) || opt;
    const overrideRec = customMap.get(opt.id);
    if (overrideRec) {
      return recordToOption(overrideRec, base);
    }
    return base;
  });
  return [...customOnly, ...builtinsWithOverrides];
}

export function getEffectiveQuickTemplates(): HolidayQuickTemplate[] {
  const { customMap } = getRuntimeIconState();
  const effectiveMap = new Map<string, HolidayIconOption>(
    getEffectiveHolidayIcons().map((o) => [o.id, o])
  );
  const customTemplates: HolidayQuickTemplate[] = [];
  for (const rec of customMap.values()) {
    if (!BUILTIN_OPTION_BY_ID.has(rec.id)) {
      customTemplates.push({
        name: rec.label,
        type: rec.defaultType,
        icon: rec.id,
        notes: rec.defaultSubtitle,
      });
    }
  }
  const builtinTemplates = QUICK_FESTIVAL_TEMPLATES.map((tpl) => {
    const overrideRec = customMap.get(tpl.icon);
    const eff = effectiveMap.get(tpl.icon);
    if (overrideRec && eff) {
      return {
        name: overrideRec.label || tpl.name,
        type: overrideRec.defaultType || tpl.type,
        icon: tpl.icon,
        notes: overrideRec.defaultSubtitle || tpl.notes,
      };
    }
    return tpl;
  });
  return [...customTemplates, ...builtinTemplates];
}

export function normalizeHolidayIconId(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;
  if (
    BUILTIN_OPTION_BY_ID.has(trimmed) ||
    getRuntimeIconState().customMap.has(trimmed) ||
    /^custom-[a-z0-9][a-z0-9-_]{0,60}$/.test(trimmed)
  ) {
    return trimmed;
  }
  return null;
}

// Ordered exact multi-word checks first to avoid partial collisions on words like "jayanti", "diwali", or "new year"
const SPECIFIC_PHRASE_MATCHERS: Array<[RegExp, string]> = [
  [/\b(gandhi)\b/i, "gandhi-jayanti"],
  [/\b(ambedkar|babasaheb)\b/i, "ambedkar-jayanti"],
  [/\b(guru\s*nanak|gurpurab|prakash\s*utsav|guru\s*gobind)\b/i, "gurpurab"],
  [/\b(guru\s*purnima|vyasa\s*purnima)\b/i, "guru-purnima"],
  [/\b(hanuman)\b/i, "hanuman-jayanti"],
  [/\b(mahavir|paryushan|samvatsari)\b/i, "mahavir-jayanti"],
  [/\b(buddha|vesak|bodhi)\b/i, "buddha-purnima"],
  [/\b(good\s*friday|maundy)\b/i, "good-friday"],
  [/\b(eid[-\s]*ul[-\s]*adha|eid[-\s]*adha|bakr\s*id|bakrid|zuha)\b/i, "eid-adha"],
  [/\b(milad|muharram|nabi|mawlid|eid[-\s]*e[-\s]*milad|id[-\s]*e[-\s]*milad)\b/i, "milad-muharram"],
  [/\b(eid|ramzan|ramadan|fitr)\b/i, "eid-fitr"],
  [/\b(dhanteras|dhantrayodashi|dhanvantari)\b/i, "dhanteras"],
  [/\b(kali\s*chaudas|kalichaudas|narak\s*chaturdashi|choti\s*diwali|chhoti\s*diwali|roop\s*chaudas)\b/i, "kali-chaudas"],
  [/\b(padatar|padtar|dhoko|diwali\s*gap)\b/i, "padatar-divas"],
  [/\b(guja?rati\s*new\s*year|bestu\s*varas|besatu\s*varas|nutan\s*varsh\w*|vikram\s*samvat)\b/i, "gujarati-new-year"],
  [/\b(labh\s*pancham\w*|labhpancham|saubhagya\s*panchami|gyan\s*panchami|chopda\s*pujan)\b/i, "labh-pancham"],
  [/\b(dev\s*diwali|dev\s*deepawali|dev\s*dipawali|kartik\s*purnima|tripurari\s*purnima)\b/i, "dev-diwali"],
  [/\b(bhai\s*dooj|bhaidooj|bhau\s*beej|bhaubeej|bhai\s*bij|yama\s*dwitiya)\b/i, "bhai-dooj"],
  [/\b(govardhan|annakut|annakoot|bali\s*pratipada)\b/i, "govardhan-bhaidooj"],
  [/\b(diwali|deepavali|deepawali|dipawali|dipavali|diya|kali\s*puja)\b/i, "diwali"],
  [/\b(holika\s*dahan|chhoti\s*holi|choti\s*holi)\b/i, "holika-dahan"],
  [/\b(holi|dhuleti|dhulandi|rangwali|dol\s*jatra)\b/i, "holi"],
  [/\b(akshaya?\s*tritiya|akha\s*trij)\b/i, "akshaya-tritiya"],
  [/\b(sharad\s*purnima|kojagiri|raas\s*purnima)\b/i, "sharad-purnima"],
  [/\b(navratri|garba|dandiya)\b/i, "navratri"],
  [/\b(dussehra|dashera|dussera|dasara|vijaya?\s*dashami|dashahara)\b/i, "dussehra"],
  [/\b(durga|pujo|mahalaya|saptami)\b/i, "durga-puja"],
  [/\b(ganesh|vinayak|ganpati|anant\s*chaturdashi)\b/i, "ganesh-chaturthi"],
  [/\b(raksha\s*bandhan|rakshabandhan|rakhi)\b/i, "raksha-bandhan"],
  [/\b(janmashtami|janmastami|krishna|gokulashtami|dahi\s*handi)\b/i, "janmashtami"],
  [/\b(shivratri|shivaratri|mahashivratri|shiva)\b/i, "maha-shivratri"],
  [/\b(ram\s*navami|ramanavami)\b/i, "ram-navami"],
  [/\b(vasant|basant|saraswati)\b/i, "vasant-panchami"],
  [/\b(karwa\s*chauth|karva\s*chauth)\b/i, "karwa-chauth"],
  [/\b(vasi\s*uttarayan|vasi\s*uttrayan|vasi\s*utrayan)\b/i, "vasi-uttarayan"],
  [/\b(sankranti|makar|uttarayan|uttrayan|utrayan|maghi|kite)\b/i, "makar-sankranti"],
  [/\b(pongal)\b/i, "pongal"],
  [/\b(onam|thiruvonam|pookalam)\b/i, "onam"],
  [/\b(ugadi|gudi\s*padwa|gudipadwa|gudhi\s*padwa|vishu|puthandu|pohela\s*boishakh|cheti\s*chand)\b/i, "gudi-padwa"],
  [/\b(baisakhi|vaisakhi)\b/i, "baisakhi"],
  [/\b(lohri)\b/i, "lohri"],
  [/\b(bihu)\b/i, "bihu"],
  [/\b(chhath)\b/i, "chhath-puja"],
  [/\b(rath\s*yatra|jagannath)\b/i, "rath-yatra"],
  [/\b(republic)\b/i, "republic-day"],
  [/\b(independence|swatantrata)\b/i, "independence-day"],
  [/\b(constitution|patel|netaji|subhash|shivaji)\b/i, "constitution-day"],
  [/\b(navroz|parsi|pateti)\b/i, "navroz"],
  [/\b(christmas|xmas)\b/i, "christmas"],
  [/\b(easter)\b/i, "easter"],
  [/\b(lunar|chinese\s*new\s*year|lantern)\b/i, "lunar-new-year"],
  [/\b(new\s*year)\b/i, "new-year"],
  [/\b(labour|labor|may\s*day|maharashtra|gujarat\s*day|workers)\b/i, "labour-day"],
  [/\b(women|mother)\b/i, "womens-day"],
  [/\b(earth|environment)\b/i, "earth-day"],
  [/\b(thanksgiving)\b/i, "thanksgiving"],
  [/\b(halloween)\b/i, "halloween"],
  [/\b(company\s*(founding|birthday|inception)|founding\s*day)\b/i, "company-founding"],
  [/\b(birthday|bday)\b/i, "birthday-cake"],
  [/\b(work\s*anniversary|years?\s*completed)\b/i, "work-anniversary"],
  [/\b(milestone|launch)\b/i, "milestone-launch"],
  [/\b(foundation|anniversary|annual\s*day)\b/i, "company-day"],
  [/\b(retreat|offsite|outing)\b/i, "team-retreat"],
  [/\b(wellness|recharge|mental\s*health)\b/i, "wellness-day"],
];

export function inferHolidayIconFromName(
  name: string,
  type?: string | null
): string {
  const cleanName = String(name || "").trim();
  if (cleanName) {
    const lowerName = cleanName.toLowerCase();
    // Check user-created custom icons (and edited built-in icon titles) first
    for (const rec of getRuntimeIconState().customMap.values()) {
      const labelLower = rec.label.trim().toLowerCase();
      if (labelLower.length >= 3 && (lowerName === labelLower || lowerName.includes(labelLower))) {
        return rec.id;
      }
      for (const kw of rec.keywords || []) {
        const cleanKw = String(kw || "").trim().toLowerCase();
        if (cleanKw.length >= 3 && lowerName.includes(cleanKw)) {
          return rec.id;
        }
      }
    }
    for (const [pattern, iconId] of SPECIFIC_PHRASE_MATCHERS) {
      if (pattern.test(cleanName)) {
        return iconId;
      }
    }
  }
  const upperType = String(type || "PUBLIC").toUpperCase();
  if (upperType === "COMPANY") return "company-day";
  if (upperType === "OPTIONAL") return "floating-leave";
  if (upperType === "FESTIVAL") return "diwali";
  return "public-holiday";
}

export function resolveHolidayOption(holiday: {
  name: string;
  type?: string | null;
  icon?: string | null;
}): HolidayIconOption {
  const explicitId = normalizeHolidayIconId(holiday.icon);
  const resolvedId =
    explicitId ?? inferHolidayIconFromName(holiday.name, holiday.type);

  const customRec = getRuntimeIconState().customMap.get(resolvedId);
  const builtinBase = BUILTIN_OPTION_BY_ID.get(resolvedId);
  if (customRec) {
    return recordToOption(customRec, builtinBase);
  }
  if (builtinBase) {
    return builtinBase;
  }
  if (resolvedId.startsWith("custom-")) {
    return {
      id: resolvedId,
      label: holiday.name || "Custom Festive Icon",
      category: "INDIAN_FESTIVAL",
      defaultType:
        holiday.type === "PUBLIC" ||
        holiday.type === "COMPANY" ||
        holiday.type === "OPTIONAL"
          ? holiday.type
          : "FESTIVAL",
      defaultSubtitle: "Custom Festive Celebration",
      keywords: [],
      theme: THEMES.amberGold,
      themeKey: "amberGold",
      artMode: "svg",
      artValue: "diwali",
      isCustom: true,
      isOverridden: false,
    };
  }
  return BUILTIN_OPTION_BY_ID.get("public-holiday")!;
}

export function getHolidayCategoryMeta(type?: string | null): {
  type: "PUBLIC" | "FESTIVAL" | "COMPANY" | "OPTIONAL";
  label: string;
  badgeClass: string;
} {
  const upper = String(type || "PUBLIC").toUpperCase();
  if (upper === "FESTIVAL") {
    return {
      type: "FESTIVAL",
      label: "Festival Holiday",
      badgeClass: "bg-amber-50 text-amber-800 border border-amber-200",
    };
  }
  if (upper === "COMPANY") {
    return {
      type: "COMPANY",
      label: "Company Off",
      badgeClass: "bg-indigo-50 text-indigo-800 border border-indigo-200",
    };
  }
  if (upper === "OPTIONAL") {
    return {
      type: "OPTIONAL",
      label: "Optional / Restricted",
      badgeClass: "bg-purple-50 text-purple-800 border border-purple-200",
    };
  }
  return {
    type: "PUBLIC",
    label: "Public Holiday",
    badgeClass: "bg-rose-50 text-rose-800 border border-rose-200",
  };
}

const SHORT_MONTHS = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MAY",
  "JUN",
  "JUL",
  "AUG",
  "SEP",
  "OCT",
  "NOV",
  "DEC",
];

const FULL_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const FULL_WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

const SHORT_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function toLocalISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function getHolidayTimingMeta(
  dateStr: string,
  workingDaysArray: number[] = [1, 2, 3, 4, 5, 6],
  declaredDateSet?: Set<string>,
  referenceTodayISO?: string
): HolidayTimingMeta {
  const parts = String(dateStr || "").split("-").map(Number);
  const y = parts[0] || 2026;
  const m = parts[1] || 1;
  const d = parts[2] || 1;

  // Timezone-safe local integer date construction (never new Date("YYYY-MM-DD"))
  const target = new Date(y, m - 1, d);
  const dow = target.getDay();

  const refDate = referenceTodayISO
    ? (() => {
        const rp = referenceTodayISO.split("-").map(Number);
        return new Date(rp[0] || y, (rp[1] || 1) - 1, rp[2] || 1);
      })()
    : (() => {
        const now = new Date();
        return new Date(now.getFullYear(), now.getMonth(), now.getDate());
      })();

  const daysDelta = Math.round(
    (target.getTime() - refDate.getTime()) / (1000 * 60 * 60 * 24)
  );

  let status: "TODAY" | "UPCOMING" | "PAST" = "UPCOMING";
  let countdownLabel = "";
  if (daysDelta === 0) {
    status = "TODAY";
    countdownLabel = "Today!";
  } else if (daysDelta === 1) {
    status = "UPCOMING";
    countdownLabel = "Tomorrow";
  } else if (daysDelta > 1) {
    status = "UPCOMING";
    countdownLabel = `In ${daysDelta}d`;
  } else {
    status = "PAST";
    countdownLabel = "Observed";
  }

  const workingSet = new Set(workingDaysArray);
  const fallsOnWeeklyOff = workingSet.size > 0 && !workingSet.has(dow);

  const prevDate = new Date(y, m - 1, d - 1);
  const nextDate = new Date(y, m - 1, d + 1);
  const prevISO = toLocalISODate(prevDate);
  const nextISO = toLocalISODate(nextDate);

  const isPrevOff =
    (workingSet.size > 0 && !workingSet.has(prevDate.getDay())) ||
    Boolean(declaredDateSet?.has(prevISO));
  const isNextOff =
    (workingSet.size > 0 && !workingSet.has(nextDate.getDay())) ||
    Boolean(declaredDateSet?.has(nextISO));

  const isLongWeekend = !fallsOnWeeklyOff && (isPrevOff || isNextOff);

  return {
    dayNumber: String(d).padStart(2, "0"),
    shortMonth: SHORT_MONTHS[m - 1] || "JAN",
    fullMonth: FULL_MONTHS[m - 1] || "January",
    monthIndex: Math.max(0, Math.min(11, m - 1)),
    year: y,
    weekday: FULL_WEEKDAYS[dow] || "Monday",
    shortWeekday: SHORT_WEEKDAYS[dow] || "Mon",
    daysDelta,
    status,
    countdownLabel,
    fallsOnWeeklyOff,
    isLongWeekend,
  };
}
