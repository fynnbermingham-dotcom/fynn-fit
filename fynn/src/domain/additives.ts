/**
 * Food additives (E-numbers). The catalog covers the additives that appear
 * most often on European labels; unknown numbers are still tracked, they are
 * simply shown without a name.
 */

export type AdditiveClass =
  | 'colour'
  | 'preservative'
  | 'antioxidant'
  | 'acidity regulator'
  | 'thickener'
  | 'emulsifier'
  | 'stabiliser'
  | 'sweetener'
  | 'flavour enhancer'
  | 'raising agent'
  | 'anti-caking agent'
  | 'glazing agent'
  | 'packaging gas'
  | 'humectant'
  | 'modified starch'
  | 'flour treatment agent'
  | 'firming agent'
  | 'bulking agent';

export interface AdditiveInfo {
  code: string;
  name: string;
  class: AdditiveClass;
}

const RAW: [string, string, AdditiveClass][] = [
  ['E100', 'Curcumin', 'colour'],
  ['E101', 'Riboflavin', 'colour'],
  ['E102', 'Tartrazine', 'colour'],
  ['E104', 'Quinoline yellow', 'colour'],
  ['E110', 'Sunset yellow FCF', 'colour'],
  ['E120', 'Carmine', 'colour'],
  ['E122', 'Azorubine', 'colour'],
  ['E124', 'Ponceau 4R', 'colour'],
  ['E129', 'Allura red AC', 'colour'],
  ['E131', 'Patent blue V', 'colour'],
  ['E133', 'Brilliant blue FCF', 'colour'],
  ['E140', 'Chlorophylls', 'colour'],
  ['E141', 'Copper chlorophyll complexes', 'colour'],
  ['E150a', 'Plain caramel', 'colour'],
  ['E150b', 'Caustic sulphite caramel', 'colour'],
  ['E150c', 'Ammonia caramel', 'colour'],
  ['E150d', 'Sulphite ammonia caramel', 'colour'],
  ['E153', 'Vegetable carbon', 'colour'],
  ['E160a', 'Carotenes', 'colour'],
  ['E160b', 'Annatto', 'colour'],
  ['E160c', 'Paprika extract', 'colour'],
  ['E161b', 'Lutein', 'colour'],
  ['E162', 'Beetroot red', 'colour'],
  ['E163', 'Anthocyanins', 'colour'],
  ['E170', 'Calcium carbonate', 'colour'],
  ['E172', 'Iron oxides', 'colour'],
  ['E200', 'Sorbic acid', 'preservative'],
  ['E202', 'Potassium sorbate', 'preservative'],
  ['E210', 'Benzoic acid', 'preservative'],
  ['E211', 'Sodium benzoate', 'preservative'],
  ['E220', 'Sulphur dioxide', 'preservative'],
  ['E223', 'Sodium metabisulphite', 'preservative'],
  ['E224', 'Potassium metabisulphite', 'preservative'],
  ['E234', 'Nisin', 'preservative'],
  ['E235', 'Natamycin', 'preservative'],
  ['E250', 'Sodium nitrite', 'preservative'],
  ['E251', 'Sodium nitrate', 'preservative'],
  ['E252', 'Potassium nitrate', 'preservative'],
  ['E260', 'Acetic acid', 'acidity regulator'],
  ['E262', 'Sodium acetates', 'acidity regulator'],
  ['E270', 'Lactic acid', 'acidity regulator'],
  ['E280', 'Propionic acid', 'preservative'],
  ['E282', 'Calcium propionate', 'preservative'],
  ['E290', 'Carbon dioxide', 'packaging gas'],
  ['E296', 'Malic acid', 'acidity regulator'],
  ['E300', 'Ascorbic acid', 'antioxidant'],
  ['E301', 'Sodium ascorbate', 'antioxidant'],
  ['E304', 'Fatty acid esters of ascorbic acid', 'antioxidant'],
  ['E306', 'Tocopherol-rich extract', 'antioxidant'],
  ['E307', 'Alpha-tocopherol', 'antioxidant'],
  ['E316', 'Sodium erythorbate', 'antioxidant'],
  ['E320', 'Butylated hydroxyanisole (BHA)', 'antioxidant'],
  ['E321', 'Butylated hydroxytoluene (BHT)', 'antioxidant'],
  ['E322', 'Lecithins', 'emulsifier'],
  ['E325', 'Sodium lactate', 'acidity regulator'],
  ['E326', 'Potassium lactate', 'acidity regulator'],
  ['E327', 'Calcium lactate', 'acidity regulator'],
  ['E330', 'Citric acid', 'acidity regulator'],
  ['E331', 'Sodium citrates', 'acidity regulator'],
  ['E332', 'Potassium citrates', 'acidity regulator'],
  ['E333', 'Calcium citrates', 'acidity regulator'],
  ['E334', 'Tartaric acid', 'acidity regulator'],
  ['E338', 'Phosphoric acid', 'acidity regulator'],
  ['E339', 'Sodium phosphates', 'acidity regulator'],
  ['E340', 'Potassium phosphates', 'acidity regulator'],
  ['E341', 'Calcium phosphates', 'acidity regulator'],
  ['E385', 'Calcium disodium EDTA', 'antioxidant'],
  ['E392', 'Rosemary extract', 'antioxidant'],
  ['E400', 'Alginic acid', 'thickener'],
  ['E401', 'Sodium alginate', 'thickener'],
  ['E406', 'Agar', 'thickener'],
  ['E407', 'Carrageenan', 'thickener'],
  ['E410', 'Locust bean gum', 'thickener'],
  ['E412', 'Guar gum', 'thickener'],
  ['E414', 'Gum arabic', 'thickener'],
  ['E415', 'Xanthan gum', 'thickener'],
  ['E418', 'Gellan gum', 'thickener'],
  ['E420', 'Sorbitol', 'sweetener'],
  ['E421', 'Mannitol', 'sweetener'],
  ['E422', 'Glycerol', 'humectant'],
  ['E440', 'Pectins', 'thickener'],
  ['E450', 'Diphosphates', 'stabiliser'],
  ['E451', 'Triphosphates', 'stabiliser'],
  ['E452', 'Polyphosphates', 'stabiliser'],
  ['E460', 'Cellulose', 'bulking agent'],
  ['E461', 'Methyl cellulose', 'thickener'],
  ['E464', 'Hydroxypropyl methyl cellulose', 'thickener'],
  ['E466', 'Cellulose gum', 'thickener'],
  ['E470b', 'Magnesium salts of fatty acids', 'anti-caking agent'],
  ['E471', 'Mono- and diglycerides of fatty acids', 'emulsifier'],
  ['E472e', 'DATEM', 'emulsifier'],
  ['E475', 'Polyglycerol esters of fatty acids', 'emulsifier'],
  ['E476', 'Polyglycerol polyricinoleate', 'emulsifier'],
  ['E481', 'Sodium stearoyl lactylate', 'emulsifier'],
  ['E491', 'Sorbitan monostearate', 'emulsifier'],
  ['E500', 'Sodium carbonates', 'raising agent'],
  ['E501', 'Potassium carbonates', 'acidity regulator'],
  ['E503', 'Ammonium carbonates', 'raising agent'],
  ['E504', 'Magnesium carbonates', 'anti-caking agent'],
  ['E508', 'Potassium chloride', 'flavour enhancer'],
  ['E509', 'Calcium chloride', 'firming agent'],
  ['E516', 'Calcium sulphate', 'firming agent'],
  ['E551', 'Silicon dioxide', 'anti-caking agent'],
  ['E575', 'Glucono delta-lactone', 'acidity regulator'],
  ['E620', 'Glutamic acid', 'flavour enhancer'],
  ['E621', 'Monosodium glutamate', 'flavour enhancer'],
  ['E627', 'Disodium guanylate', 'flavour enhancer'],
  ['E631', 'Disodium inosinate', 'flavour enhancer'],
  ['E635', "Disodium 5'-ribonucleotides", 'flavour enhancer'],
  ['E901', 'Beeswax', 'glazing agent'],
  ['E903', 'Carnauba wax', 'glazing agent'],
  ['E904', 'Shellac', 'glazing agent'],
  ['E920', 'L-cysteine', 'flour treatment agent'],
  ['E941', 'Nitrogen', 'packaging gas'],
  ['E950', 'Acesulfame K', 'sweetener'],
  ['E951', 'Aspartame', 'sweetener'],
  ['E952', 'Cyclamate', 'sweetener'],
  ['E953', 'Isomalt', 'sweetener'],
  ['E954', 'Saccharin', 'sweetener'],
  ['E955', 'Sucralose', 'sweetener'],
  ['E960', 'Steviol glycosides', 'sweetener'],
  ['E965', 'Maltitol', 'sweetener'],
  ['E966', 'Lactitol', 'sweetener'],
  ['E967', 'Xylitol', 'sweetener'],
  ['E968', 'Erythritol', 'sweetener'],
  ['E1200', 'Polydextrose', 'bulking agent'],
  ['E1404', 'Oxidised starch', 'modified starch'],
  ['E1412', 'Distarch phosphate', 'modified starch'],
  ['E1414', 'Acetylated distarch phosphate', 'modified starch'],
  ['E1420', 'Acetylated starch', 'modified starch'],
  ['E1422', 'Acetylated distarch adipate', 'modified starch'],
  ['E1442', 'Hydroxypropyl distarch phosphate', 'modified starch'],
  ['E1450', 'Starch sodium octenyl succinate', 'modified starch'],
  ['E1520', 'Propylene glycol', 'humectant'],
];

const CATALOG = new Map<string, AdditiveInfo>(
  RAW.map(([code, name, additiveClass]) => [code, { code, name, class: additiveClass }]),
);

/**
 * Normalises one additive code: "e 330", "E-330", "en:e150d" -> "E330",
 * "E150d". Returns undefined when the text is not an E-number.
 */
export function normalizeAdditive(raw: string): string | undefined {
  const match = /^(?:[a-z]{2}:)?e[\s-]?(\d{3,4})\s?([a-j])?(?:\b|$)/i.exec(raw.trim());
  if (!match || !match[1]) return undefined;
  const digits = match[1];
  const number = Number(digits);
  if (number < 100 || number > 1599) return undefined;
  return `E${digits}${(match[2] ?? '').toLowerCase()}`;
}

/** Finds every E-number in a piece of text such as an ingredient list. */
export function parseAdditives(text: string | undefined): string[] {
  if (!text) return [];
  const found = new Set<string>();
  const pattern = /\bE[\s-]?(\d{3,4})\s?([a-j])?(?![a-z0-9])/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    const code = normalizeAdditive(`E${match[1] ?? ''}${match[2] ?? ''}`);
    if (code) found.add(code);
  }
  return sortAdditives([...found]);
}

export function sortAdditives(codes: readonly string[]): string[] {
  const numberOf = (code: string) => Number(/\d+/.exec(code)?.[0] ?? 0);
  return [...new Set(codes)].sort((a, b) => numberOf(a) - numberOf(b) || a.localeCompare(b));
}

/** Normalises a list of raw additive strings and removes duplicates. */
export function cleanAdditives(raw: readonly unknown[] | undefined): string[] {
  if (!raw) return [];
  const codes: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const code = normalizeAdditive(item);
    if (code) codes.push(code);
  }
  return sortAdditives(codes);
}

export function additiveInfo(code: string): AdditiveInfo | undefined {
  const exact = CATALOG.get(code);
  if (exact) return exact;
  // "E160" should still resolve when only "E160a" is in the catalog, and
  // "E150" variants fall back to the base number.
  const base = code.replace(/[a-j]$/, '');
  return CATALOG.get(base) ?? CATALOG.get(`${base}a`);
}

/** "E330 · Citric acid" or just "E999" for additives outside the catalog. */
export function additiveLabel(code: string): string {
  const info = additiveInfo(code);
  return info ? `${code} · ${info.name}` : code;
}
