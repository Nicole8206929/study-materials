import {initializeGithubLogin} from './github-login.mjs';
import {PrivateServiceClient} from './private-service-client.mjs';
import {originalEntry, originalServiceKey, originalServiceOrigin, signedOriginalURL} from './owner-original.mjs';

const status = document.getElementById('originalStatus');
const button = document.getElementById('originalAction');
const sessionKey = 'nicole-direct-session-v1';
const notify = message => { status.textContent = message; };
const params = new URLSearchParams(location.search);
const intent = params.get('intent');
function ownerToken() {
  try {
    const session = JSON.parse(localStorage.getItem(sessionKey));
    return session?.scope === 'owner' && /^[A-Za-z0-9_-]{43}$/.test(session.token) ? session.token : '';
  } catch { return ''; }
}

function action(label, run) {
  button.textContent = label;
  button.hidden = false;
  button.onclick = async () => {
    button.disabled = true;
    try { await run(); } finally { button.disabled = false; }
  };
}

async function openOriginal() {
  const client = new PrivateServiceClient({endpoint: originalServiceOrigin, token: ownerToken});
  function requestLogin() {
    notify('请使用书架主人的 GitHub 账号登录，完成后会自动返回这本书。');
    const login = initializeGithubLogin({client, entryUrl: new URL(originalEntry(intent), location.href).href, notify});
    action('使用 GitHub 登录', () => login.start({originalIntent: intent}));
  }
  if (!ownerToken()) return requestLogin();
  notify(intent === 'view' ? '正在打开完整 PDF…' : '正在准备完整 PDF 下载…');
  try {
    const ticket = await client.request('/api/originals/' + originalServiceKey + '/ticket', {method: 'POST', body: {intent}});
    const url = signedOriginalURL(ticket, intent);
    notify(intent === 'view' ? '正在打开完整 PDF…' : '已请求下载。可在浏览器的下载记录中查看进度。');
    action(intent === 'view' ? '重新打开' : '重新下载', openOriginal);
    location.replace(url);
  } catch (error) {
    if (error.status === 401 || error.status === 403) return requestLogin();
    notify(error.status === 404 ? '这份原件暂时不可用，请稍后重试。' : '暂时无法获取原件，请重试。');
    action('重试', openOriginal);
  }
}

if (params.get('book') === originalServiceKey && originalEntry(intent) && Array.from(params).length === 2 && !location.hash) {
  openOriginal();
} else {
  notify('原件链接无效，请返回书目重新打开。');
}
