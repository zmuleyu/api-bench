import { runBench } from '../lib/llm-client';
import type { ApiSlot, BenchResult, ChatMessage } from '../lib/types';

interface AppState { snapshot: any; slots: ApiSlot[]; }

export class BatchChatPanel {
  private el: HTMLElement;
  private state: AppState;

  constructor(el: HTMLElement, state: AppState) {
    this.el = el;
    this.state = state;
    this.render();
  }

  refresh() { this.render(); }

  private render() {
    this.el.innerHTML = `
      <div class="card">
        <h3>Slots</h3>
        <div id="bc-slots" style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:8px"></div>
        <div style="display:flex;gap:8px;align-items:center">
          <input id="bc-apikey" placeholder="API Key for selected slot" style="flex:1" />
          <button class="btn-primary btn-sm" id="bc-add-key">Set Key</button>
        </div>
      </div>
      <div class="card">
        <h3>System Prompt (optional)</h3>
        <textarea id="bc-system" rows="3" placeholder="Leave empty for no system prompt"></textarea>
      </div>
      <div class="card">
        <h3>Prompts</h3>
        <textarea id="bc-prompts" rows="6" placeholder="One prompt per line, or paste JSON array"></textarea>
        <div style="display:flex;gap:8px;margin-top:8px">
          <button class="btn-primary" id="bc-run">Run All</button>
          <button class="btn-sm" id="bc-export" style="background:#27272a">Export JSON</button>
        </div>
      </div>
      <div id="bc-results" class="result-grid"></div>
    `;

    this.renderSlots();
    document.getElementById('bc-run')!.addEventListener('click', () => this.run());
    document.getElementById('bc-export')!.addEventListener('click', () => this.exportResults());
    document.getElementById('bc-add-key')!.addEventListener('click', () => this.setKey());
  }

  private _keyMap: Record<string, string> = {};
  private _results: BenchResult[] = [];

  private renderSlots() {
    const el = document.getElementById('bc-slots')!;
    if (this.state.slots.length === 0) {
      el.innerHTML = '<span style="color:#71717a;font-size:12px">No slots. Load data/config.json or a snapshot.</span>';
      return;
    }
    el.innerHTML = this.state.slots.map(s => `
      <label style="display:flex;align-items:center;gap:4px;font-size:12px">
        <input type="checkbox" data-slot="${s.id}" checked /> ${s.name}
      </label>
    `).join('');
  }

  private setKey() {
    const selected = document.querySelectorAll<HTMLInputElement>('#bc-slots input:checked');
    const key = (document.getElementById('bc-apikey') as HTMLInputElement).value.trim();
    if (!key) return;
    selected.forEach(cb => { this._keyMap[cb.dataset['slot']!] = key; });
    (document.getElementById('bc-apikey') as HTMLInputElement).value = '';
  }

  private getSelectedSlots(): ApiSlot[] {
    return this.state.slots.filter(s => {
      const cb = document.querySelector<HTMLInputElement>(`input[data-slot="${s.id}"]`);
      return cb?.checked;
    }).map(s => ({ ...s, apiKey: this._keyMap[s.id] ?? s.apiKey ?? '' }));
  }

  private parsePrompts(): string[] {
    const raw = (document.getElementById('bc-prompts') as HTMLTextAreaElement).value.trim();
    if (!raw) return [];
    try { return JSON.parse(raw) as string[]; } catch { return raw.split('\n').filter(l => l.trim()); }
  }

  private async run() {
    const slots = this.getSelectedSlots();
    const prompts = this.parsePrompts();
    const systemContent = (document.getElementById('bc-system') as HTMLTextAreaElement).value.trim();
    if (!slots.length) return alert('Select at least one slot.');
    if (!prompts.length) return alert('Enter at least one prompt.');

    this._results = [];
    const resultsEl = document.getElementById('bc-results')!;
    resultsEl.innerHTML = '<div style="color:#71717a">Running...</div>';

    for (const prompt of prompts) {
      const messages: ChatMessage[] = [];
      if (systemContent) messages.push({ role: 'system', content: systemContent });
      messages.push({ role: 'user', content: prompt });

      const row = document.createElement('div');
      row.className = 'card';
      row.innerHTML = `<div style="font-size:12px;color:#71717a;margin-bottom:8px">Prompt: ${prompt.slice(0, 80)}...</div><div class="result-grid" id="row-${prompt.slice(0,10).replace(/\W/g,'_')}"></div>`;
      resultsEl.appendChild(row);
      const rowGrid = row.querySelector('.result-grid')!;

      await Promise.all(slots.map(async slot => {
        const card = document.createElement('div');
        card.className = 'result-card';
        card.innerHTML = `<div class="meta">${slot.name} — running...</div><div class="content"></div>`;
        rowGrid.appendChild(card);
        const metaEl = card.querySelector('.meta')!;
        const contentEl = card.querySelector('.content')!;

        try {
          const { response, firstTokenMs, totalMs } = await runBench(slot, messages);
          metaEl.textContent = `${slot.name} | first: ${firstTokenMs}ms | total: ${totalMs}ms`;
          contentEl.textContent = response;
          this._results.push({ slotId: slot.id, slotName: slot.name, prompt, response, firstTokenMs, totalMs });
        } catch (err) {
          metaEl.textContent = `${slot.name} | ERROR`;
          contentEl.textContent = String(err);
          this._results.push({ slotId: slot.id, slotName: slot.name, prompt, response: '', firstTokenMs: -1, totalMs: -1, error: String(err) });
        }
      }));
    }
  }

  private exportResults() {
    const json = JSON.stringify(this._results, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `bench-results-${new Date().toISOString().slice(0,10)}.json`;
    a.click();
  }
}
