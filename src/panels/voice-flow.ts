import { streamViaProxy } from '../lib/llm-client';
import { buildSystemPromptWithMemory } from '../lib/snapshot';
import type { ApiSlot, ChatMessage, LabSnapshot } from '../lib/types';

interface AppState { snapshot: LabSnapshot | null; slots: ApiSlot[]; }

export class VoiceFlowPanel {
  private el: HTMLElement;
  private state: AppState;
  private _history: ChatMessage[] = [];
  private _events: { label: string; ms: number }[] = [];
  private _startMs = 0;
  private _synth = window.speechSynthesis;

  constructor(el: HTMLElement, state: AppState) {
    this.el = el;
    this.state = state;
    this.render();
  }

  refresh() { this.render(); }

  private render() {
    this.el.innerHTML = `
      <div style="display:grid;grid-template-columns:1fr 300px;gap:12px;flex:1">
        <div style="display:flex;flex-direction:column;gap:12px">
          <div class="card">
            <h3>Configuration</h3>
            <div style="display:flex;flex-direction:column;gap:8px">
              <select id="vf-slot">${this.state.slots.map(s => `<option value="${s.id}">${s.name}</option>`).join('')}</select>
              <input id="vf-key" placeholder="API Key" />
              <label style="font-size:12px;display:flex;align-items:center;gap:6px">
                <input type="checkbox" id="vf-use-snap" />
                Inject memory from snapshot (if loaded)
              </label>
              <label style="font-size:12px;display:flex;align-items:center;gap:6px">
                <input type="checkbox" id="vf-tts" checked />
                Enable TTS (Web Speech)
              </label>
            </div>
          </div>
          <div class="card" style="flex:1">
            <h3>Conversation</h3>
            <div id="vf-chat" style="min-height:200px;display:flex;flex-direction:column;gap:8px;margin-bottom:8px"></div>
            <div style="display:flex;gap:8px">
              <input id="vf-input" placeholder="Type message..." style="flex:1" />
              <button class="btn-primary" id="vf-send">Send</button>
              <button class="btn-sm" id="vf-reset" style="background:#27272a">Reset</button>
            </div>
          </div>
        </div>
        <div style="display:flex;flex-direction:column;gap:12px">
          <div class="card">
            <h3>Timeline</h3>
            <div id="vf-timeline" class="timeline" style="min-height:200px"></div>
          </div>
          <div class="card">
            <h3>Summary</h3>
            <div id="vf-summary" style="font-size:12px;color:#71717a"></div>
          </div>
        </div>
      </div>
    `;

    document.getElementById('vf-send')!.addEventListener('click', () => this.send());
    document.getElementById('vf-input')!.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); this.send(); }
    });
    document.getElementById('vf-reset')!.addEventListener('click', () => {
      this._history = [];
      this._events = [];
      document.getElementById('vf-chat')!.innerHTML = '';
      document.getElementById('vf-timeline')!.innerHTML = '';
      document.getElementById('vf-summary')!.innerHTML = '';
    });
  }

  private getSlot(): ApiSlot | null {
    const id = (document.getElementById('vf-slot') as HTMLSelectElement).value;
    const key = (document.getElementById('vf-key') as HTMLInputElement).value.trim();
    const slot = this.state.slots.find(s => s.id === id);
    if (!slot) return null;
    return { ...slot, apiKey: key || slot.apiKey };
  }

  private logEvent(label: string) {
    const ms = Date.now() - this._startMs;
    this._events.push({ label, ms });
    const el = document.getElementById('vf-timeline')!;
    const div = document.createElement('div');
    div.className = 'event';
    div.innerHTML = `<span class="time">+${ms}ms</span><span>${label}</span>`;
    el.appendChild(div);
  }

  private async speak(text: string) {
    if (!(document.getElementById('vf-tts') as HTMLInputElement).checked) return;
    return new Promise<void>(resolve => {
      const u = new SpeechSynthesisUtterance(text);
      u.onend = () => resolve();
      u.onerror = () => resolve();
      this._synth.speak(u);
    });
  }

  private async send() {
    const slot = this.getSlot();
    if (!slot) return alert('Select a slot.');
    const input = document.getElementById('vf-input') as HTMLInputElement;
    const text = input.value.trim();
    if (!text) return;
    input.value = '';

    this._startMs = Date.now();
    this._events = [];
    document.getElementById('vf-timeline')!.innerHTML = '';

    this.logEvent('User sent');

    const chatEl = document.getElementById('vf-chat')!;
    const userDiv = document.createElement('div');
    userDiv.style.cssText = 'padding:8px 10px;border-radius:6px;font-size:13px;background:#27272a;align-self:flex-end;max-width:90%;line-height:1.5';
    userDiv.textContent = text;
    chatEl.appendChild(userDiv);
    chatEl.scrollTop = chatEl.scrollHeight;

    const userMsg: ChatMessage = { role: 'user', content: text };
    this._history.push(userMsg);

    const snap = this.state.snapshot;
    const useSnap = (document.getElementById('vf-use-snap') as HTMLInputElement).checked;
    const systemContent = (snap && useSnap)
      ? buildSystemPromptWithMemory(snap, ['affinity', 'memo', 'diary'], 4000)
      : (snap ? snap.character.systemPrompt : 'You are a helpful AI companion.');

    const messages: ChatMessage[] = [
      { role: 'system', content: systemContent },
      ...this._history,
    ];

    let response = '';
    let firstTokenLogged = false;
    const card = document.createElement('div');
    card.style.cssText = 'padding:8px 10px;border-radius:6px;font-size:13px;background:#18181b;border:1px solid #27272a;line-height:1.5;white-space:pre-wrap';
    chatEl.appendChild(card);

    try {
      for await (const chunk of streamViaProxy(slot, messages)) {
        if (chunk.done) break;
        if (!firstTokenLogged) { this.logEvent('First token'); firstTokenLogged = true; }
        response += chunk.content;
        card.textContent = response;
        chatEl.scrollTop = chatEl.scrollHeight;
      }
    } catch (err) {
      card.textContent = `ERROR: ${err}`;
      this.logEvent('Error');
      return;
    }

    this.logEvent('Response complete');
    this._history.push({ role: 'assistant', content: response });

    this.logEvent('TTS start');
    await this.speak(response);
    this.logEvent('TTS end');

    const totalMs = Date.now() - this._startMs;
    const firstToken = this._events.find(e => e.label === 'First token')?.ms ?? -1;
    document.getElementById('vf-summary')!.innerHTML = `
      First token: <b style="color:#6366f1">${firstToken}ms</b><br/>
      Response complete: <b style="color:#6366f1">${this._events.find(e => e.label === 'Response complete')?.ms ?? -1}ms</b><br/>
      TTS end: <b style="color:#6366f1">${totalMs}ms</b><br/>
      Turns: ${Math.ceil(this._history.length / 2)}
    `;
  }
}
