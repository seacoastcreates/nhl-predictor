// Team names and a block colour for each, brightened where a club's own colour is too dark to read on a black page.
export type Team = { abbr: string; name: string; color: string };

const T: [string, string, string][] = [
  ["ANA", "Anaheim Ducks", "#f47a38"], ["BOS", "Boston Bruins", "#ffb81c"], ["BUF", "Buffalo Sabres", "#2456d6"],
  ["CAR", "Carolina Hurricanes", "#e0182d"], ["CBJ", "Columbus Blue Jackets", "#2a4cb8"], ["CGY", "Calgary Flames", "#d2301c"],
  ["CHI", "Chicago Blackhawks", "#cf0a2c"], ["COL", "Colorado Avalanche", "#8a2f4f"], ["DAL", "Dallas Stars", "#0a8a5c"],
  ["DET", "Detroit Red Wings", "#ce1126"], ["EDM", "Edmonton Oilers", "#ff4c00"], ["FLA", "Florida Panthers", "#c8102e"],
  ["LAK", "Los Angeles Kings", "#a2aaad"], ["MIN", "Minnesota Wild", "#1f7a4d"], ["MTL", "Montreal Canadiens", "#af1e2d"],
  ["NJD", "New Jersey Devils", "#d81e34"], ["NSH", "Nashville Predators", "#ffb81c"], ["NYI", "New York Islanders", "#f47d30"],
  ["NYR", "New York Rangers", "#1f55d6"], ["OTT", "Ottawa Senators", "#c52032"], ["PHI", "Philadelphia Flyers", "#f74902"],
  ["PIT", "Pittsburgh Penguins", "#fcb514"], ["SEA", "Seattle Kraken", "#99d9d9"], ["SJS", "San Jose Sharks", "#00818a"],
  ["STL", "St. Louis Blues", "#2b5fd9"], ["TBL", "Tampa Bay Lightning", "#2a57c9"], ["TOR", "Toronto Maple Leafs", "#2251c4"],
  ["UTA", "Utah Mammoth", "#71afe5"], ["VAN", "Vancouver Canucks", "#00a04e"], ["VGK", "Vegas Golden Knights", "#b4975a"],
  ["WPG", "Winnipeg Jets", "#3566c9"], ["WSH", "Washington Capitals", "#d4142f"],
];

export const TEAMS: Team[] = T.map(([abbr, name, color]) => ({ abbr, name, color }));
const BY_ABBR = new Map(TEAMS.map((t) => [t.abbr, t]));

export const teamOf = (abbr: string): Team => BY_ABBR.get(abbr) ?? { abbr, name: abbr, color: "#8a8a8a" };

/** Black or white, whichever reads better on the colour. */
export function inkOn(hex: string): string {
  const n = Number.parseInt(hex.slice(1), 16);
  const lin = (c: number) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const L = 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return L > 0.3 ? "#111111" : "#ffffff";
}

export const blockStyle = (abbr: string) => {
  const c = teamOf(abbr).color;
  return { background: c, color: inkOn(c) };
};
