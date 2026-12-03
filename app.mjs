import { goalDateLabel } from './calendar-data.mjs';
import { setupOverviewImage } from './overview-image.mjs?v=overview-2';
import { setupCalendar } from './calendar.mjs?v=calendar-record-date';
import { setupScreenshotImport } from './screenshot-import.mjs';
import { ZELE_MULTIPLIERS } from './rank-data.mjs';
import { METHODS, DATA_MAX_RANK, MAX_INPUT_RANK, LAST_RANK_STEP, integerInput, experienceForRank, rankForExperience, todayInJapan, inclusiveDays, dateAfterDays, experiencePerRun, runPlan, bellPlan, resolveTarget, goalProgress, bellStockPlan } from './calc.mjs';

const $ = id => document.getElementById(id);
const numberFormat = new Intl.NumberFormat('ja-JP');
const decimalFormat = new Intl.NumberFormat('ja-JP', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const format = value => value == null || !Number.isFinite(value) ? '—' : numberFormat.format(value);
const hours = value => value == null ? '—' : decimalFormat.format(value);
const STORAGE_KEY = 'monst-rank-planner.v1';
const defaults = () => ({ mode: 'rank', currentRank: '', currentExperience: '', targetRank: '', targetSource: 'rank', targetExperience: '', targetDate: dateAfterDays(todayInJapan(), 29), quest: '60000', baseExperience: '60000', learning: '1.65', luckBonus: '1.05', ability: true, zeleLuck: '99', monpass: false, runsPerHour: '70', runsPerBell: '135', ownedBells: '', settingsRevision: 'bell135-hour70', method: 'bell-175' });
let state = defaults();
let storageAvailable = true;
let hasSaved = false;
try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
  if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
    for (const key of Object.keys(state)) if (typeof saved[key] === typeof state[key]) state[key] = typeof saved[key] === 'string' ? saved[key].slice(0, 32) : saved[key];
    if (saved.settingsRevision !== 'bell135-hour70') {
      if ([60, 80].includes(integerInput(saved.runsPerHour))) state.runsPerHour = '70';
      if (integerInput(saved.runsPerBell) === 150) state.runsPerBell = '135';
      state.settingsRevision = 'bell135-hour70';
    }
    hasSaved = true;
  }
} catch { storageAvailable = false; }
const permitted = { mode: ['rank', 'experience'], targetSource: ['rank', 'experience'], quest: ['60000', 'custom'], learning: ['1.65', '1.6', '1'], luckBonus: ['1.05', '1.04', '1.03', '1.02', '1.01', '1'], zeleLuck: ZELE_MULTIPLIERS.map(item => String(item.luck)), method: METHODS.map(item => item.id) };
for (const [key, options] of Object.entries(permitted)) if (!options.includes(state[key])) state[key] = defaults()[key];

$('zele-luck').innerHTML = ZELE_MULTIPLIERS.map(item => `<option value="${item.luck}">${item.luck}</option>`).join('');
$('method-rows').innerHTML = METHODS.map(method => `<tr data-method="${method.id}"><td><label class="method-label"><input type="radio" name="method" value="${method.id}" aria-label="${method.name} ${method.detail}"><span><span class="method-title">${method.name.replace('スポット', 'スポ')}</span><span class="method-detail">${method.detail}<span class="method-factor">×${method.multiplier}</span></span></span></label></td><td><span class="method-value method-experience" data-output="experience">—</span><span class="method-time">EXP</span></td><td><span class="method-value" data-output="daily">—</span><span class="method-time" data-output="daily-time">— 時間</span></td><td><span class="method-value" data-output="total">—</span><span class="method-time" data-output="total-time">— 時間</span><span class="method-bells" data-output="bells">—</span></td></tr>`).join('');
document.querySelector('.comparison-count').firstChild.textContent = String(METHODS.length);
const bindings = {
  'current-rank': 'currentRank', 'current-experience': 'currentExperience', 'target-rank': 'targetRank', 'target-experience': 'targetExperience', 'target-date': 'targetDate',
  quest: 'quest', 'base-experience': 'baseExperience', learning: 'learning', 'luck-bonus': 'luckBonus', ability: 'ability',
  'zele-luck': 'zeleLuck', monpass: 'monpass', 'runs-per-hour': 'runsPerHour', 'runs-per-bell': 'runsPerBell', 'owned-bells': 'ownedBells',
};

function syncForm() {
  for (const [id, key] of Object.entries(bindings)) {
    const element = $(id);
    if (element.type === 'checkbox') element.checked = state[key];
    else element.value = state[key];
  }
}

function setSaveStatus() {
  $('save-status').lastElementChild.textContent = storageAvailable ? (hasSaved ? '保存済み' : '自動保存') : '保存できません';
  document.querySelector('.local-note').lastChild.textContent = storageAvailable ? '入力内容はこのブラウザに自動保存されます。' : 'このブラウザでは保存できません。入力内容は画面を閉じると失われます。';
}

function save() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); hasSaved = true; storageAvailable = true; }
  catch { storageAvailable = false; }
  setSaveStatus();
}

function getCurrent() {
  const value = integerInput(state.mode === 'rank' ? state.currentRank : state.currentExperience);
  if (value === null) return { rank: null, experience: null, error: '' };
  if (state.mode === 'rank') {
    if (!Number.isFinite(value) || value < 1 || value > MAX_INPUT_RANK) return { rank: null, experience: null, error: '現在のランクは1〜9,999の整数で入力してください。' };
    return { rank: value, experience: experienceForRank(value), error: '' };
  }
  if (!Number.isFinite(value) || value < 0) return { rank: null, experience: null, error: '累計経験値は0以上の整数で入力してください。' };
  if (value >= experienceForRank(MAX_INPUT_RANK) + LAST_RANK_STEP) return { rank: null, experience: null, error: '累計経験値は、ランク9,999までの範囲で入力してください。' };
  return { rank: rankForExperience(value), experience: value, error: '' };
}

let latest = null;
let personalCalendar = null;
function render() {
  document.querySelector('.goal-card').classList.toggle('experience-mode', state.mode === 'experience');
  $('experience-fields').hidden = state.mode !== 'experience';
  $('rank-hint').hidden = state.mode !== 'rank';
  for (const button of document.querySelectorAll('[data-mode]')) {
    const active = state.mode === button.dataset.mode;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  }
  const current = getCurrent();
  const goal = resolveTarget({ source: state.targetSource, rank: state.targetRank, experience: state.targetExperience });
  const target = goal.rank;
  const targetExperience = goal.experience;
  const validTarget = target !== null;
  const targetError = goal.error;
  if (state.targetSource === 'experience') {
    state.targetRank = target == null ? '' : String(target);
    $('target-rank').value = state.targetRank;
  } else {
    state.targetExperience = targetExperience == null ? '' : String(targetExperience);
    $('target-experience').value = targetExperience == null ? '' : format(targetExperience);
  }
  $('target-experience-hint').textContent = state.targetSource === 'experience' ? (validTarget ? `入力した累計経験値を目標に計算します（到達ランク：${format(target)}${target > DATA_MAX_RANK ? '・推定' : ''}）。` : '累計経験値を直接入力すると、その数値を目標に計算します。') : '目標ランクに連動します。累計経験値を直接入力して指定することもできます。';
  const today = todayInJapan();
  const days = inclusiveDays(today, state.targetDate);
  const dateError = days == null ? '目標日を設定してください。' : days <= 0 ? '目標日が過去になっています。今日以降の日付を選んでください。' : '';
  const required = current.experience != null && targetExperience != null ? Math.max(0, targetExperience - current.experience) : null;
  const mainError = current.error || targetError || dateError;
  $('input-error').hidden = !mainError;
  $('input-error').textContent = mainError;
  $('current-rank').setAttribute('aria-invalid', String(state.mode === 'rank' && !!current.error));
  $('current-experience').setAttribute('aria-invalid', String(state.mode === 'experience' && !!current.error));
  $('target-rank').setAttribute('aria-invalid', String(state.targetSource === 'rank' && !!targetError));
  $('target-experience').setAttribute('aria-invalid', String(state.targetSource === 'experience' && !!targetError));
  $('target-date').setAttribute('aria-invalid', String(!!dateError));
  $('target-date').min = todayInJapan();
  $('days-badge').textContent = days != null && days > 0 ? `今日を含む ${format(days)} 日` : '目標日を確認';
  for (const button of document.querySelectorAll('[data-days]')) button.classList.toggle('active', Number(button.dataset.days) === days);
  $('estimate-note').hidden = !(current.rank > DATA_MAX_RANK || (validTarget && target > DATA_MAX_RANK));
  $('derived-rank').textContent = current.rank == null ? '「その他 → ストライカー情報」の累計経験値を入力。' : `現在のランク：${format(current.rank)}${current.rank > DATA_MAX_RANK ? '（推定）' : ''} · ランク途中の経験値も反映`;
  const progress = goalProgress(current.experience, targetExperience);
  $('progress-level').textContent = progress ? String(progress.level) : '—';
  $('progress-percent').textContent = progress ? `${numberFormat.format(progress.percent)}%` : '—%';
  $('progress-meter').setAttribute('aria-valuenow', String(progress?.level ?? 1));
  $('progress-meter').setAttribute('aria-valuetext', progress ? `到達度 ${progress.level} / 10、${numberFormat.format(progress.percent)}パーセント` : '現在と目標を入力してください');
  for (const segment of $('progress-meter').children) segment.classList.toggle('filled', !!progress && Number(segment.dataset.level) <= progress.level);
  $('progress-description').textContent = progress ? '現在の累計経験値 ÷ 目標累計経験値。10%ごとに1段階、10%未満は1、達成で10。' : '現在と目標を入力すると、累計経験値の割合から表示します。';
  $('result-current').textContent = format(current.rank);
  $('result-target').textContent = format(validTarget ? target : null);
  $('required-experience').textContent = format(required);
  $('days-left').textContent = days > 0 ? `残り${format(days)}日` : '—';
  $('overview-target-date').textContent = days == null ? '' : `（${goalDateLabel(state.targetDate)}）`;
  $('overview-today').textContent = `現在の日付：${goalDateLabel(today)}`;
  $('daily-experience').textContent = format(required != null && days > 0 ? Math.ceil(required / days) : null);
  $('note-current-experience').textContent = `${format(current.experience)} EXP`;
  $('note-target-experience').textContent = `${format(targetExperience)} EXP`;
  $('result-message').textContent = required === 0 ? '目標達成済みです。次の目標を立ててみましょう。' : required != null ? (dateError || `今日を含む${format(days)}日間で、${state.targetSource === 'experience' ? '目標の累計経験値' : '目標ランク'}を目指します。`) : `現在の${state.mode === 'rank' ? 'ランク' : '累計経験値'}と目標ランクまたは目標累計経験値を入力してください。`;

  const base = state.quest === 'custom' ? integerInput(state.baseExperience) : 60000;
  const speed = integerInput(state.runsPerHour);
  const validBase = Number.isFinite(base) && base > 0 && base <= 1000000000;
  const validSpeed = Number.isFinite(speed) && speed > 0 && speed <= 9999;
  const bellCapacity = integerInput(state.runsPerBell);
  const validBellCapacity = Number.isFinite(bellCapacity) && bellCapacity > 0 && bellCapacity <= 9999;
  const settingsError = !validBase ? '基礎経験値は1〜1,000,000,000の整数で入力してください。' : !validSpeed ? '1時間の周回数は1〜9,999の整数で入力してください。' : '';
  $('settings-error').hidden = !settingsError;
  $('settings-error').textContent = settingsError;
  $('base-experience').setAttribute('aria-invalid', String(!validBase));
  $('runs-per-hour').setAttribute('aria-invalid', String(!validSpeed));
  $('custom-base-field').hidden = state.quest !== 'custom';
  $('zele-luck').disabled = !state.ability;
  const zele = ZELE_MULTIPLIERS.find(item => String(item.luck) === state.zeleLuck);
  const abilityFactor = state.ability ? zele.multiplier : '1';
  $('ability-factor').textContent = state.ability ? `${state.zeleLuck !== '99' ? '約' : ''}×${Number(abilityFactor).toFixed(state.zeleLuck === '99' ? 1 : 3)}` : 'OFF';
  $('zele-note').hidden = !state.ability || state.zeleLuck === '99';
  $('seconds-per-run').textContent = validSpeed ? `1周あたり 約${Number((3600 / speed).toFixed(1))}秒` : '時間を計算するには周回数を入力';
  const factors = [String(base), state.luckBonus, state.learning];
  const captions = ['基礎経験値', '運極ボーナス', '学びの実'];
  if (state.ability) { factors.push(abilityFactor); captions.push('経験値アビ'); }
  if (state.monpass) { factors.push('1.05'); captions.push('モンパスホスト'); }
  $('formula').textContent = validBase ? factors.map((factor, index) => index === 0 ? format(Number(factor)) : factor.length > 8 ? `約${Number(factor).toFixed(3)}` : factor).join(' × ') : '基礎経験値を設定してください';
  $('formula-caption').textContent = captions.join(' × ');

  const plans = METHODS.map(method => {
    const perRun = validBase ? experiencePerRun([...factors, method.multiplier]) : null;
    const plan = perRun ? runPlan(required, days, perRun, validSpeed ? speed : null) : { totalRuns: null, dailyRuns: null, totalHours: null, dailyHours: null };
    const bells = bellPlan(plan.totalRuns, validBellCapacity ? bellCapacity : null, method.group === 'bell');
    const row = document.querySelector(`[data-method="${method.id}"]`);
    row.classList.toggle('selected', method.id === state.method);
    row.querySelector('input').checked = method.id === state.method;
    row.querySelector('[data-output="experience"]').textContent = format(perRun);
    row.querySelector('[data-output="daily"]').textContent = plan.dailyRuns == null ? '—' : `${format(plan.dailyRuns)} 周`;
    row.querySelector('[data-output="total"]').textContent = plan.totalRuns == null ? '—' : `${format(plan.totalRuns)} 周`;
    row.querySelector('[data-output="daily-time"]').textContent = `${hours(plan.dailyHours)} 時間`;
    row.querySelector('[data-output="total-time"]').textContent = `${hours(plan.totalHours)} 時間`;
    const bellOutput = row.querySelector('[data-output="bells"]');
    bellOutput.textContent = method.group === 'bell' ? `ベル ${format(bells.bellsRequired)}個` : 'ベル不要';
    bellOutput.classList.toggle('no-bells', method.group !== 'bell');
    return { method, perRun, ...plan, ...bells };
  });
  const selected = plans.find(plan => plan.method.id === state.method);
  const methodName = `${selected.method.name} ${selected.method.detail.replace('学び ', '')}`;
  $('selected-method-name').textContent = methodName;
  $('selected-daily-runs').textContent = format(selected.dailyRuns);
  $('selected-daily-time').innerHTML = `${hours(selected.dailyHours)}<small>時間</small>`;
  $('selected-total-time').textContent = `目標まで ${hours(selected.totalHours)} 時間`;
  $('pace-message').textContent = required === 0 ? 'この目標に必要な周回はありません。' : selected.totalRuns != null ? `目標まで合計 ${format(selected.totalRuns)} 周 · 1周 ${format(selected.perRun)} EXP` : '下の表で、あなたの周回方法を選べます。';
  const usesBell = selected.method.group === 'bell';
  $('target-bells').textContent = format(selected.bellsRequired);
  $('bell-method').textContent = usesBell ? `${selected.method.name} ${selected.method.detail.replace('学び ', '')}で計算` : '選択中の周回方法ではベルを消費しません。';
  $('bell-input-error').hidden = !usesBell || validBellCapacity;
  $('bell-input-error').textContent = '1ベルでできる周回数は1〜9,999の整数で入力してください。';
  $('runs-per-bell').setAttribute('aria-invalid', String(usesBell && !validBellCapacity));
  const ownedBells = integerInput(state.ownedBells);
  const validStock = Number.isSafeInteger(ownedBells) && ownedBells >= 0 && ownedBells <= 999999;
  const stockError = ownedBells !== null && !validStock ? 'ベルの所持数は0〜999,999の整数で入力してください。' : '';
  $('bell-stock-error').hidden = !stockError;
  $('bell-stock-error').textContent = stockError;
  $('owned-bells').setAttribute('aria-invalid', String(!!stockError));
  const stockForecast = usesBell && validStock && validBellCapacity && selected.perRun
    ? bellStockPlan(current.experience, ownedBells, bellCapacity, selected.perRun) : null;
  $('bell-stock-rank').textContent = stockForecast ? `${format(stockForecast.rank)}${stockForecast.aboveLimit ? '以上' : ''}` : '—';
  $('bell-stock-rank-note').textContent = stockForecast?.aboveLimit ? '試算のランク上限' : stockForecast?.estimated ? 'ランク3,001以上は推定' : '到達ランクの目安';
  $('bell-stock-experience').textContent = `${format(stockForecast?.totalExperience)} EXP`;
  $('bell-stock-gained').textContent = `${format(stockForecast?.gainedExperience)} EXP`;
  let stockMessage = !usesBell ? '下の比較表で、ベルを使う周回方法を選んでください。'
    : stockError || (ownedBells === null ? '現在のベル所持数を入力すると、使い切ったときの到達ランクを計算します。'
    : current.experience === null ? '現在のランク、または現在の累計経験値を入力してください。'
    : !validBellCapacity ? '1ベルでできる周回数を正しく入力してください。'
    : !selected.perRun ? '周回条件を正しく入力してください。'
    : !stockForecast ? '計算できる数値の範囲を超えています。ベル所持数や周回条件を確認してください。'
    : `${format(ownedBells)}個 × ${format(bellCapacity)}周 = ${format(stockForecast.totalRuns)}周。1周 ${format(selected.perRun)} EXPで試算。`);
  if(stockForecast && required !== null && selected.bellsRequired !== null) {
    stockMessage += required === 0 ? ' 現在の目標は達成済みです。'
      : stockForecast.totalExperience >= targetExperience ? ` 所持ベルで目標に届く見込みです（余り ${format(ownedBells - selected.bellsRequired)}個）。`
      : ` 目標まではあと ${format(selected.bellsRequired - ownedBells)}個のベルが必要です。`;
  }
  $('bell-stock-message').textContent = stockMessage;
  $('copy-button').disabled = required == null || !selected.perRun || !validSpeed || (usesBell && !validBellCapacity) || dateError !== '';
  personalCalendar?.updateGoal({daily:required!=null && days>0?Math.ceil(required/days):null,target:targetExperience,rank:validTarget?target:null,days,date:days===null?null:state.targetDate});
  latest = { current, target, targetExperience, required, days, selected, progress, stockForecast, ownedBells };
}

for (const [id, key] of Object.entries(bindings)) {
  const element = $(id);
  const eventName = element.tagName === 'SELECT' || element.type === 'checkbox' ? 'change' : 'input';
  element.addEventListener(eventName, () => {
    state[key] = element.type === 'checkbox' ? element.checked : element.value;
    if (key === 'currentRank') state.currentExperience = '';
    if (key === 'targetRank') state.targetSource = 'rank';
    if (key === 'targetExperience') state.targetSource = 'experience';
    render(); save();
  });
  if (['current-rank', 'current-experience', 'target-rank', 'target-experience', 'base-experience', 'owned-bells'].includes(id)) element.addEventListener('blur', () => {
    const value = integerInput(state[key]);
    if (value != null && Number.isFinite(value)) { element.value = format(value); state[key] = element.value; save(); }
  });
}

for (const button of document.querySelectorAll('[data-mode]')) button.addEventListener('click', () => {
  if (state.mode === button.dataset.mode) return;
  const current = getCurrent();
  if (current.experience != null) {
    state.currentRank = String(current.rank);
    const retainedExperience = integerInput(state.currentExperience);
    if (state.mode !== 'rank' || retainedExperience == null || !Number.isFinite(retainedExperience) || rankForExperience(retainedExperience) !== current.rank) state.currentExperience = String(current.experience);
  }
  state.mode = button.dataset.mode;
  syncForm(); render(); save();
});
for (const button of document.querySelectorAll('[data-days]')) button.addEventListener('click', () => {
  state.targetDate = dateAfterDays(todayInJapan(), Number(button.dataset.days) - 1);
  $('target-date').value = state.targetDate;
  render(); save();
});
for (const row of document.querySelectorAll('[data-method]')) {
  row.addEventListener('click', event => {
    if (event.target.closest('label') || event.target.tagName === 'INPUT') return;
    state.method = row.dataset.method; render(); save();
  });
  row.querySelector('input').addEventListener('change', () => { state.method = row.dataset.method; render(); save(); });
}
$('demo-button').addEventListener('click', () => {
  state.mode = 'rank'; state.currentRank = '1500'; state.currentExperience = ''; state.targetRank = '2000'; state.targetSource = 'rank'; state.targetExperience = ''; state.targetDate = dateAfterDays(todayInJapan(), 29);
  syncForm(); render(); save(); showToast('サンプル：ランク1,500 → 2,000・30日間');
});
$('clear-button').addEventListener('click', () => {
  state.currentRank = ''; state.currentExperience = ''; state.targetRank = ''; state.targetSource = 'rank'; state.targetExperience = ''; state.targetDate = dateAfterDays(todayInJapan(), 29);
  syncForm(); render(); save(); showToast('ランクと経験値の入力をクリアしました');
});

let toastTimeout;
function showToast(message, error = false) {
  clearTimeout(toastTimeout);
  $('toast').textContent = message;
  $('toast').classList.toggle('error', error);
  $('toast').hidden = false;
  toastTimeout = setTimeout(() => { $('toast').hidden = true; }, 3500);
}
setupOverviewImage(showToast, todayInJapan);
$('copy-button').addEventListener('click', async () => {
  const { current, target, targetExperience, required, days, selected, progress, stockForecast, ownedBells } = latest;
  const bellSummary = selected.method.group === 'bell' ? `\n1ベル：${format(selected.runsPerBell)}周（設定値）\n目標までのベル：${format(selected.bellsRequired)}個（目安）` : '\nベル消費：0個（ベル不要）';
  const stockSummary = stockForecast ? `\n所持ベル：${format(ownedBells)}個\n使い切ったときの到達ランク：${format(stockForecast.rank)}${stockForecast.aboveLimit ? '以上（試算上限）' : stockForecast.estimated ? '（推定）' : ''}\n到達累計経験値：${format(stockForecast.totalExperience)} EXP` : '';
  const text = `モンスト ランク計画\nランク ${format(current.rank)} → ${format(target)}\n目標日：${state.targetDate}（今日を含む${days}日）\n目標累計経験値：${format(targetExperience)} EXP\n到達度：${progress.level} / 10（${numberFormat.format(progress.percent)}%）\n必要経験値：${format(required)} EXP\n周回方法：${selected.method.name} ${selected.method.detail}\n1周：${format(selected.perRun)} EXP\n1日：${format(selected.dailyRuns)}周・${hours(selected.dailyHours)}時間\n合計：${format(selected.totalRuns)}周・${hours(selected.totalHours)}時間${bellSummary}${stockSummary}${target > DATA_MAX_RANK || current.rank > DATA_MAX_RANK ? '\n※ランク3001以上は推定です。' : ''}${state.ability && state.zeleLuck !== '99' ? '\n※ゼーレの倍率は概算です。' : ''}`;
  try {
    try { await navigator.clipboard.writeText(text); }
    catch {
      const input = document.createElement('textarea');
      input.value = text; input.style.position = 'fixed'; input.style.opacity = '0';
      document.body.append(input); input.select();
      const copied = document.execCommand('copy'); input.remove();
      if (!copied) throw new Error('Clipboard unavailable');
    }
    showToast('計算結果をコピーしました');
  } catch { showToast('このブラウザではコピーできませんでした。', true); }
});
$('help-button').addEventListener('click', () => $('help-dialog').showModal());
$('close-help').addEventListener('click', () => $('help-dialog').close());
$('start-button').addEventListener('click', () => { $('help-dialog').close(); $(state.mode === 'rank' ? 'current-rank' : 'current-experience').focus(); });
$('help-dialog').addEventListener('click', event => { if (event.target === $('help-dialog')) $('help-dialog').close(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
window.addEventListener('focus', render);
$('conditions-panel').open = !window.matchMedia('(max-width: 760px)').matches;
syncForm(); render(); setSaveStatus();

personalCalendar = setupCalendar(() => getCurrent().experience);
render();
const experienceRecordMode = $('current-experience-record-mode');
const experienceRecordDate = $('current-experience-record-date');
experienceRecordMode.addEventListener('change', () => {
  $('current-experience-date-field').hidden = experienceRecordMode.value !== 'date';
  experienceRecordDate.max = todayInJapan();
  if (!experienceRecordDate.value) experienceRecordDate.value = experienceRecordDate.max;
});

$('current-experience').addEventListener('change', () => {
  if (state.mode !== 'experience') return;
  const { experience } = getCurrent();
  if (experience === null) return;
  if (experienceRecordMode.value === 'none') return;
  const today = todayInJapan();
  const date = experienceRecordMode.value === 'date' ? experienceRecordDate.value : today;
  if (inclusiveDays(date, today) === null || date > today) {
    showToast('カレンダーに記録する日付は今日以前の日付を選んでください。', true);
    return;
  }
  const recorded = personalCalendar.recordCurrentExperience(experience, date);
  if (recorded) {
    showToast(`${goalDateLabel(date)}のカレンダーに記録しました`);
  } else {
    showToast('カレンダーに記録できませんでした。カレンダーの案内を確認してください。', true);
  }
});
$('current-experience').addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.isComposing) {
    event.preventDefault();
    event.currentTarget.blur();
  }
});

setupScreenshotImport((experience, date) => {
  state.mode = 'experience';
  state.currentExperience = format(experience);
  state.currentRank = String(rankForExperience(experience));
  syncForm(); render(); save();
  const recorded = personalCalendar.recordScreenshot(experience, date);
  showToast(recorded ? '経験値を反映し、カレンダーに記録しました' : '経験値を反映しました。カレンダーの保存エラーを確認してください', !recorded);
});
