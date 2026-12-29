import { useEffect, useRef, useState } from 'react';
import type { CsvStyle } from '@/domain/types';
import { COMMA_FORMAT, csvFormatForLocale, SEMICOLON_FORMAT, type CsvFormat } from '@/services/csv';
import {
  buildBackup,
  entriesToCsv,
  exportFileName,
  ImportError,
  parseImport,
  productsToCsv,
  serializeBackup,
  type ParsedImport,
} from '@/services/exportImport';
import { readFileText, saveFile } from '@/services/files';
import {
  deviceLocale,
  formatBytes,
  isStandalone,
  isStoragePersistent,
  requestPersistentStorage,
  storageUsage,
} from '@/services/platform';
import { describeBackupAge, lastBackupAt, markBackupMade } from '@/services/backupReminder';
import { coverage, readScanStats, resetScanStats, type ScanStats } from '@/services/scanStats';
import { useApp } from '@/state/store';
import { toast, toastError } from '@/state/toast';
import { actionSheet, confirmDialog } from '@/ui/confirm';
import { Banner, Group, Row, Segmented } from '@/ui/controls';
import { pluralize } from '@/ui/format';
import { Page } from '@/ui/overlay';

function csvFormat(style: CsvStyle): CsvFormat {
  if (style === 'comma') return COMMA_FORMAT;
  if (style === 'semicolon') return SEMICOLON_FORMAT;
  return csvFormatForLocale(deviceLocale());
}

function describeImport(parsed: ParsedImport): string {
  if (parsed.kind === 'backup') {
    return `${pluralize(parsed.backup.products.length, 'food')} and ${pluralize(parsed.backup.entries.length, 'diary entry', 'diary entries')}`;
  }
  if (parsed.kind === 'products') return pluralize(parsed.products.length, 'food');
  return pluralize(parsed.entries.length, 'diary entry', 'diary entries');
}

export function DataPage() {
  const settings = useApp((state) => state.settings);
  const storageKind = useApp((state) => state.storageKind);
  const entries = useApp((state) => state.entries);
  const products = useApp((state) => state.products);
  const customNutrients = useApp((state) => state.customNutrients);
  const fileInput = useRef<HTMLInputElement>(null);
  const [persistent, setPersistent] = useState<boolean | undefined>(undefined);
  const [usage, setUsage] = useState<string | undefined>(undefined);
  const [lastBackup, setLastBackup] = useState<string | undefined>(() => lastBackupAt());
  const [scanStats, setScanStats] = useState<ScanStats>(() => readScanStats());
  const demoCount = entries.filter((entry) => entry.demo === true).length;
  const sampleCount = products.filter((product) => product.source === 'sample').length;

  useEffect(() => {
    let cancelled = false;
    void isStoragePersistent().then((value) => {
      if (!cancelled) setPersistent(value);
    });
    void storageUsage().then((value) => {
      if (!cancelled && value) setUsage(formatBytes(value.usedBytes));
    });
    return () => {
      cancelled = true;
    };
  }, [entries.length, products.length]);

  const exportFile = async (kind: 'backup' | 'diary' | 'foods') => {
    try {
      if (kind === 'backup') {
        const backup = buildBackup(useApp.getState().snapshot());
        const result = await saveFile(exportFileName('backup'), serializeBackup(backup), 'application/json');
        if (!result.cancelled) {
          markBackupMade();
          setLastBackup(lastBackupAt());
        }
      } else if (kind === 'diary') {
        await saveFile(exportFileName('diary'), entriesToCsv(entries, customNutrients, csvFormat(settings.csvStyle)), 'text/csv;charset=utf-8');
      } else {
        await saveFile(exportFileName('foods'), productsToCsv(products, customNutrients, csvFormat(settings.csvStyle)), 'text/csv;charset=utf-8');
      }
    } catch {
      toastError('The file could not be created.');
    }
  };

  const runImport = (parsed: ParsedImport, mode: 'merge' | 'replace') => {
    const result = useApp.getState().importData(parsed, mode);
    const parts = [];
    if (result.products > 0) parts.push(pluralize(result.products, 'food'));
    if (result.entries > 0) parts.push(pluralize(result.entries, 'diary entry', 'diary entries'));
    toast(parts.length > 0 ? `Imported ${parts.join(' and ')}` : 'Nothing new to import', { tone: 'success' });
    if (parsed.warnings.length > 0) {
      window.setTimeout(() => toast(parsed.warnings.slice(0, 2).join(' '), { duration: 7000 }), 2800);
    }
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    let parsed: ParsedImport;
    try {
      const text = await readFileText(file);
      parsed = parseImport(text, { customNutrients, carbsIncludeFiber: settings.labelRegion === 'us' });
    } catch (error) {
      toastError(error instanceof ImportError ? error.message : 'This file could not be read. Use a Chapsels backup (.json) or a CSV file.');
      return;
    }
    if (parsed.kind === 'backup') {
      actionSheet({
        title: `Backup with ${describeImport(parsed)}`,
        message: 'Add it to what is on this phone, or replace everything with the backup?',
        actions: [
          { label: 'Add to my data', run: () => runImport(parsed, 'merge') },
          {
            label: 'Replace everything',
            destructive: true,
            run: () => {
              void confirmDialog({
                title: 'Replace all data?',
                message: 'Everything on this phone is replaced by the backup. This cannot be undone.',
                confirmLabel: 'Replace',
                destructive: true,
              }).then((ok) => {
                if (ok) runImport(parsed, 'replace');
              });
            },
          },
        ],
      });
      return;
    }
    const confirmed = await confirmDialog({
      title: `Import ${describeImport(parsed)}?`,
      message: 'Matching foods are updated; nothing is deleted.',
      confirmLabel: 'Import',
    });
    if (confirmed) runImport(parsed, 'merge');
  };

  const eraseAll = async () => {
    const confirmed = await confirmDialog({
      title: 'Erase all data?',
      message: 'Your diary, foods, goals and settings are deleted from this phone. Export a backup first if you want to keep them.',
      confirmLabel: 'Erase everything',
      destructive: true,
    });
    if (!confirmed) return;
    await useApp.getState().resetEverything();
    toast('All data erased');
  };

  return (
    <Page title="Your data">
      {storageKind === 'memory' ? (
        <Banner tone="error" title="Data is not being saved">
          This browser does not allow the app to store data, so everything is lost when it closes. Private browsing can
          cause this. Export a backup before closing.
        </Banner>
      ) : null}

      <Group
        title="Storage"
        footer="Everything is stored only on this phone. Safari and the Home Screen app have separate storage; move data between them with a backup."
      >
        <Row label="Saved in" value={storageKind === 'indexeddb' ? 'App database' : storageKind === 'localstorage' ? 'Basic storage' : 'Nowhere'} />
        <Row
          label="Protected from clean-up"
          value={persistent === undefined ? '…' : persistent ? 'Yes' : 'Ask now'}
          onClick={
            persistent === false
              ? () => {
                  void requestPersistentStorage().then((granted) => {
                    setPersistent(granted);
                    if (granted) toast('Your data is now protected from automatic clean-up.', { tone: 'success' });
                    else
                      toast(
                        isStandalone()
                          ? 'The phone decides this itself. Keep making backups now and then.'
                          : 'Safari decides this itself. Adding Chapsels to the Home Screen gives the best protection.',
                      );
                  });
                }
              : undefined
          }
        />
        {usage ? <Row label="Space used" value={usage} /> : null}
        <Row label="Contents" value={`${products.length} foods, ${entries.length} entries`} />
      </Group>

      <ScanCoverage stats={scanStats} onReset={() => {
        resetScanStats();
        setScanStats(readScanStats());
      }} />

      <Group title="Export" footer="On iPhone the share sheet opens: choose Save to Files, AirDrop or Mail. CSV files open in Numbers and Excel.">
        <Row label="Full backup" sub={`Everything, as a .json file to restore later. Last backup: ${describeBackupAge(lastBackup).toLowerCase()}`} icon="export" onClick={() => void exportFile('backup')} />
        <Row label="Diary as spreadsheet" sub="Every entry with nutrients and cost (.csv)" icon="list" onClick={() => void exportFile('diary')} />
        <Row label="Foods as spreadsheet" sub="Your food list with nutrients and prices (.csv)" icon="foods" onClick={() => void exportFile('foods')} />
        <div className="row">
          <span className="row__main">
            <span className="row__label">CSV style</span>
          </span>
          <Segmented
            label="CSV style"
            value={settings.csvStyle}
            onChange={(csvStyle) => useApp.getState().updateSettings({ csvStyle })}
            options={[
              { value: 'auto', label: 'Auto' },
              { value: 'semicolon', label: '1,5 ;' },
              { value: 'comma', label: '1.5 ,' },
            ]}
          />
        </div>
      </Group>

      <Group title="Import" footer="A Chapsels backup, or a CSV with columns such as Name, Energy (kcal), Protein (g), Salt (g), Price. Dutch and English headers both work.">
        <Row label="Import a file" icon="import" onClick={() => fileInput.current?.click()} />
      </Group>
      <input
        ref={fileInput}
        type="file"
        accept=".json,.csv,.txt,application/json,text/csv,text/plain"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          void onFile(file);
        }}
      />

      <Group title="Try-out data" footer="Demo entries are marked as demo and never mixed up with your own.">
        {demoCount > 0 ? (
          <Row
            label="Remove demo data"
            sub={`${demoCount} demo entries`}
            icon="database"
            tone="danger"
            onClick={() => {
              const removed = useApp.getState().removeDemoData();
              toast(`Removed ${removed} demo entries`, { tone: 'success' });
            }}
          />
        ) : (
          <Row
            label="Load two weeks of demo data"
            icon="database"
            onClick={() => {
              const count = useApp.getState().loadDemoData();
              toast(`Loaded ${count} demo entries`, { tone: 'success' });
            }}
          />
        )}
        {sampleCount > 0 ? (
          <Row
            label="Remove the sample foods"
            sub={`${sampleCount} foods that came with the app`}
            icon="foods"
            onClick={() => {
              void confirmDialog({
                title: 'Remove the sample foods?',
                message: 'Diary entries keep their values.',
                confirmLabel: 'Remove',
                destructive: true,
              }).then((ok) => {
                if (ok) toast(`Removed ${useApp.getState().removeSampleFoods()} sample foods`);
              });
            }}
          />
        ) : (
          <Row
            label="Add the sample foods"
            icon="foods"
            onClick={() => toast(`Added ${useApp.getState().restoreSampleFoods()} sample foods`, { tone: 'success' })}
          />
        )}
      </Group>

      <Group>
        <Row label="Erase all data" icon="trash" tone="danger" plain onClick={() => void eraseAll()} />
      </Group>
    </Page>
  );
}

function ScanCoverage({ stats, onReset }: { stats: ScanStats; onReset: () => void }) {
  const lookups = stats.found + stats.incomplete + stats.notFound;
  const share = coverage(stats);
  const since = stats.since ? new Date(stats.since).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' }) : undefined;
  return (
    <Group
      title="Barcode lookups"
      footer={
        lookups === 0
          ? 'Every barcode you scan is counted here, so you can see how well Open Food Facts knows your shopping.'
          : `Counted on this phone${since ? ` since ${since}` : ''}. Add missing products with the Open Food Facts app and they are found next time.`
      }
    >
      <Row label="Found with nutrition" value={String(stats.found)} />
      <Row label="Found, nutrition missing" value={String(stats.incomplete)} />
      <Row label="Not found" value={String(stats.notFound)} />
      <Row label="Already in your foods" value={String(stats.saved)} />
      {share !== undefined ? <Row label="Open Food Facts coverage" value={`${Math.round(share * 100)}%`} /> : null}
      {lookups + stats.saved > 0 ? (
        <Row
          label="Reset counts"
          onClick={() => {
            void confirmDialog({ title: 'Reset barcode counts?', message: 'Only the counts are cleared. Your foods stay.', confirmLabel: 'Reset' }).then((ok) => {
              if (ok) onReset();
            });
          }}
        />
      ) : null}
    </Group>
  );
}
