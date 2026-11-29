import { experienceCandidates, croppedExperience, experienceRowRectangle } from './ocr-values.mjs';
import { todayInJapan, inclusiveDays, resolveTarget } from './calc.mjs';
const $ = id => document.getElementById(id);
const format = n => new Intl.NumberFormat('ja-JP').format(n);
let enginePromise;

function textContrastCanvas(context, width, height, color) {
  const image = context.getImageData(0, 0, width, height);
  const pixels = image.data;
  let inkCount = 0;
  for (let index = 0; index < pixels.length; index += 4) {
    const red = pixels[index];
    const green = pixels[index + 1];
    const blue = pixels[index + 2];
    const isYellow = red >= 135 && green >= 112
      && Math.min(red, green) - blue >= 62 && red >= green * 0.8;
    const isWhite = Math.min(red, green, blue) >= 182;
    const isDark = Math.max(red, green, blue) <= 105;
    const ink = color === 'white' ? isWhite : color === 'dark' ? isDark : isYellow;
    if (ink) inkCount++;
    const level = ink ? 0 : 255;
    pixels[index] = pixels[index + 1] = pixels[index + 2] = level;
  }
  if (inkCount < Math.max(150, width * height * 0.001) || inkCount > width * height * 0.75) return null;

  const contrast = document.createElement('canvas');
  contrast.width = width;
  contrast.height = height;
  contrast.getContext('2d').putImageData(image, 0, 0);
  return contrast;
}

// Estimate the local background so text of any hue can be isolated.
function localContrastCanvas(context, width, height) {
  const image = context.getImageData(0, 0, width, height);
  const pixels = image.data;
  const tile = 48;
  const counts = new Uint16Array(512);
  for (let top = 0; top < height; top += tile) {
    for (let left = 0; left < width; left += tile) {
      const bottom = Math.min(height, top + tile);
      const right = Math.min(width, left + tile);
      counts.fill(0);
      let mode = 0;
      for (let y = top; y < bottom; y += 2) {
        for (let x = left; x < right; x += 2) {
          const i = 4 * (y * width + x);
          const bin = (pixels[i] >> 5) * 64 + (pixels[i + 1] >> 5) * 8 + (pixels[i + 2] >> 5);
          counts[bin]++;
          if (counts[bin] > counts[mode]) mode = bin;
        }
      }
      const red = (mode >> 6) * 32 + 16;
      const green = ((mode >> 3) & 7) * 32 + 16;
      const blue = (mode & 7) * 32 + 16;
      for (let y = top; y < bottom; y++) {
        for (let x = left; x < right; x++) {
          const i = 4 * (y * width + x);
          const distance = Math.max(Math.abs(pixels[i] - red),
            Math.abs(pixels[i + 1] - green), Math.abs(pixels[i + 2] - blue));
          pixels[i] = pixels[i + 1] = pixels[i + 2] = distance > 50 ? 0 : 255;
        }
      }
    }
  }
  const result = document.createElement('canvas');
  result.width = width;
  result.height = height;
  result.getContext('2d').putImageData(image, 0, 0);
  return result;
}

function loadEngine() {
  if (!enginePromise) enginePromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL('./tesseract.min.js', import.meta.url).href;
    const timer = setTimeout(() => { script.remove(); reject(new Error('engine timeout')); }, 30000);
    script.onload = () => { clearTimeout(timer); resolve(window.Tesseract); };
    script.onerror = () => { clearTimeout(timer); script.remove(); reject(new Error('engine unavailable')); };
    document.head.append(script);
  }).catch(error => { enginePromise = null; throw error; });
  return enginePromise;
}
export function setupScreenshotImport(onApply) {
  let revision = 0, worker = null, objectURL = null, busy = false;
  const input = $('screenshot-file');
  const image = $('ocr-preview');
  const status = message => { $('ocr-status').textContent = message; };
  function reset() {
    revision++;
    if (worker) { worker.terminate().catch(() => {}); worker = null; }
    if (objectURL) { URL.revokeObjectURL(objectURL); objectURL = null; }
    $('ocr-preview').removeAttribute('src');
    $('ocr-review').hidden = true; $('ocr-image-area').hidden = true;
    $('ocr-candidates').replaceChildren(); $('ocr-value').value = '';
    $('ocr-record-date').value = todayInJapan(); $('ocr-record-date').max = todayInJapan();
    $('ocr-progress').hidden = true;
    $('ocr-apply').disabled = true; busy = false; input.value = '';
    $('ocr-cancel').hidden = true;
    $('screenshot-import').setAttribute('aria-busy', 'false');
  }
  $('ocr-cancel').addEventListener('click', () => { reset(); status('読み取りを取り消しました。'); });
  $('ocr-value').addEventListener('input', () => {
    const result = resolveTarget({ source: 'experience', experience: $('ocr-value').value });
    $('ocr-apply').disabled = result.experience === null;
    $('ocr-value').setAttribute('aria-invalid', String(!!result.error));
  });
  $('ocr-apply').addEventListener('click', () => {
    const result = resolveTarget({ source: 'experience', experience: $('ocr-value').value });
    if (result.experience === null || busy) return;
    const date = $('ocr-record-date').value;
    if (inclusiveDays(date,date) !== 1 || date > todayInJapan()) { status('記録日は今日以前の正しい日付を選んでください。'); return; }
    onApply(result.experience, date); reset();
    status(`現在の累計経験値に ${format(result.experience)} EXP を反映しました。`);
  });
  function imageCanvas() {
    const scale = Math.min(3, 2600 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return {canvas, context};
  }

  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    reset();
    if (!file) return;
    if (!/^image\//.test(file.type)) { status('画像ファイルを選んでください。'); return; }
    if (file.size > 20 * 1024 * 1024) { status('画像は20MB以内にしてください。'); return; }
    const ticket = revision;
    try {
      objectURL = URL.createObjectURL(file);
      image.src = objectURL;
      status('画像を準備しています…');
      await image.decode();
      if (ticket !== revision) return;
      if (image.naturalWidth * image.naturalHeight > 40000000) throw new Error('image too large');
      $('ocr-image-area').hidden = false;
      readScreenshot();
    } catch {
      if (ticket === revision) status('画像を開けませんでした。JPEG・PNGの画像を選んでください。');
    }
  });

  async function readScreenshot() {
    const ticket = ++revision;
    busy = true;
    $('screenshot-import').setAttribute('aria-busy', 'true');
    $('ocr-cancel').hidden = false;
    $('ocr-progress').hidden = false;
    $('ocr-progress').removeAttribute('value');
    let ownWorker;
    let watchdog;
    try {
      const { canvas, context } = imageCanvas();
      status('読み取り機能を準備しています。初回は少し時間がかかります…');
      const engine = await loadEngine();
      if (ticket !== revision) return;
      // Cancel an initialization or recognition that never settles, and allow a fresh retry.
      watchdog = setTimeout(() => {
        if (ticket === revision) {
          revision++;
          if (worker) worker.terminate().catch(() => {});
          worker = null;
          finishRead();
          $('ocr-review').hidden = false;
          status('読み取りに時間がかかっています。累計獲得経験値を直接入力できます。');
        }
      }, 120000);
      ownWorker = await engine.createWorker('jpn+eng', 1, {
        workerPath: new URL('./worker.min.js', import.meta.url).href, corePath: new URL('./', import.meta.url).href, langPath: new URL('./', import.meta.url).href,
        workerBlobURL: false,
        logger: message => {
          if (ticket !== revision) return;
          if (message.status === 'recognizing text') {
            const percent = Math.round(message.progress * 100);
            $('ocr-progress').value = percent; status(`累計経験値を読み取り中… ${percent}%`);
          }
        },
      });
      if (ticket !== revision) return;
      worker = ownWorker;
      const layout = { tessedit_pageseg_mode: '11', tessedit_char_whitelist: '', preserve_interword_spaces: '1' };
      let candidates = [];
      for (const color of ['yellow', null, 'adaptive', 'white', 'dark']) {
        let source = canvas;
        if (color === 'adaptive') source = localContrastCanvas(context, canvas.width, canvas.height);
        else if (color) source = textContrastCanvas(context, canvas.width, canvas.height, color);
        if (!source) continue;
        await ownWorker.setParameters(layout);
        const { data } = await ownWorker.recognize(source, {}, {text:true, blocks:true});
        if (ticket !== revision) return;
        const direct = experienceCandidates(data.text, data.blocks).filter(item => item.priority > 0);
        const rectangle = experienceRowRectangle(data.blocks, canvas.width, canvas.height);
        if (rectangle) {
          await ownWorker.setParameters({tessedit_pageseg_mode:'7', tessedit_char_whitelist:'0123456789,.'});
          const digits = await ownWorker.recognize(source, {rectangle});
          if (ticket !== revision) return;
          const value = croppedExperience(digits.data.text);
          if (value !== null) {
            candidates = [{value, priority:1}];
            break;
          }
        }
        if (direct.length && !candidates.length) candidates = direct;
        if (candidates.length === 1) break;
      }
      $('ocr-candidates').replaceChildren();
      const preferred = candidates.filter(item => item.priority > 0);
      const choices = preferred.length ? preferred : candidates;
      for (const item of choices) {
        const button = document.createElement('button'); button.type = 'button';
        button.textContent = `${format(item.value)} EXP`;
        button.addEventListener('click', () => {
          $('ocr-value').value = format(item.value); $('ocr-value').dispatchEvent(new Event('input'));
          for (const other of $('ocr-candidates').children) other.setAttribute('aria-pressed', String(other === button));
        });
        button.setAttribute('aria-pressed', 'false'); $('ocr-candidates').append(button);
      }
      $('ocr-review').hidden = false;
      // Prefill only an unambiguous reading of the experience row.
      if (preferred.length === 1) $('ocr-candidates').firstElementChild.click();
      status(choices.length ? '読み取りが終わりました。スクショと数値を確認して反映してください。' : '数値を読み取れませんでした。「累計獲得経験値」が鮮明に写った画像を選ぶか、下の欄に入力してください。');
    } catch {
      if (ticket === revision) {
        $('ocr-review').hidden = false;
        status('画像を読み取れませんでした。経験値を直接入力できます。');
      }
    } finally {
      clearTimeout(watchdog);
      if (ownWorker) await ownWorker.terminate().catch(() => {});
      if (ticket === revision) { worker = null; finishRead(); }
    }
  }

  function finishRead() {
    busy = false;
    $('ocr-progress').hidden = true;
    $('screenshot-import').setAttribute('aria-busy', 'false');
  }
}
