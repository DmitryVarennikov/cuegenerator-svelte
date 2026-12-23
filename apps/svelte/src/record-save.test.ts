import { describe, expect, it, vi } from 'vitest';
import { copyCue, copyText, createSaveRecorder, type SaveAction } from './record-save';
import { buildCounterPayload, createCounterPoster, createLastPostedCue } from './save';
import type { CueState } from './types';

const input = {
  performer: 'Kreator',
  title: 'Outcast',
  fileName: 'outcast.aac',
  fileType: 'AAC',
  trackList: 'Forever\nPhobia',
  regionsList: '00:00:00\n03:23:00'
};
const cue = 'PERFORMER "Kreator"\nTITLE "Outcast"\nFILE "outcast.aac" AAC\n';
const diagnostics = { timingWarning: 'none', durationsConverted: false, timingsSource: 'timingsBox' } as const;
const cueState: CueState = { input, output: { cue, diagnostics } };
const otherCue: CueState = {
  input: { ...input, title: 'Endorama' },
  output: { cue: cue.replace('Outcast', 'Endorama') }
};

/** A recorder on fakes; `answer` is what the counter API gives each post. */
function setup(answer: () => Promise<number | undefined> = async () => 42) {
  const storage = new Map<string, string>();
  const lastPosted = createLastPostedCue(
    () =>
      ({
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => void storage.set(key, value)
      }) as unknown as Storage
  );
  let saved: CueState | undefined;
  const deps = {
    postOnce: createCounterPoster(lastPosted),
    postCounter: vi.fn((payload: ReturnType<typeof buildCounterPayload>) => (void payload, answer())),
    meta: () => ({ clientId: 'client-id', appVersion: 'abc1234' }),
    logSaved: vi.fn((action: SaveAction) => void action),
    lastSaved: () => saved,
    remember: vi.fn((state: CueState) => void (saved = state)),
    showCounter: vi.fn((counter: number | undefined) => void counter)
  };
  return { deps, record: createSaveRecorder(deps) };
}

describe('createSaveRecorder', () => {
  for (const action of ['download', 'copy'] as const) {
    it(`a ${action} logs it, remembers the cue, posts the payload with its saveSource and shows the count`, async () => {
      const { deps, record } = setup();
      await record(cueState, action);
      expect(deps.logSaved.mock.calls).toEqual([[action]]);
      expect(deps.remember.mock.calls).toEqual([[cueState]]);
      expect(deps.postCounter).toHaveBeenCalledOnce();
      // byte for byte the payload a Download always posted (the input, the cue, the meta and the diagnostics), and the
      // button that saved it last
      const body = JSON.stringify(deps.postCounter.mock.calls[0][0]);
      expect(body).toBe(JSON.stringify(buildCounterPayload(cueState, deps.meta(), action)));
      expect(body).toBe(
        JSON.stringify({ ...input, cue, clientId: 'client-id', appVersion: 'abc1234', diagnostics, saveSource: action })
      );
      expect(deps.showCounter.mock.calls).toEqual([[42]]);
    });
  }

  it('copy then download of the same cue posts it once, and remembers it once', async () => {
    const { deps, record } = setup();
    await record(cueState, 'copy');
    await record(cueState, 'download');
    expect(deps.postCounter).toHaveBeenCalledOnce();
    // deduped by the cue text alone: the one post names the first button
    expect(deps.postCounter.mock.calls[0][0].saveSource).toBe('copy');
    expect(deps.remember).toHaveBeenCalledOnce();
    expect(deps.logSaved.mock.calls).toEqual([['copy'], ['download']]);
    // the skipped post shows nothing: the store keeps the count it has
    expect(deps.showCounter.mock.calls).toEqual([[42], [undefined]]);
  });

  it('download and copy of the same cue while its post is in flight post it once (the shared guard)', async () => {
    let answer: (counter: number) => void = () => undefined;
    const { deps, record } = setup(() => new Promise(resolve => (answer = resolve)));
    const first = record(cueState, 'download');
    const second = record(cueState, 'copy');
    answer(43);
    await Promise.all([first, second]);
    expect(deps.postCounter).toHaveBeenCalledOnce();
  });

  it('a different cue is posted and remembered', async () => {
    const { deps, record } = setup();
    await record(cueState, 'copy');
    await record(otherCue, 'copy');
    expect(deps.postCounter).toHaveBeenCalledTimes(2);
    expect(deps.remember.mock.calls).toEqual([[cueState], [otherCue]]);
  });

  it('a failed post is retried by the next save of the same cue, from either button', async () => {
    let fail = true;
    const { deps, record } = setup(async () => (fail ? undefined : 44));
    await record(cueState, 'copy');
    fail = false;
    await record(cueState, 'download');
    expect(deps.postCounter).toHaveBeenCalledTimes(2);
    expect(deps.showCounter.mock.calls).toEqual([[undefined], [44]]);
  });
});

describe('copyText', () => {
  it('writes the exact text and gives true', async () => {
    const writeText = vi.fn(async (text: string) => void text);
    expect(await copyText('a\n"b"\n', () => ({ writeText }))).toBe(true);
    expect(writeText.mock.calls).toEqual([['a\n"b"\n']]);
  });

  it('gives false when the write is refused (no permission, not focused)', async () => {
    const writeText = vi.fn(async () => {
      throw new DOMException('Write permission denied.', 'NotAllowedError');
    });
    expect(await copyText('cue', () => ({ writeText }))).toBe(false);
  });

  it('gives false without the Clipboard API (an insecure context)', async () => {
    expect(await copyText('cue', () => undefined)).toBe(false);
    expect(await copyText('cue', () => ({}) as Pick<Clipboard, 'writeText'>)).toBe(false);
  });

  it('gives false where there is no navigator at all', async () => {
    vi.stubGlobal('navigator', undefined);
    try {
      expect(await copyText('cue')).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("reads the browser's clipboard by default, and gives false where there is none", async () => {
    // Node's navigator has no clipboard
    expect(await copyText('cue')).toBe(false);
    const writeText = vi.fn(async (text: string) => void text);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    try {
      expect(await copyText('cue')).toBe(true);
      expect(writeText).toHaveBeenCalledWith('cue');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('copyCue', () => {
  it('copies the exact cue, then records the copy as a save', async () => {
    const { deps, record } = setup();
    const write = vi.fn(async (text: string) => (void text, true));
    const { copied, saved } = await copyCue(cueState, record, write);
    expect(copied).toBe(true);
    await saved;
    expect(write.mock.calls).toEqual([[cue]]);
    expect(deps.logSaved.mock.calls).toEqual([['copy']]);
    expect(deps.remember.mock.calls).toEqual([[cueState]]);
    expect(deps.postCounter).toHaveBeenCalledOnce();
  });

  it('confirms the copy before the post answers', async () => {
    let answer: (counter: number) => void = () => undefined;
    const { deps, record } = setup(() => new Promise(resolve => (answer = resolve)));
    const { copied, saved } = await copyCue(cueState, record, async () => true);
    expect(copied).toBe(true);
    expect(deps.showCounter).not.toHaveBeenCalled();
    answer(43);
    await saved;
    expect(deps.showCounter.mock.calls).toEqual([[43]]);
  });

  it('a copy that failed saves nothing: no post, no event, no last cue', async () => {
    const { deps, record } = setup();
    const { copied, saved } = await copyCue(cueState, record, async () => false);
    expect(copied).toBe(false);
    await saved;
    expect(deps.logSaved).not.toHaveBeenCalled();
    expect(deps.remember).not.toHaveBeenCalled();
    expect(deps.postCounter).not.toHaveBeenCalled();
    expect(deps.showCounter).not.toHaveBeenCalled();
  });

  it('writes to the clipboard by default', async () => {
    const { deps, record } = setup();
    const writeText = vi.fn(async (text: string) => void text);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    try {
      const { copied, saved } = await copyCue(cueState, record);
      await saved;
      expect(copied).toBe(true);
      expect(writeText).toHaveBeenCalledWith(cue);
      expect(deps.postCounter).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
