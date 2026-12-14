// The report and guide share a language preference, independent of the desktop app.
const labels = {en:'English',zh:'简体中文',ja:'日本語'};
const normalize = value => (value || '').toLowerCase().split('-')[0];
const param = normalize(new URLSearchParams(typeof location==='undefined'?'':location.search).get('lang'));
let saved;
try { saved = localStorage.getItem('frscn.timing.language'); } catch {}
const legacy = typeof document !== 'undefined' && !document.querySelector('#language');
export const lang = legacy ? 'en' : [param,saved,...(typeof navigator==='undefined'?[]:(navigator.languages || [navigator.language])).map(normalize),'en']
  .find(value => Object.hasOwn(labels,value));
export const t = (english, chinese, japanese) => lang === 'zh' ? chinese : lang === 'ja' ? japanese : english;
export const languageTag = {en:'en', zh:'zh-CN', ja:'ja'}[lang];

if (typeof document !== 'undefined') {
  document.documentElement.lang = languageTag;
  const picker = document.querySelector('#language');
  if (picker) {
    picker.value = lang;
    picker.setAttribute('aria-label',t('Language','语言','言語'));
    picker.addEventListener('change', () => {
      const next = new URL(location.href);
      next.searchParams.set('lang', picker.value);
      try { localStorage.setItem('frscn.timing.language',picker.value); } catch {}
      location.replace(next.href);
    });
  }
  for (const link of document.querySelectorAll('a[data-language]')) {
    const target = new URL(link.href);
    target.searchParams.set('lang',lang);
    link.href=target.href;
  }
  for (const node of document.querySelectorAll('[data-zh], [data-ja]')) {
    if (node.dataset[lang]) node.textContent=node.dataset[lang];
  }
  for (const node of document.querySelectorAll('[data-aria-zh]')) {
    node.setAttribute('aria-label',t(node.getAttribute('aria-label'),node.dataset.ariaZh,node.dataset.ariaJa));
  }
}
