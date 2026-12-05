const STOPWORDS = new Set(
  "a an and are as at be but by for from i if in into is it its just me my of on or our so some someone that the their them they this to up us we who with you your people person meet want looking find like likes".split(
    " ",
  ),
);

/** Small, explicit synonym groups. Each word maps to a canonical root. */
const SYNONYMS: Record<string, string> = {
  gaming: "game",
  gamedev: "game",
  videogame: "game",
  build: "make",
  builder: "make",
  building: "make",
  built: "make",
  maker: "make",
  making: "make",
  tinker: "make",
  tinkerer: "make",
  prototyping: "make",
  odd: "weird",
  strange: "weird",
  quirky: "weird",
  experimental: "weird",
  designer: "design",
  designing: "design",
  coding: "code",
  programming: "code",
  software: "code",
  developer: "code",
  hacker: "code",
  hackathon: "code",
  robot: "hardware",
  robotic: "hardware",
  electronic: "hardware",
  uni: "university",
  college: "university",
  campus: "university",
  student: "university",
};

function stem(word: string): string {
  let w = word;
  if (w.length > 4 && w.endsWith("ies")) w = w.slice(0, -3) + "y";
  else if (w.length > 4 && w.endsWith("es") && /(ch|sh|x|ss)es$/.test(w)) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) w = w.slice(0, -1);
  return w;
}

export function tokens(text: string | null | undefined): string[] {
  if (!text) return [];
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !STOPWORDS.has(w))
    .map(stem)
    .map((w) => SYNONYMS[w] ?? w);
}

export function excerpt(text: string, max = 160): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length <= max ? clean : clean.slice(0, max - 1).trimEnd() + "…";
}
