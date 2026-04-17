import { runBench } from '../lib/llm-client';
import { buildSystemPromptWithMemory } from '../lib/snapshot';
import type { ApiSlot, ChatMessage, LabSnapshot } from '../lib/types';
import type { MemoryProvider } from '../lib/snapshot';

interface AppState { snapshot: LabSnapshot | null; slots: ApiSlot[]; }

type ExperimentConfig = {
  label: string;
  providers: MemoryProvider[];
  tokenBudget: number;
};

const PRESETS: ExperimentConfig[] = [
  { label: 'No Injection', providers: [], tokenBudget: 0 },
  { label: 'Full Injection', providers: ['affinity', 'memo', 'favorites', 'diary'], tokenBudget: 5000 },
  { label: 'Diary Only', providers: ['diary'], tokenBudget: 3000 },
  { label: 'Memo + Affinity', providers: ['affinity', 'memo'], tokenBudget: 2000 },
];

export class MemoryLabPanel {
  private el: HTMLElement;
  private state: AppState;
  private _history: ChatMessage[] = [];

  constructor(el: HTMLElement, state: AppState) {
    this.el = el;
    this.state = state;
    this.render();
  }

  refresh() { this.render(); }

  private render() {
    this.el.innerHTML = `
      <div class="card">
        <h3>Snapshot Status</h3>
        <div id="ml-snap-status" style="font-size:12px;color:#71717a">
          ${this.state.snapshot ? `Loaded: ${this.state.snapshot.character.name}` : 'No snapshot loaded. Use "Load Snapshot" above.'}
        </div>
      </div>
      <div class="card">
        <h3>Slot & API Key</h3>
        <div style="display:flex;gap:8px">
          <select id="ml-slot" style="flex:1">${this.state.slots.map(s => `<option value="${s.id}">${s.name}</option>`).join('')}</select>
          <input id="ml-key" placeholder="API Key" style="flex:1" />
        </div>
      </div>
      <div class="card">
        <h3>Experiment Groups</h3>
        <div id="ml-presets" style="display:flex;flex-wrap:wrap;gap:6px">
          ${PRESETS.map((p, i) => `<label style="font-size:12px;display:flex;align-items:center;gap:4px"><input type="checkbox" data-preset="${i}" ${i < 2 ? 'checked' : ''} /> ${p.label}</label>`).join('')}
        </div>
        <div style="margin-top:8px;display:flex;gap:8px;align-items:center">
          <span style="font-size:12px;color:#71717a">Token budget:</span>
          <input id="ml-budget" type="number" value="5000" style="width:80px" />
        </div>
      </div>
      <div class="card">
        <h3>Prompt</h3>
        <textarea id="ml-prompt" rows="3" placeholder="Enter a prompt that tests character memory..."></textarea>
        <div style="display:flex;gap:8px;margin-top:8px">
          <button class="btn-primary" id="ml-run">Run Experiment</button>
          <button class="btn-sm" id="ml-clear" style="background:#27272a">Clear History</button>
        </div>
      </div>
      <div id="ml-results" class="result-grid"></div>
    `;

    document.getElementById('ml-run')!.addEventListener('click', () => this.run());
    document.getElementById('ml-clear')!.addEventListener('click', () => {
      this._history = [];
      document.getElementById('ml-results')!.innerHTML = '';
    });
  }

  private getSelectedSlot(): ApiSlot | null {
    const id = (document.getElementById('ml-slot') as HTMLSelectElement).value;
    const key = (document.getElementById('ml-key') as HTMLInputElement).value.trim();
    const slot = this.state.slots.find(s => s.id === id);
    if (!slot) return null;
    return { ...slot, apiKey: key || slot.apiKey };
  }

  private getSelectedPresets(): ExperimentConfig[] {
    return PRESETS.filter((_, i) => {
      const cb = document.querySelector<HTMLInputElement>(`input[data-preset="${i}"]`);
      return cb?.checked;
    });
  }

  private async run() {
    const snap = this.state.snapshot;
    if (!snap) return alert('Load a snapshot first.');
    const slot = this.getSelectedSlot();
    if (!slot) return alert('Select a slot.');
    const prompt = (document.getElementById('ml-prompt') as HTMLTextAreaElement).value.trim();
    if (!prompt) return alert('Enter a prompt.');
    const budget = parseInt((document.getElementById('ml-budget') as HTMLInputElement).value, 10) || 5000;
    const presets = this.getSelectedPresets();
    if (!presets.length) return alert('Select at least one experiment group.');

    this._history.push({ role: 'user', content: prompt });

    const resultsEl = document.getElementById('ml-results')!;
    const row = document.createElement('div');
    row.className = 'card';
    row.innerHTML = `<div style="font-size:12px;color:#71717a;margin-bottom:8px">Turn ${Math.ceil(this._history.length / 2)}: ${prompt.slice(0, 60)}</div><div class="result-grid" id="ml-row-${Date.now()}"></div>`;
    resultsEl.appendChild(row);
    const rowGrid = row.querySelector('.result-grid')!;

    await Promise.all(presets.map(async preset => {
      const systemPrompt = buildSystemPromptWithMemory(snap, preset.providers, preset.providers.length ? budget : 0);
      const messages: ChatMessage[] = [
        { role: 'system', content: systemPrompt },
        ...this._history,
      ];

      const card = document.createElement('div');
      card.className = 'result-card';
      card.innerHTML = `<div class="meta">${preset.label}</div><div class="content" style="white-space:pre-wrap"></div>`;
      rowGrid.appendChild(card);
      const contentEl = card.querySelector('.content')!;
      const metaEl = card.querySelector('.meta')!;

      try {
        const { response, firstTokenMs, totalMs } = await runBench(slot, messages);
        metaEl.textContent = `${preset.label} | first: ${firstTokenMs}ms | total: ${totalMs}ms`;
        contentEl.textContent = response;
      } catch (err) {
        contentEl.textContent = `ERROR: ${err}`;
      }
    }));
  }
}
