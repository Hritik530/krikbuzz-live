import type { NewsCategory } from "@krikbuzz/shared-types";

const CRICKET_RELEVANCE_REGEX =
  /\b(cricket|cricketer|test match|tests?|odi|odis|t20|t20i|t20is|ipl|wbbl|bbl|psl|cpl|sa20|ilt20|the hundred|wpl|ranji|ashes|icc|bcci|ecb|pcb|wicket|wickets|innings|century|bowler|batter|batsman|batsmen|batting|bowling|all-rounder|stumps|crease|umpire|lbw|world cup|champions trophy|border-gavaskar|asia cup|kohli|rohit|bumrah|stokes|root|cummins|babar|smriti|mandhana|harmanpreet|perry|healy|sharma|gill|pant|jaiswal|jadeja|ashwin|siraj|shami|kane williamson|williamson|rabada|shaheen|afridi|rashid khan)\b/i;

const CATEGORY_RULES: Array<{ category: NewsCategory; pattern: RegExp }> = [
  {
    category: "WOMENS",
    pattern: /\b(women'?s|women|wpl|wbbl|harmanpreet|mandhana|smriti|ellyse perry|alyssa healy|nat sciver|heather knight|sophie ecclestone|meg lanning|shefali|jemimah|renuka)\b/i,
  },
  {
    category: "INDIA",
    pattern: /\b(india|indian|bcci|virat|kohli|rohit|sharma|bumrah|gill|pant|jaiswal|jadeja|ashwin|siraj|shami|rahul|suryakumar|hardik|pandya|ranji|duleep|vijay hazare|syed mushtaq|ipl|wpl|team india|gambhir)\b/i,
  },
  {
    category: "LEAGUES",
    pattern: /\b(ipl|wpl|bbl|wbbl|psl|cpl|sa20|ilt20|the hundred|mlc|lpl|franchise|auction|mumbai indians|csk|chennai super kings|rcb|kkr|kolkata knight riders|delhi capitals|srh|sunrisers|rajasthan royals|punjab kings|lucknow super giants|gujarat titans|league)\b/i,
  },
  {
    category: "TEST",
    pattern: /\b(test cricket|test match|test series|test squad|test debut|tests|wtc|world test championship|ashes|border-gavaskar|red-ball|stumps on day|day [1-5]|follow-on|century in test|five-for)\b/i,
  },
  {
    category: "ODI",
    pattern: /\b(odi|odis|one-day|50-over|champions trophy|cricket world cup|odi series|odi squad)\b/i,
  },
  {
    category: "T20",
    pattern: /\b(t20|t20i|t20is|twenty20|t20 world cup|super over|powerplay|t20 series|t20 squad)\b/i,
  },
  {
    category: "SERIES",
    pattern: /\b(series|tournament|squad|schedule|fixtures?|announced|tour of|championship|trophy|world cup|group stage|semi-final|final|qualifier|points table)\b/i,
  },
  {
    category: "PLAYER",
    pattern: /\b(injury|injured|ruled out|comeback|retires?|retirement|debut|captain|captaincy|coach|contract|suspended|ban|century|hundred|five-wicket|fifty|hat-trick|milestone|record|drops?|recalled|fitness)\b/i,
  },
  {
    category: "INTERNATIONAL",
    pattern: /\b(international|icc|india|australia|england|pakistan|south africa|new zealand|west indies|sri lanka|bangladesh|afghanistan|zimbabwe|ireland|netherlands|scotland|nepal|usa|ashes|tour of|test|odi|t20i)\b/i,
  },
];

/**
 * Checks whether an article is genuinely about cricket so unrelated general news is excluded.
 */
export function isCricketArticle(
  title: string,
  summary: string | null,
  sourceName: string,
): boolean {
  const lowerSource = sourceName.toLowerCase();
  const isDedicatedCricketFeed =
    lowerSource.includes("cricinfo") ||
    lowerSource.includes("cricbuzz") ||
    lowerSource.includes("bbc sport cricket") ||
    lowerSource.includes("wisden") ||
    lowerSource.includes("cricket.com.au");
  if (isDedicatedCricketFeed) {
    return true;
  }
  const haystack = `${title} ${summary ?? ""}`;
  return CRICKET_RELEVANCE_REGEX.test(haystack);
}

/**
 * Classifies a retrieved cricket article into one or more real categories using its actual text.
 */
export function categorizeNewsArticle(
  title: string,
  summary: string | null,
): { primary: NewsCategory; categories: NewsCategory[] } {
  const text = `${title} ${summary ?? ""}`;
  const matched: NewsCategory[] = ["LATEST"];

  for (const rule of CATEGORY_RULES) {
    if (rule.pattern.test(text) && !matched.includes(rule.category)) {
      matched.push(rule.category);
    }
  }

  // Primary category prefers the most specific non-LATEST match
  const primary: NewsCategory = matched.length > 1 ? matched[1]! : "LATEST";
  return { primary, categories: matched };
}
