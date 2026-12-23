import type { CueDiagnostics } from '@cuegenerator-v2/core';
export type { CueDiagnostics, TimingWarning } from '@cuegenerator-v2/core';

export type CueInputState = {
  performer: string;
  title: string;
  fileName: string;
  fileType: string;
  trackList: string;
  regionsList: string;
};
export type CueOutputState = { cue: string; diagnostics?: CueDiagnostics };
export type CueState = { input: CueInputState; output: CueOutputState };

export type ApiResponse = {
  getToken: { code: 200; body: { token: string } };
  getCounter: { code: 200; body: { counter: number } };
  postCounter: { code: 200; body: { counter: number } };
};
export type ApiRequest = {
  postCounter: {
    payload: {
      performer: string;
      title: string;
      fileName: string;
      cue: string;
      clientId?: string;
      appVersion?: string;
      diagnostics?: CueDiagnostics;
      /** which button saved the cue */
      saveSource: 'download' | 'copy';
    };
  };
};
