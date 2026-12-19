import type { ApiRequest, CueState } from './types';

/** A save is a re-save when the cue equals the last saved one: download it again, but don't count or store it. */
export const isResave = (cueState: CueState, lastSaved: CueState | undefined): boolean =>
  lastSaved !== undefined && lastSaved.output.cue === cueState.output.cue;

export type SaveMeta = { clientId?: string; appVersion?: string };

export function buildCounterPayload(cueState: CueState, meta: SaveMeta): ApiRequest['postCounter']['payload'] {
  const { diagnostics, ...output } = cueState.output;
  return {
    ...cueState.input,
    ...output,
    ...(meta.clientId ? { clientId: meta.clientId } : {}),
    ...(meta.appVersion ? { appVersion: meta.appVersion } : {}),
    ...(diagnostics ? { diagnostics } : {})
  };
}
