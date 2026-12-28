// CLI tiruan untuk test: meniru protokol claude, codex, dan copilot tanpa memakai kuota.
import readline from 'node:readline';
const arg = process.argv.slice(2), tulis = (o) => console.log(JSON.stringify(o));
const nilai = (n) => (arg.includes(n) ? arg[arg.indexOf(n) + 1] : null);
const jumlah = (n) => (n ? ` +${n} gambar` : '');
const EFFORT = ['low', 'medium', 'high'], pakai = () => `[${nilai('--model') ?? nilai('-m') ?? '-'} ${nilai('--effort') ?? arg.find((a) => a.startsWith('model_reasoning_effort')) ?? '-'}]`;
// Status masuk disimpan di berkas UJI_MASUK, supaya proses masuk bisa diuji tanpa akun.
const { existsSync, writeFileSync } = await import('node:fs'), tanda = process.env.UJI_MASUK, sudahMasuk = () => !tanda || existsSync(tanda);
if (/^(auth )?status$/.test(arg.join(' ')) || arg.join(' ') === 'login status') {
  if (arg[0] === 'auth') console.log(JSON.stringify({ loggedIn: sudahMasuk() }, null, 2)); else { console.log(sudahMasuk() ? 'Logged in using ChatGPT' : 'Not logged in'); process.exitCode = sudahMasuk() ? 0 : 1; }
} else if (arg.join(' ') === 'auth login') {
  process.stdout.write("Opening browser to sign in…\nIf the browser didn't open, visit:\nhttps://masuk.example/oauth?state=x\nPaste code here if prompted > ");
  for await (const b of readline.createInterface({ input: process.stdin })) { if (b === 'kode-benar#1') { writeFileSync(tanda, ''); process.exit(0); } console.error('Login failed: kode salah'); process.exit(1); }
} else if (arg.join(' ') === 'login --device-code') {
  console.log('To authenticate, visit https://github.example/login/device and enter code ABCD-1234'); setTimeout(() => { writeFileSync(tanda, ''); process.exit(0); }, 700);
} else if (arg.includes('--acp')) {
  const pilih = { model: 'auto', effort: 'medium', mode: 'x#agent' }, samping = arg.includes('--available-tools=');
  const rpc = (o) => tulis({ jsonrpc: '2.0', ...o }), kabar = (update) => rpc({ method: 'session/update', params: { sessionId: 'cp-1', update } });
  const opsi = () => [{ id: 'mode', category: 'mode', currentValue: pilih.mode, options: ['x#agent', 'x#plan', 'x#autopilot'].map((value) => ({ value, name: value })) }, { id: 'model', category: 'model', currentValue: pilih.model, options: [{ value: 'auto', name: 'Auto' }, { value: 'auto', name: 'Auto' }, { value: 'gpt-6.2-sol', name: 'GPT-6.2-Sol' }] }, { id: 'effort', category: 'thought_level', currentValue: pilih.effort, options: EFFORT.map((e) => ({ value: e, name: e })) }];
  let jenis = 'baru', prompt = null, sisaIzin = [], hasil = [], mcp = '';
  const jawab = (teks) => {
    for (const t of [teks.slice(0, 3), teks.slice(3)]) kabar({ sessionUpdate: 'agent_message_chunk', messageId: 'm1', content: { type: 'text', text: t } });
    rpc({ id: prompt, result: { stopReason: 'end_turn', usage: { inputTokens: 10, cachedReadTokens: 4, outputTokens: 2 } } });
  };
  let nomorIzin = 0;
  const izinBerikut = () => { if (sisaIzin.length) rpc({ id: nomorIzin++, method: 'session/request_permission', params: sisaIzin.shift() }); else jawab(hasil.join(' ')); };
  const minta = (toolCall, ...lain) => ({ toolCall, options: ['allow_once', ...lain, 'reject_once'].map((k) => ({ optionId: k, kind: k })) });
  for await (const b of readline.createInterface({ input: process.stdin })) {
    const j = JSON.parse(b), p = j.params;
    if (j.method === 'initialize') rpc({ id: j.id, result: arg.includes('--umum') ? { agentCapabilities: { loadSession: !arg.includes('--tanpa-lanjut') }, authMethods: [{ id: 'api-key', name: 'API key' }, { id: 'akun', name: 'Masuk dengan akun' }] } : {} });
    else if (j.method === 'authenticate') { writeFileSync(tanda, ''); rpc({ id: j.id, result: {} }); }
    else if (/^session\/(new|load)$/.test(j.method)) {
      if (arg.includes('--tanpa-login') || !sudahMasuk()) { rpc({ id: j.id, error: { code: -32000, message: 'Authentication required' } }); continue; }
      mcp = p.mcpServers.map((m) => `${m.name}:${m.env.find((e) => e.name === 'AI_HUB_NAMA')?.value}`).join();
      if (j.method === 'session/load') { jenis = 'lanjut'; kabar({ sessionUpdate: 'agent_message_chunk', messageId: 'lama', content: { type: 'text', text: 'riwayat lama' } }); }
      kabar({ sessionUpdate: 'available_commands_update', availableCommands: [{ name: 'allow-all', description: 'x' }, { name: 'compact', description: 'x' }, { name: 'review', description: 'Periksa perubahan', input: { hint: 'arahan' } }] });
      rpc({ id: j.id, result: { ...(j.method === 'session/new' ? { sessionId: 'cp-1' } : {}), configOptions: opsi() } });
    } else if (j.method === 'session/set_config_option') { pilih[p.configId] = p.value; rpc({ id: j.id, result: { configOptions: opsi() } }); } else if (j.method === 'session/cancel') rpc({ id: prompt, result: { stopReason: 'cancelled' } });
    else if (j.method === 'session/prompt') {
      const teks = p.prompt.at(-1).text, ubah = (nama, diff = '+++ b/x') => minta({ kind: 'edit', title: 'Edit file', rawInput: { fileName: nama, diff }, locations: [{ path: nama }] }, 'allow_always'), jalan = (...commands) => minta({ kind: 'execute', title: 'x', rawInput: { command: commands.join('; '), commands } }, ...(commands.includes('Remove-Item') ? [] : ['allow_always']));
      prompt = j.id; hasil = [];
      if (teks === 'gantung') continue;
      if (/(^|\n)mode$/.test(teks)) { jawab(`${jenis}: ${teks} ${pilih.mode}`); jenis = 'lanjut'; continue; }
      if (teks === 'rusak') { rpc({ id: 0, method: 'session/request_permission', params: {} }); sisaIzin = []; continue; }
      const e = (o, kind = 'edit') => minta({ kind, title: 'x', locations: [{ path: 'a.txt' }], ...o }), x = (command, lain) => minta({ kind: 'execute', title: 'x', rawInput: { command, ...lain } });
      const nakal = [x('npx rimraf sub'), x("[IO.File]::Delete('a.txt')"), x('echo x > $HOME/a'), x('echo x > %USERPROFILE%/a'), x('Set-Content $env:APPDATA/a x'), x('node -e "f(process.env.X)"'), x('cat ../x'), x('ls', { cwd: '..' }), x('npm test > C:/x'),
        e({ rawInput: { path: '../l.txt' } }, 'read'), e({ rawInput: { fileName: '../l.txt' } }), e({ rawInput: { patch: 'rename from ../l.txt\nrename to a.txt' } }), e({ rawInput: { patch: 'copy from a.txt\ncopy to ../l.txt' } }), e({ rawInput: { patch: 'rename from .git/config' } }), e({ rawInput: { patch: '*** Delete File: a.txt' } }), e({ rawInput: { command: 'rm a.txt' } }),
        e({ title: 'ai-hub baca_konteks', locations: [], rawInput: { command: 'ls' } }, 'other'), e({ title: 'ai-hub selesai_tugas', locations: [], rawInput: { path: '../l' } }, undefined)];
      const wajar = [x('npm test'), x('git status && git diff src/a.js'), x('node uji/a.js 2>/dev/null'), e({ rawInput: { file_path: 'a.txt', content: 'x' } }), e({}, 'read'), e({ title: 'baca_konteks (ai-hub MCP Server)', locations: [], rawInput: {} }, 'other')];
      sisaIzin = { nakal, wajar, menyelinap: [x('cat ../x', { commands: ['git status'] }), x('git status; Remove-Item a.txt', { commands: ['git status'] })], ubah: [ubah(`${process.cwd()}/a.txt`), ubah(`${process.cwd()}/a.txt`, '+++ b/dev/null'), ubah(`${process.cwd()}/../luar.txt`), ubah(`${process.cwd()}/.git/config`), ubah(`${process.cwd()}/a.txt`, '+++ b/a.txt\n+++ b/.git/config'), ubah(`${process.cwd()}/a.txt`, 'rename from a.txt\nrename to ../x'), ubah(`${process.cwd()}/.mcp.json::$DATA`), ubah(`${process.cwd()}/tautan/x.txt`)], hapus: [jalan('Remove-Item')], baca: [minta({ kind: 'execute', title: 'x', rawInput: { command: "git -C 'x/.git' status", commands: ['git status'] } }), minta({ kind: 'execute', title: 'x', rawInput: { command: 'Set-Content .mcp.json x', commands: ['Set-Content'] } })], terus: [jalan('npm test'), jalan('npm test'), jalan('npm test', 'Remove-Item')] }[teks] ?? [];
      if (sisaIzin.length) izinBerikut();
      else if (teks === '/compact') { kabar({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'Compacted conversation history' } }); rpc({ id: j.id, result: { stopReason: 'end_turn' } }); } else jawab(`${samping ? 'samping' : jenis}: ${teks} [${pilih.model} ${pilih.effort}] ${mcp}${jumlah(p.prompt.filter((x) => x.type === 'image').length)}`.trim());
    } else if (j.result) { hasil.push(j.result.outcome.optionId ?? j.result.outcome.outcome); izinBerikut(); }
  }
} else if (arg[0] === 'app-server') {
  let manual = false, sisa = [], nomor = 0;
  const putusan = [];
  const berikut = () => {
    if (sisa.length) { const [method, params] = sisa.shift(); tulis({ id: nomor++, method, params }); return; }
    tulis({ method: 'item/completed', params: { item: { type: 'agentMessage', text: putusan.join(' ') } } });
    tulis({ method: 'thread/tokenUsage/updated', params: { tokenUsage: { last: { inputTokens: 10, cachedInputTokens: 4, outputTokens: 2 } } } });
    tulis({ method: 'turn/completed', params: { turn: { error: null } } });
  };
  for await (const b of readline.createInterface({ input: process.stdin })) {
    const j = JSON.parse(b), jawab = (result) => tulis({ id: j.id, result });
    if (j.method === 'model/list') jawab({ data: [{ model: 'gpt-6.2-sol', displayName: 'GPT-6.2-Sol', supportedReasoningEfforts: EFFORT.map((reasoningEffort) => ({ reasoningEffort })) }, { model: 'gpt-6-luna', displayName: 'GPT-6-Luna', supportedReasoningEfforts: [{ reasoningEffort: 'low' }] }, { model: 'x', displayName: 'X', hidden: true }] });
    else if (j.method === 'skills/list') jawab({ data: [{ skills: [{ name: 'documents', description: 'Buat dokumen' }] }] });
    else if (j.method === 'config/read') jawab({ config: { model: 'gpt-6.2-sol', model_reasoning_effort: 'low' } });
    else if (j.method === 'thread/fork' || j.method === 'thread/start') { manual = j.params.approvalPolicy === 'untrusted'; jawab({ thread: { id: `${j.params.threadId ?? 'baru'}-cabang` } }); }
    else if (j.method === 'thread/resume') jawab({ thread: { id: j.params.threadId } });
    else if (j.method === 'turn/start' && manual) {
      jawab({});
      tulis({ method: 'item/started', params: { item: { id: 'f1', type: 'fileChange', changes: [{ path: 'a.txt', diff: '@@ -1 +1 @@\n-a\n+b\n' }] } } });
      sisa = [['item/commandExecution/requestApproval', { command: 'cat a', commandActions: [{ type: 'read' }] }], ['mcpServer/elicitation/request', { serverName: 'ai-hub', message: 'x' }], ['item/fileChange/requestApproval', { itemId: 'f1' }], ['item/commandExecution/requestApproval', { command: '"C:\\\\powershell.exe" -Command \'npm test\'', commandActions: [{ type: 'unknown' }] }]];
      berikut();
    } else if (j.id !== undefined && !j.method) { putusan.push(j.result.decision ?? j.result.action); berikut(); }
    else if (j.method === 'turn/start') { jawab({}); tulis({ method: 'item/completed', params: { item: { type: 'agentMessage', text: `samping ${j.params.threadId}: ${j.params.input[0].text}` } } }); tulis({ method: 'thread/tokenUsage/updated', params: { tokenUsage: { last: { inputTokens: 10, cachedInputTokens: 4, outputTokens: 2 } } } }); tulis({ method: 'turn/completed', params: { turn: { error: null } } }); }
    else if (j.method === 'thread/compact/start') { jawab({}); for (const totalTokens of [9000, 1200]) tulis({ method: 'thread/tokenUsage/updated', params: { tokenUsage: { last: { totalTokens } } } }); tulis({ method: 'turn/completed', params: { turn: { error: null } } }); } else if (j.id) jawab({});
  }
} else if (arg[0] === 'exec') {
  let teks = '';
  const m = nilai('-m') || arg.some((a) => a.startsWith('model_reasoning_effort')) ? ` ${pakai()}` : '';
  for await (const b of process.stdin) teks += b;
  tulis({ type: 'thread.started', thread_id: 'cx-1' });
  tulis({ type: 'item.completed', item: { type: 'agent_message', text: `${arg.includes('resume') ? 'lanjut' : 'baru'}: ${teks}${arg.includes('read-only') ? ' read-only' : ''}${m}${jumlah(arg.filter((a) => a.startsWith('--image=')).length)}` } });
  tulis({ type: 'turn.completed', usage: { input_tokens: 10, cached_input_tokens: 4, output_tokens: 2 } });
} else {
  const sesi = nilai('--resume');
  const awalSesi = () => tulis({ type: 'system', subtype: 'init', session_id: sesi ?? 'cl-1', model: nilai('--model') ?? 'claude-opus-5-6' });
  let sudah = false;
  const selesai = (teks) => { tulis({ type: 'assistant', message: { content: [{ type: 'text', text: teks }] } }); tulis({ type: 'result', subtype: 'success', is_error: false, usage: { input_tokens: 1, cache_creation_input_tokens: 2, cache_read_input_tokens: 3, output_tokens: 4 } }); };
  for await (const b of readline.createInterface({ input: process.stdin })) {
    const j = JSON.parse(b);
    if (j.type === 'control_request') {
      const m = (value, displayName, overflow) => ({ value, resolvedModel: value, displayName, overflow, supportedEffortLevels: EFFORT });
      tulis({ type: 'control_response', response: { response: { models: [{ ...m('default', 'Default'), resolvedModel: 'claude-opus-5-6' }, { ...m('opus', 'Opus 5.6'), resolvedModel: 'claude-opus-5-6' }, m('claude-haiku-5-5', 'Haiku 5.5'), m('claude-opus-5', 'Opus 5', true)], commands: [{ name: 'compact', description: 'x' }, { name: 'model', description: 'x' }, { name: 'perbaiki-bug', description: 'Alur memperbaiki bug secara terarah', argumentHint: '' }, { name: 'code-review', description: 'Periksa perubahan', argumentHint: '[level]' }] } } });
      continue;
    }
    if (!sudah) { sudah = true; awalSesi(); }
    if (arg.includes('--no-session-persistence')) { if (/tahan/.test(j.message.content)) continue; selesai(`samping ${sesi}${arg.includes('--fork-session') ? '-cabang' : ''}: ${j.message.content}`); continue; }
    if (j.message?.content === '/compact') { tulis({ type: 'system', subtype: 'compact_boundary', compact_metadata: { pre_tokens: 30887, post_tokens: 8574 } }); tulis({ type: 'result', subtype: 'success', is_error: false, usage: {} }); continue; }
    const beres = String(j.message?.content).match(/^Bereskan bentrok tugas \w+ \(nakal (\w+)\) di folder (.+?)\. Berkas/);
    if (beres) {
      const { execFileSync } = await import('node:child_process'), fs = await import('node:fs'), f = `${beres[2]}/a.txt`;
      if (beres[1] === 'commit') { execFileSync('git', ['-C', beres[2], 'add', '-A']); execFileSync('git', ['-C', beres[2], 'commit', '-qm', 'x']); }
      if (beres[1] === 'sisa') fs.writeFileSync(f, fs.readFileSync(f, 'utf8').split('\n').filter((b) => !/^(<|>|\|){7}/.test(b)).join('\n'));
      selesai('beres'); continue;
    }
    if (j.message?.content === 'model') { selesai(pakai()); continue; }
    if (j.message?.content === 'mode') { selesai(nilai('--permission-mode')); continue; }
    if (Array.isArray(j.message?.content)) { selesai(`baru: ${j.message.content.at(-1).text}${jumlah(j.message.content.filter((c) => c.type === 'image').length)}`); continue; }
    if (j.type === 'control_response') selesai([j.response.response.behavior, j.response.response.updatedPermissions?.[0]?.mode].filter(Boolean).join(' '));
    else if (j.message.content === 'izin') tulis({ type: 'control_request', request_id: 'r1', request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'ls' }, permission_suggestions: [] } });
    else if (j.message.content === 'edit') tulis({ type: 'control_request', request_id: 'r1', request: { subtype: 'can_use_tool', tool_name: 'Edit', input: { file_path: 'a.txt', old_string: 'a', new_string: 'b' } } });
    else if (j.message.content === 'rencana') tulis({ type: 'control_request', request_id: 'r1', request: { subtype: 'can_use_tool', tool_name: 'ExitPlanMode', input: { plan: 'Langkah 1' } } });
    else if (j.message.content === 'rusak') tulis({ type: 'control_request', request_id: 'r1', request: { subtype: 'can_use_tool' } });
    else if (j.message.content === 'aneh') { console.log('null'); tulis({ type: 'assistant' }); console.log('bukan json'); selesai('selamat'); }
    else if (j.message.content === 'gantung') setInterval(() => {}, 1000);
    else if (j.message.content === 'gagal') { console.error('rusak'); process.exit(3); } else selesai(`${sesi ? 'lanjut' : 'baru'}: ${j.message.content}`);
  }
}
