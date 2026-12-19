// TODO(part 2): replace these placeholders with `CueDiagnostics` / `TimingWarning` from `@cuegenerator-v2/core`
export type TimingWarning = 'none' | 'missing' | 'partial' | 'backwards';
export type TimingsSource = 'tracklist' | 'timingsBox' | 'none';
export type CueDiagnostics = {
  timingWarning: TimingWarning;
  durationsConverted: boolean;
  timingsSource: TimingsSource;
};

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
    };
  };
};
