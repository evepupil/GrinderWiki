// 国家统一用 ISO 3166-1 两位代码存（例如 IT、DE、TW），显示时再换成国家名，
// 以后按国家分组筛选、开其他语言站都靠同一套代码。

const CODES = (
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ " +
  "CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR " +
  "GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP " +
  "KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT " +
  "MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW " +
  "SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG " +
  "UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW"
).split(" ");

const COUNTRY_CODES: ReadonlySet<string> = new Set(CODES);

export const COUNTRY_CODE_MESSAGE = "要写两位国家代码（ISO 3166），例如 IT、DE、US、TW";

export function isCountryCode(value: string): boolean {
  return COUNTRY_CODES.has(value);
}

const englishNames = new Intl.DisplayNames(["en"], { type: "region" });

/** 国家代码对应的英文国家名，例如 IT → Italy。 */
export function countryName(code: string): string {
  return englishNames.of(code) ?? code;
}

/** 常见的其他写法。 */
const ALIASES: Readonly<Record<string, string>> = {
  usa: "US",
  "united states of america": "US",
  uk: "GB",
  "great britain": "GB",
  england: "GB",
  korea: "KR",
  "south korea": "KR",
  "czech republic": "CZ",
  holland: "NL",
  italia: "IT",
  deutschland: "DE",
};

/** 把英文国家名（或已经是代码的写法）换成两位代码；认不出来返回 null。 */
export function countryCodeFromName(name: string): string | null {
  const key = name.trim().toLowerCase();
  if (isCountryCode(key.toUpperCase())) return key.toUpperCase();
  const alias = ALIASES[key];
  if (alias !== undefined) return alias;
  return CODES.find((code) => countryName(code).toLowerCase() === key) ?? null;
}
