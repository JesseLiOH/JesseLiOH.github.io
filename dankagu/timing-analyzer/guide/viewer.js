import { lang, t } from '../language.js';

// Native screenshot pixels [left, top, right, bottom]. The desktop text and
// scroll position vary by language. Keep the source images free of annotations.
const shots = {
  main: {
    size: [1592,1247],
    title: t('Main window','主窗口','メイン画面'),
    alt: t('Timing Analyzer is ready to record with S D F J K L bound to the six lanes.',
      '游戏检查已通过，六轨键位为 S D F J K L，可以开始录制。',
      'ゲームの確認が完了し、6 レーンのキーに S D F J K L を割り当てた状態。'),
    box: t([28,602,424,728],[28,581,443,705],[28,602,408,727])
  },
  settings: {
    size: [1172,1127],
    title: t('Settings','设置','設定'),
    alt: t('Keyboard mode selected with a 15-second challenge countdown.',
      '设置中已选择键盘模式，挑战倒计时设为 15 秒。',
      'キーボードモードを選択し、チャレンジ開始までの時間を 15 秒に設定した画面。'),
    box: t([235,958,359,1008],[145,917,273,967],[190,958,312,1007])
  },
  timeline: {
    size: [1635,1343],
    title: t('Play timeline','演奏时间轴','プレイ結果'),
    alt: t('Six lanes of Yurikago no Uta with the player’s inputs, chart and judgement windows visible.',
      '《揺籃の唄》六轨复盘，叠加了实际按键、谱面和判定窗口。',
      '「揺籃の唄」の 6 レーンに入力、譜面、判定範囲を重ねた画面。'),
    box: t([1443,575,1557,949],[1443,490,1557,840],[1443,880,1557,1225])
  },
  overview: {
    size: [1728,1368],
    title: t('Overview','总览','概要'),
    alt: t('Timing scatter plot and histogram with 687 Perfect, 20 Brilliant, 6 Great, 2 Bad and 3 Miss.',
      '打键偏差散点图和直方图，判定为 687 Perfect、20 Brilliant、6 Great、2 Bad、3 Miss。',
      '打鍵のずれの散布図とヒストグラム。Perfect 687、Brilliant 20、Great 6、Bad 2、Miss 3。'),
    box: t([1395,267,1528,325],[1368,263,1505,321],[1404,267,1532,324])
  }
};
const suffix = {en:'en', ja:'ja', zh:'zh_cn'}[lang];
const enlarge = t('Enlarge','查看大图','拡大表示');
const fit = t('Fit to window','适应窗口','全体表示');
const actual = t('Actual size','原始大小','原寸表示');
const dialog = document.createElement('dialog');
dialog.className = 'shot-viewer';
dialog.setAttribute('aria-labelledby','shot-title');
dialog.innerHTML = `
  <div class="shot-bar">
    <strong id="shot-title"></strong>
    <button type="button" class="shot-toggle"></button>
    <a target="_blank" rel="noopener">${t('Open image','打开原图','画像を開く')} ↗</a>
    <button type="button" class="shot-close" aria-label="${t('Close','关闭','閉じる')}" autofocus>×</button>
  </div>
  <div class="shot-scroll" tabindex="0"><img alt=""></div>`;
const toggle = dialog.querySelector('.shot-toggle');
const canvas = dialog.querySelector('.shot-scroll');
const large = canvas.querySelector('img');
let focusPoint;
function zoom(full, [x,y] = focusPoint) {
  canvas.classList.toggle('is-full',full);
  toggle.textContent = full ? fit : actual;
  canvas.scrollLeft = full ? large.clientWidth * x - canvas.clientWidth / 2 : 0;
  canvas.scrollTop = full ? large.clientHeight * y - canvas.clientHeight / 2 : 0;
}
toggle.onclick = () => zoom(!canvas.classList.contains('is-full'));
large.onclick = event => {
  const r = large.getBoundingClientRect();
  zoom(!canvas.classList.contains('is-full'),[(event.clientX-r.left)/r.width,(event.clientY-r.top)/r.height]);
};
dialog.querySelector('.shot-close').onclick = () => dialog.close();
dialog.onclick = event => {
  if (event.target === dialog || event.target === canvas) dialog.close();
};
document.body.append(dialog);

for (const fig of document.querySelectorAll('figure[data-shot]')) {
  const key = fig.dataset.shot;
  const {title, alt, size:[w,h], box:[l,u,r,b]} = shots[key];
  const link = document.createElement('a');
  link.href = new URL('./' + key + '_' + suffix + '.png',import.meta.url).href;
  link.className = 'shot-link';
  link.target = '_blank';
  link.rel = 'noopener';
  const img = document.createElement('img');
  img.width = w;
  img.height = h;
  img.alt = alt;
  img.loading = key === 'main' ? 'eager' : 'lazy';
  img.decoding = 'async';
  img.onerror = () => { fig.hidden = true; };
  img.src = link.href;
  const mark = document.createElement('span');
  mark.className = 'shot-mark';
  mark.setAttribute('aria-hidden','true');
  Object.assign(mark.style,{
    left: l/w*100+'%', top: u/h*100+'%',
    width: (r-l)/w*100+'%', height: (b-u)/h*100+'%'
  });
  link.append(img,mark);
  fig.prepend(link);
  if (typeof dialog.showModal === 'function') {
    const open = () => {
      large.src = link.href;
      large.alt = alt;
      focusPoint = [(l+r)/(2*w),(u+b)/(2*h)];
      dialog.querySelector('strong').textContent = title;
      dialog.querySelector('a').href = link.href;
      dialog.showModal();
      zoom(false);
    };
    link.setAttribute('aria-haspopup','dialog');
    link.onclick = e => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      e.preventDefault();
      open();
    };
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'shot-open';
    btn.setAttribute('aria-label',enlarge+' · '+title);
    btn.setAttribute('aria-haspopup','dialog');
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="M15 15l6 6M10 6v8M6 10h8"/></svg>'+enlarge;
    btn.onclick = open;
    fig.querySelector('figcaption').append(btn);
  }
  fig.hidden = false;
}
