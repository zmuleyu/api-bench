import { BatchChatPanel } from './panels/batch-chat';
import { MemoryLabPanel } from './panels/memory-lab';
import { VoiceFlowPanel } from './panels/voice-flow';
import { loadConfig } from './lib/config';
import { parseSnapshot } from './lib/snapshot';
import type { ApiSlot, LabSnapshot } from './lib/types';

interface AppState {
  snapshot: LabSnapshot | null;
  slots: ApiSlot[];
}

async function init() {
  const app = document.getElementById('app')!;
  app.innerHTML = `
    <div class="tab-bar">
      <button class="tab-btn active" data-tab="batch">Batch Chat</button>
      <button class="tab-btn" data-tab="memory">Memory Lab</button>
      <button class="tab-btn" data-tab="voice">Voice Flow</button>
      <div style="flex:1"></div>
      <label style="font-size:12px;color:#71717a;align-self:center;cursor:pointer">
        Load Snapshot <input type="file" accept=".json" id="snapshot-input" style="display:none" />
      </label>
    </div>
    <div id="panel-batch" class="panel active"></div>
    <div id="panel-memory" class="panel"></div>
    <div id="panel-voice" class="panel"></div>
  `;

  const state: AppState = { snapshot: null, slots: [] };

  const config = await loadConfig();
  state.slots = config.slots;

  const batchPanel = new BatchChatPanel(document.getElementById('panel-batch')!, state);
  const memoryPanel = new MemoryLabPanel(document.getElementById('panel-memory')!, state);
  const voicePanel = new VoiceFlowPanel(document.getElementById('panel-voice')!, state);

  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
      btn.classList.add('active');
      const tab = (btn as HTMLElement).dataset['tab']!;
      document.getElementById(`panel-${tab}`)!.classList.add('active');
    });
  });

  document.getElementById('snapshot-input')!.addEventListener('change', async (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    const text = await file.text();
    try {
      state.snapshot = parseSnapshot(JSON.parse(text));
      alert(`Snapshot loaded: ${state.snapshot.character.name}`);
      batchPanel.refresh();
      memoryPanel.refresh();
      voicePanel.refresh();
    } catch (err) {
      alert(`Failed to parse snapshot: ${err}`);
    }
  });
}

init();
