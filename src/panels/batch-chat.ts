import type { ApiSlot, LabSnapshot } from '../lib/types';

interface AppState {
  snapshot: LabSnapshot | null;
  slots: ApiSlot[];
}

export class BatchChatPanel {
  constructor(_el: HTMLElement, _state: AppState) {}
  refresh() {}
}
