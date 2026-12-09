const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

// Compile successive closing-brace candidates instead of interpreting braces in
// strings, regular expressions, or nested callbacks as function boundaries.
function functionSource(name) {
  const start = source.search(new RegExp(`\\bfunction ${name}\\s*\\(`));
  assert.notEqual(start, -1, `Missing function ${name}`);
  for (let end = source.indexOf('}', start); end >= 0; end = source.indexOf('}', end + 1)) {
    const candidate = source.slice(start, end + 1);
    try {
      new vm.Script(`(${candidate})`);
      return candidate;
    } catch {}
  }
  throw new Error(`Could not extract function ${name}`);
}

function harness() {
  let now = 0;
  let nextId = 1;
  const timers = new Map();
  const frames = new Map();
  const nodes = new Map();
  const utterances = [];
  const players = [];
  const makeNode = () => ({
    hidden: true, textContent: '', value: '', style: {}, children: [],
    classList: { toggle() {}, add() {}, remove() {} },
    setAttribute() {}, removeAttribute() {},
    replaceChildren(...children) { this.children = children; },
    append(...children) { this.children.push(...children); },
  });
  const $ = id => {
    if (!nodes.has(id)) nodes.set(id, makeNode());
    return nodes.get(id);
  };
  function tick(ms) {
    const target = now + ms;
    let iterations = 0;
    while (true) {
      const next = [...timers.entries()].filter(([, t]) => t.at <= target)
        .sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      assert.ok(++iterations < 1000, 'Unexpected timer loop');
      const [id, timer] = next;
      now = timer.at;
      timers.delete(id);
      timer.callback();
    }
    now = target;
  }
  function frame() {
    const pending = [...frames.values()];
    frames.clear();
    pending.forEach(callback => callback(now));
  }
  class MockAudio {
    constructor() {
      this.src = ''; this.readyState = 0; this.duration = 60;
      this._currentTime = 0; this.seeking = false; this.paused = true;
      this.playCalls = 0; this.pauseCalls = 0;
      players.push(this);
    }
    setAttribute(name, value) { this[name] = value; }
    getAttribute(name) { return this[name] || null; }
    removeAttribute(name) { delete this[name]; }
    get currentTime() { return this._currentTime; }
    set currentTime(value) { this._currentTime = value; this.seeking = true; }
    load() {}
    play() {
      this.playCalls++;
      this.paused = false;
      return new Promise((resolve, reject) => { this.resolvePlay = resolve; this.rejectPlay = reject; });
    }
    pause() { this.pauseCalls++; this.paused = true; }
    emit(name) { if (name === 'seeked') this.seeking = false; this[`on${name}`]?.({ target: this }); }
  }
  const synth = {
    paused: false, speaking: false, cancelCalls: 0,
    getVoices: () => [],
    speak(utterance) { utterances.push(utterance); },
    resume() { this.paused = false; },
    cancel() { this.cancelCalls++; this.speaking = false; },
  };
  const message = 'Ho Ho Ho！願你今晚…遇見小小幸福。';
  const context = vm.createContext({
    $, console, Map, Set, Math, Number, String, Object, Array, Promise, URL,
    location: new URL('https://xieyaozhong.github.io/3D/'),
    performance: { now: () => now },
    setTimeout(callback, delay = 0) { const id = nextId++; timers.set(id, { callback, at: now + delay }); return id; },
    clearTimeout(id) { timers.delete(id); },
    requestAnimationFrame(callback) { const id = nextId++; frames.set(id, callback); return id; },
    cancelAnimationFrame(id) { frames.delete(id); },
    document: { createElement: makeNode, createTextNode: text => ({ textContent: text }) },
    Audio: MockAudio,
    SpeechSynthesisUtterance: class { constructor(text) { this.text = text; } },
    synth, voiceSupported: true, voiceList: [], voice: true, muted: false,
    speechQueue: [], activeSpeech: null, spoken: null, speechEpoch: 0,
    speechTimer: null, speechNextTimer: null, dialogueTimer: null, dialoguePriorityUntil: 0,
    recordingStop: null, recordingFrame: null, recordingGeneration: 0,
    recordedPlayer: null, recordingPacks: new Map(), localVoiceUrls: [],
    voiceCatalog: { house_01: { name: '艾琳', lines: [{ id: 'talk_1', type: '日常', text: message }] } },
    arkMode: true,
    arkReference: { house_01: { url: 'https://example.invalid/unrelated.ogg', reference: true, clips: [{ id: 'CN_042', start: 1, end: 2 }] } },
    arkCursor: {},
    cast: {}, defaultCast: { sex: 'f', slot: 0, pitch: 1, rate: 1, style: '柔和' },
    bgm: { volume: 0.62, pause() { this.paused = true; } },
    master: { gain: { value: 0.4 } }, playing: true, battle: { active: false },
  });
  // Defining unrelated top-level functions is harmless; this also includes small
  // shared caption helpers without duplicating production logic in the harness.
  const names = [...source.matchAll(/^function\s+([A-Za-z_$][\w$]*)\s*\(/gm)].map(match => match[1]);
  for (const name of new Set(names)) vm.runInContext(functionSource(name), context);
  const say = (text = message) => context.readVoice('艾琳', text, true);
  function startSpeech(utterance = utterances.at(-1)) {
    synth.speaking = true;
    utterance.onstart?.();
    return utterance;
  }
  function recording() {
    context.recordingPacks.set('house_01', {
      url: 'https://example.invalid/authorized.mp3', credit: '測試錄音',
      clips: [{ id: 'talk_1', text: message, start: 4, end: 8 }],
    });
    say();
    return players.at(-1);
  }
  return { context, $, tick, frame, frames, timers, utterances, players, synth, message, say, startSpeech, recording };
}

test('recordings require an exact transcript; IDs and unrelated reference clips cannot substitute', () => {
  const h = harness();
  const item = { name: '艾琳', message: h.message };
  assert.equal(h.context.archiveEntry(item), null);
  const pack = { url: '/voice.mp3', clips: [{ id: 'talk_1', start: 0, end: 4 }] };
  h.context.recordingPacks.set('house_01', pack);
  assert.equal(h.context.archiveEntry(item), null, 'ID-only clip must not be spoken as this transcript');
  pack.clips[0].text = '另一段原音';
  assert.equal(h.context.archiveEntry(item), null);
  pack.clips[0].text = h.message;
  assert.equal(h.context.archiveEntry(item).clip, pack.clips[0]);
  assert.equal(h.context.archiveEntry({ ...item, message: '角色臨時對話' }), null);
});

test('voice manifests reject missing transcripts and preserve exact text for matching clips', () => {
  const h = harness();
  const clip = { id: 'talk_1', start: 0, end: 4 };
  const manifest = { characters: { house_01: { file: 'voices/house-01.mp3', clips: [clip] } } };
  assert.equal(h.context.loadVoiceManifest(manifest), 0);
  assert.equal(h.context.recordingPacks.size, 0);
  clip.text = '  ';
  assert.equal(h.context.loadVoiceManifest(manifest), 0);
  clip.text = h.message;
  assert.equal(h.context.loadVoiceManifest(manifest), 1);
  const entry = h.context.archiveEntry({ name: '艾琳', message: h.message });
  assert.equal(entry.clip.text, h.message);
  assert.equal(entry.pack.url, 'https://xieyaozhong.github.io/3D/voices/house-01.mp3');
});

test('TTS speaks the displayed text exactly and captions remain visible through real playback', () => {
  const h = harness();
  h.say();
  const utterance = h.utterances.at(-1);
  assert.equal(utterance.text, h.message);
  assert.equal(h.$('words').textContent, utterance.text);
  assert.equal(h.$('libraryDialogue').hidden, true, 'Closed library must not expose a second live caption');
  h.tick(3000); // Browser voice startup can be delayed.
  h.startSpeech();
  h.tick(10000); // Exceeds the old fixed 6.5-second dialogue lifetime.
  assert.equal(h.$('dialogue').hidden, false);
  assert.equal(h.$('words').textContent, utterance.text);
  utterance.onend();
  h.tick(1199);
  assert.equal(h.$('dialogue').hidden, false);
  h.tick(2);
  assert.equal(h.$('dialogue').hidden, true);
  assert.equal(h.context.activeSpeech, null);
  assert.equal(h.context.bgm.volume, 0.62);
});

test('cancelled utterance callbacks cannot modify a newer dialogue or finish its playback', () => {
  const h = harness();
  h.say();
  const old = h.startSpeech();
  const stale = [old.onstart, old.onend, old.onerror];
  h.context.clearVoice();
  h.say('這是新的台詞。');
  h.startSpeech();
  const currentItem = h.context.activeSpeech;
  const currentEpoch = h.context.speechEpoch;
  const currentHint = h.$('voicehint').textContent;
  for (const callback of stale) callback?.({ error: 'canceled' });
  h.tick(1500);
  assert.equal(h.context.activeSpeech, currentItem);
  assert.equal(h.context.speechEpoch, currentEpoch);
  assert.equal(h.$('words').textContent, '這是新的台詞。');
  assert.equal(h.$('voicehint').textContent, currentHint);
  assert.equal(h.$('dialogue').hidden, false);
});

test('queued dialogue changes with playback and the previous caption timer cannot hide it', () => {
  const h = harness();
  h.say();
  const first = h.startSpeech();
  h.say('下一位角色接著說話。');
  assert.equal(h.utterances.length, 1);
  assert.equal(h.$('words').textContent, h.message);
  first.onend();
  h.tick(221);
  assert.equal(h.utterances.length, 2);
  const second = h.startSpeech();
  assert.equal(second.text, '下一位角色接著說話。');
  assert.equal(h.$('words').textContent, second.text);
  h.tick(1500);
  assert.equal(h.$('dialogue').hidden, false);
  assert.equal(h.context.activeSpeech.message, second.text);
});

test('TTS startup failure leaves readable text and ignores a late start event', () => {
  const h = harness();
  h.say();
  const pending = h.utterances.at(-1);
  h.tick(10001);
  assert.equal(h.context.activeSpeech, null);
  assert.equal(h.$('dialogue').hidden, false);
  assert.equal(h.$('words').textContent, h.message);
  const failureHint = h.$('voicehint').textContent;
  assert.match(failureHint, /尚未啟動/);
  pending.onstart?.();
  assert.equal(h.$('voicehint').textContent, failureHint);
  h.tick(Math.max(5000, h.message.length * 240));
  assert.equal(h.$('dialogue').hidden, true);
});

test('clear and mute stop playback, discard queued speech, and hide both caption surfaces', () => {
  const h = harness();
  h.$('voiceLibrary').hidden = false;
  h.say();
  h.startSpeech();
  h.say('排隊的台詞。');
  h.context.clearVoice();
  assert.equal(h.context.speechQueue.length, 0);
  assert.equal(h.context.activeSpeech, null);
  assert.equal(h.$('dialogue').hidden, true);
  assert.equal(h.$('libraryDialogue').hidden, true);
  assert.ok(h.synth.cancelCalls > 0);
  h.say();
  h.startSpeech();
  h.context.stopAudio();
  assert.equal(h.context.muted, true);
  assert.equal(h.$('dialogue').hidden, true);
  assert.equal(h.$('libraryDialogue').hidden, true);
});

test('voice library mirrors the active caption and playback status', () => {
  const h = harness();
  h.$('voiceLibrary').hidden = false;
  h.say();
  h.startSpeech();
  assert.equal(h.$('libraryDialogue').hidden, false);
  assert.equal(h.$('dialogue').hidden, true, 'Only the visible library caption should be announced');
  assert.equal(h.$('librarySpeaker').textContent, h.$('speaker').textContent);
  assert.equal(h.$('libraryWords').textContent, h.message);
  assert.equal(h.$('libraryVoiceHint').textContent, h.$('voicehint').textContent);
  h.context.updateVoiceHint('錄音緩衝中');
  assert.equal(h.$('voicehint').textContent, '錄音緩衝中');
  assert.equal(h.$('libraryVoiceHint').textContent, '錄音緩衝中');
});

test('ambient dialogue cannot replace the library preview even between playbacks or while muted', () => {
  const h = harness();
  h.$('voiceLibrary').hidden = false;
  h.context.showDialogue('艾琳', h.message, '試聽台詞', null);
  h.tick(28001);
  h.context.readVoice('居民', '環境對話', false);
  assert.equal(h.utterances.length, 0);
  assert.equal(h.$('libraryWords').textContent, h.message);
  h.context.conversationAt = 0;
  h.context.lore = { santa: { name: '聖誕老人' }, yeti: { name: '棉棉' } };
  h.context.record = () => {};
  h.context.twoWayTalk({ kind: 'santa' }, { kind: 'yeti' });
  assert.equal(h.utterances.length, 0);
  assert.equal(h.context.speechQueue.length, 0);
  assert.equal(h.context.conversationAt, 0);
  h.context.muted = true;
  h.context.readVoice('居民', '靜音時的環境對話', false);
  assert.equal(h.$('libraryWords').textContent, h.message);
  assert.equal(h.$('libraryVoiceHint').textContent, '試聽台詞');
});

test('recorded playback seeks before playing and stops at the clip boundary using media time', () => {
  const h = harness();
  const player = h.recording();
  assert.ok(player, 'Exact recording is selected');
  assert.equal(h.utterances.length, 0);
  h.tick(3000);
  assert.equal(h.$('dialogue').hidden, false, 'Caption survives loading');
  player.readyState = 1;
  player.emit('loadedmetadata');
  assert.equal(player.currentTime, 4);
  assert.equal(player.playCalls, 0, 'Do not play before the seek completes');
  player.emit('seeked');
  assert.equal(player.playCalls, 1);
  player.emit('playing');
  assert.equal(h.$('words').textContent, h.message);
  player.currentTime = 7.9;
  h.frame();
  assert.equal(player.paused, false);
  player.currentTime = 8.01;
  h.frame();
  assert.equal(player.paused, true, 'Boundary is enforced without waiting for timeupdate');
  assert.equal(h.context.activeSpeech, null);
  h.tick(1201);
  assert.equal(h.$('dialogue').hidden, true);
});

test('recording failure falls back to the same text and stale audio callbacks cannot interrupt it', () => {
  const h = harness();
  const player = h.recording();
  const stale = [player.onloadedmetadata, player.onseeked, player.onplaying, player.onended, player.onerror];
  player.emit('error');
  assert.equal(h.utterances.length, 1);
  assert.equal(h.utterances[0].text, h.message);
  h.startSpeech();
  const currentItem = h.context.activeSpeech;
  for (const callback of stale) callback?.();
  assert.equal(h.context.activeSpeech, currentItem);
  assert.equal(h.utterances.length, 1, 'Fallback happens only once');
  assert.equal(h.$('words').textContent, h.message);
  assert.equal(player.paused, true);
});

test('replaying recordings creates independent audio sessions and ignores cancelled callbacks', () => {
  const h = harness();
  const first = h.recording();
  const stale = [first.onloadedmetadata, first.onseeked, first.onplaying, first.onended, first.onerror];
  h.context.clearVoice();
  h.say();
  const second = h.players.at(-1);
  assert.notEqual(first, second);
  const currentItem = h.context.activeSpeech;
  const currentEpoch = h.context.speechEpoch;
  for (const callback of stale) callback?.();
  assert.equal(h.context.activeSpeech, currentItem);
  assert.equal(h.context.speechEpoch, currentEpoch);
  assert.equal(first.playCalls, 0);
  assert.equal(first.paused, true);
  second.readyState = 1;
  second.emit('loadedmetadata');
  second.emit('seeked');
  second.emit('playing');
  assert.equal(second.playCalls, 1);
  assert.equal(h.$('dialogue').hidden, false);
});

test('late rejection of a cancelled audio play promise cannot replace a newer utterance', async () => {
  const h = harness();
  const player = h.recording();
  player.readyState = 1;
  player.emit('loadedmetadata');
  player.emit('seeked');
  h.context.clearVoice();
  h.say('新對話正在朗讀。');
  h.startSpeech();
  const currentItem = h.context.activeSpeech;
  player.rejectPlay(new Error('The previous play request was interrupted'));
  await Promise.resolve();
  assert.equal(h.context.activeSpeech, currentItem);
  assert.equal(h.utterances.length, 1);
  assert.equal(h.$('words').textContent, '新對話正在朗讀。');
});

function webAudio(h, { duration = 20, failFetch = false } = {}) {
  const started = [];
  let stopped = 0;
  h.context.voiceOut.ctx = {
    state: 'running', destination: {},
    createBufferSource() {
      return { connect() {}, start(when, offset, length) { started.push([offset, length]); }, stop() { stopped++; } };
    },
    decodeAudioData(data, ok) { ok({ duration }); },
  };
  h.context.voiceOut.buffers = new Map();
  h.context.fetch = async () => {
    if (failFetch) throw new Error('offline');
    return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) };
  };
  h.context.recordingPacks.set('house_01', {
    url: 'https://xieyaozhong.github.io/3D/voices/house_01.mp3', credit: '開源語音',
    clips: [{ id: 'line_01', text: h.message, start: 4, end: 8 }],
  });
  return { started, stopped: () => stopped };
}
const settle = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };

test('an unlocked Web Audio context plays exactly the matching clip window, without system TTS', async () => {
  const h = harness();
  const audio = webAudio(h);
  h.say();
  await settle();
  assert.deepEqual(audio.started, [[4, 4]]);
  assert.equal(h.utterances.length, 0);
  assert.equal(h.players.length, 0, 'the <audio> fallback must not also start');
  assert.equal(h.$('words').textContent, h.message);
  assert.match(h.$('voicehint').textContent, /開源語音/);
  h.context.voiceOut.source.onended();
  assert.equal(h.context.activeSpeech, null);
  assert.equal(h.$('words').textContent, h.message, 'caption stays briefly after the clip ends');
});

test('stopping or replacing a Web Audio clip stops its source; a failed download falls back to TTS', async () => {
  const h = harness();
  const audio = webAudio(h);
  h.say();
  await settle();
  h.context.clearVoice();
  assert.equal(audio.stopped(), 1);
  assert.equal(h.context.voiceOut.source, null);

  const offline = harness();
  webAudio(offline, { failFetch: true });
  offline.say();
  await settle();
  assert.equal(offline.utterances.length, 1);
  assert.equal(offline.utterances[0].text, offline.message);
});

test('a clip outside the decoded audio is rejected and read by TTS instead', async () => {
  const h = harness();
  const audio = webAudio(h, { duration: 6 });
  h.say();
  await settle();
  assert.deepEqual(audio.started, []);
  assert.equal(h.utterances.length, 1);
});

function steps() {
  const ctx = vm.createContext({});
  for (const name of ['stepOf', 'stepLabel', 'routeSteps', 'routeShape']) vm.runInContext(functionSource(name), ctx);
  const stepVisitors = vm.runInContext(`(${source.match(/const stepVisitors=(\{[^}]*\});/)[1]})`, ctx);
  return { ctx, stepVisitors };
}

test('lamp steps: a route whose nine steps all differ summons all nine step visitors, from any start', () => {
  const { ctx, stepVisitors } = steps();
  const zigzag = [1, 2, 10, 3, 9, 4, 8, 5, 7, 6];
  for (let k = 0; k < 10; k++) {
    const route = zigzag.map(n => (n - 1 + k) % 10 + 1);
    const visitors = new Set(ctx.routeSteps(route).map(s => stepVisitors[s]));
    assert.equal(visitors.size, 9, `start ${route[0]}`);
    assert.equal(ctx.routeShape(route), 'perfect');
  }
  assert.equal(new Set(Object.values(stepVisitors)).size, 9);
  assert.ok(!Object.values(stepVisitors).some(k => ['fairy', 'snowman', 'santa'].includes(k)));
});

test('lamp steps: distances wrap around the ring and routes get their own blessing shape', () => {
  const { ctx } = steps();
  assert.equal(ctx.stepOf(10, 1), 1);
  assert.equal(ctx.stepOf(1, 10), 9);
  assert.equal(ctx.stepLabel(1), '往上數 1 戶');
  assert.equal(ctx.stepLabel(9), '往下數 1 戶');
  assert.equal(ctx.stepLabel(5), '正對面');
  assert.equal(ctx.routeShape([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), 'forward');
  assert.equal(ctx.routeShape([10, 9, 8, 7, 6, 5, 4, 3, 2, 1]), 'backward');
  assert.equal(ctx.routeShape([1, 4, 7, 10, 3, 6, 9, 2, 5, 8]), 'star');
  assert.equal(ctx.routeShape([1, 3, 5, 7, 9, 2, 4, 6, 8, 10]), 'cozy');
  assert.equal(ctx.routeShape([1, 2, 3]), null);
});

test('every guide line, pair scene, blessing and route opening has a recorded clip in its own voice', () => {
  const pack = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'voice_packs.json'), 'utf8')).characters;
  const constant = name => JSON.parse(source.match(new RegExp(`const ${name}=(.*);\\n`))[1]);
  const has = (id, text) => assert.ok(pack[id]?.clips.some(c => c.text === text), `${id}: ${text}`);
  const lumi = constant('lumiLines');
  for (const text of [lumi.hello, lumi.snow, lumi.tip, lumi.perfect, ...Object.values(lumi.hints)]) has('fairy', text);
  for (const scene of Object.values(constant('pairScenes'))) for (const [id, text] of scene) has(id, text);
  for (const [id, text] of Object.entries(constant('blessings'))) has(id, text);
  for (const [, santaLine] of Object.values(constant('routeInfo'))) has('santa', santaLine);
  for (const text of Object.values(constant('spiritLines'))) has('treant', text);
  for (const text of Object.values(constant('narratorLines'))) has('narrator', text);
  for (const [id, text] of Object.entries(constant('battleCries'))) has(id, text);
});

test('easter egg: only 100 tree taps in a row, without a long pause, wake the tree spirit', () => {
  let now = 0, woke = 0, drops = 0;
  const ctx = vm.createContext({
    Math, performance: { now: () => now }, streak: { n: 0, at: 0 }, battle: { active: false, ending: null, shake: 0 },
    drop: () => drops++, awakenSpirit: () => woke++, toast() {}, $: () => ({ textContent: '' }),
  });
  vm.runInContext(functionSource('treeTap'), ctx);
  for (let i = 0; i < 99; i++) { now += 300; ctx.treeTap(); }
  assert.equal(woke, 0);
  now += 5000;
  ctx.treeTap();
  assert.equal(ctx.streak.n, 1, 'a long pause restarts the count');
  for (let i = 0; i < 99; i++) { now += 300; ctx.treeTap(); }
  assert.equal(woke, 1);
  assert.equal(drops, 199);
  assert.equal(ctx.streak.n, 0);
  ctx.battle.active = true;
  ctx.treeTap();
  assert.equal(drops, 199, 'no gifts fall from the spirit during the fight');
});
