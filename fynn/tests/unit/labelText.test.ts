import { describe, expect, it } from 'vitest';
import { gtinFromDigitalLink } from '@/domain/barcode';
import { parseLabelText } from '@/domain/labelText';
import { backupDue, describeBackupAge, lastBackupAt, markBackupMade, snoozeBackupReminder } from '@/services/backupReminder';
import { coverage, readScanStats, recordLookup, resetScanStats } from '@/services/scanStats';
import { applyParsedLabel } from '@/screens/foods/PasteLabel';
import type { FoodProduct } from '@/domain/types';

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => void data.delete(key),
    setItem: (key, value) => void data.set(key, String(value)),
  };
}

describe('parseLabelText', () => {
  it('reads a Dutch label copied row by row', () => {
    const parsed = parseLabelText(`Voedingswaarde per 100 g per portie (30 g)
Energie 1530 kJ / 366 kcal 459 kJ / 110 kcal
Vetten 12,5 g 3,8 g
waarvan verzadigde vetzuren 4,1 g 1,2 g
Koolhydraten 52 g 15,6 g
waarvan suikers 21 g 6,3 g
Voedingsvezel 6,0 g 1,8 g
Eiwitten 8,4 g 2,5 g
Zout 0,45 g 0,14 g`);
    expect(parsed.basis).toBe('per100g');
    expect(parsed.values).toEqual({
      energy: 366,
      fat: 12.5,
      saturatedFat: 4.1,
      carbs: 52,
      sugars: 21,
      fiber: 6,
      protein: 8.4,
      sodium: 180,
    });
    expect(parsed.serving).toEqual({ size: 30, unit: 'g' });
    expect(parsed.found).toEqual(['energy', 'fat', 'saturatedFat', 'carbs', 'sugars', 'fiber', 'protein', 'salt']);
    expect(parsed.warnings).toEqual([]);
  });

  it('reads a multilingual NL/FR/DE pack and skips unsaturated rows as saturated', () => {
    const parsed = parseLabelText(`Gemiddelde voedingswaarde / Valeurs nutritionnelles / Nährwerte per 100 ml
Energie / Énergie 180 kJ / 43 kcal
Vetten / Matières grasses / Fett 1,5 g
- waarvan enkelvoudig onverzadigd / dont acides gras mono-insaturés 0,4 g
- waarvan verzadigd / dont acides gras saturés / davon gesättigte Fettsäuren 1,0 g
Koolhydraten / Glucides / Kohlenhydrate 4,8 g
- waarvan suikers / dont sucres / davon Zucker 4,8 g
Eiwitten / Protéines / Eiweiß 3,5 g
Zout / Sel / Salz 0,1 g`);
    expect(parsed.basis).toBe('per100ml');
    expect(parsed.values.energy).toBe(43);
    expect(parsed.values.fat).toBe(1.5);
    expect(parsed.values.monounsaturatedFat).toBe(0.4);
    expect(parsed.values.saturatedFat).toBe(1);
    expect(parsed.values.carbs).toBe(4.8);
    expect(parsed.values.sugars).toBe(4.8);
    expect(parsed.values.protein).toBe(3.5);
    expect(parsed.values.sodium).toBe(40);
  });

  it('pairs names and values when Live Text copied the table column by column', () => {
    const parsed = parseLabelText(`Energie
Vet
waarvan verzadigd
Koolhydraten
waarvan suikers
Eiwitten
Zout
2050 kJ
490 kcal
27 g
16 g
55 g
50 g
6,5 g
0,25 g`);
    expect(parsed.values).toMatchObject({ energy: 490, fat: 27, saturatedFat: 16, carbs: 55, sugars: 50, protein: 6.5, sodium: 100 });
  });

  it('handles values on the line below the row name and glued units', () => {
    const parsed = parseLabelText(`Energy
1046kJ/250kcal
Fat
9.0g
Protein
<0,5g`);
    expect(parsed.values).toEqual({ energy: 250, fat: 9, protein: 0.5 });
  });

  it('converts kJ when kcal is missing, and reads sodium in mg', () => {
    const parsed = parseLabelText(`Energie 1.674 kJ
Natrium 400 mg`);
    expect(parsed.values.energy).toBe(400);
    expect(parsed.values.sodium).toBe(400);
  });

  it('warns when sugars exceed carbohydrates', () => {
    const parsed = parseLabelText(`Koolhydraten 5 g
waarvan suikers 50 g`);
    expect(parsed.warnings[0]).toMatch(/Sugars are higher/);
  });

  it('returns nothing for unrelated text', () => {
    const parsed = parseLabelText('Ingrediënten: tarwebloem, water, gist. Bewaren op een droge plaats.');
    expect(parsed.found).toEqual([]);
    expect(parsed.values).toEqual({});
  });

  it('fills a product without clearing other values and keeps an existing serving', () => {
    const product = {
      nutrients: { basis: 'perServing', values: { calcium: 120, fat: 1 }, custom: [] },
      serving: { size: 25, unit: 'g' },
    } as unknown as FoodProduct;
    const next = applyParsedLabel(product, parseLabelText('per 100 g\nVet 10 g\nportie 40 g'));
    expect(next.nutrients.basis).toBe('per100g');
    expect(next.nutrients.values).toEqual({ calcium: 120, fat: 10 });
    expect(next.serving.size).toBe(25);
  });
});

describe('gtinFromDigitalLink', () => {
  it('reads the GTIN from a GS1 Digital Link', () => {
    expect(gtinFromDigitalLink('https://id.gs1.org/01/09506000134352/10/ABC123?17=271231')).toBe('9506000134352');
    expect(gtinFromDigitalLink('https://example.com/shop/01/08712100325953')).toBe('8712100325953');
  });
  it('reads bracketed and raw element strings', () => {
    expect(gtinFromDigitalLink('(01)09506000134352(10)ABC')).toBe('9506000134352');
    expect(gtinFromDigitalLink('010950600013435210ABC')).toBe('9506000134352');
  });
  it('ignores other QR codes and wrong check digits', () => {
    expect(gtinFromDigitalLink('https://example.com/promo')).toBeUndefined();
    expect(gtinFromDigitalLink('https://id.gs1.org/01/09506000134353')).toBeUndefined();
    expect(gtinFromDigitalLink('hello 01')).toBeUndefined();
  });
});

describe('scan stats', () => {
  it('counts outcomes and computes coverage', () => {
    const storage = memoryStorage();
    recordLookup('found', storage);
    recordLookup('found', storage);
    recordLookup('incomplete', storage);
    recordLookup('not-found', storage);
    recordLookup('saved', storage);
    const stats = readScanStats(storage);
    expect(stats).toMatchObject({ found: 2, incomplete: 1, notFound: 1, saved: 1 });
    expect(stats.since).toBeTypeOf('string');
    expect(coverage(stats)).toBe(0.5);
    resetScanStats(storage);
    expect(coverage(readScanStats(storage))).toBeUndefined();
  });
  it('survives garbage in storage', () => {
    const storage = memoryStorage();
    storage.setItem('fynn.scanStats.v1', '{not json');
    expect(readScanStats(storage).found).toBe(0);
  });
});

describe('backup reminder', () => {
  const now = new Date('2026-12-17T08:00:00Z');
  it('is due two weeks after the first entry when there was never a backup', () => {
    const storage = memoryStorage();
    expect(backupDue({ firstEntryAt: '2026-12-10T08:00:00Z', entryCount: 30, now, store: storage })).toBe(false);
    expect(backupDue({ firstEntryAt: '2026-11-30T08:00:00Z', entryCount: 30, now, store: storage })).toBe(true);
    expect(backupDue({ firstEntryAt: '2026-11-30T08:00:00Z', entryCount: 3, now, store: storage })).toBe(false);
  });
  it('resets after a backup and can be snoozed', () => {
    const storage = memoryStorage();
    markBackupMade(storage, new Date('2026-12-15T08:00:00Z'));
    expect(lastBackupAt(storage)).toBe('2026-12-15T08:00:00.000Z');
    expect(backupDue({ firstEntryAt: '2026-10-01T08:00:00Z', entryCount: 30, now, store: storage })).toBe(false);
    markBackupMade(storage, new Date('2026-11-01T08:00:00Z'));
    snoozeBackupReminder(storage, now);
    expect(backupDue({ firstEntryAt: '2026-10-01T08:00:00Z', entryCount: 30, now, store: storage })).toBe(false);
    expect(describeBackupAge('2026-12-12T08:00:00Z', now)).toBe('5 days ago');
    expect(describeBackupAge(undefined, now)).toBe('Never');
  });
});
