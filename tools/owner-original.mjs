export const originalBookId = 'upload-737626449';
export const originalServiceKey = 'gtm-20261207';
export const originalServiceOrigin = 'https://nicole-private-book-upload.vibrantcloth2.chatgpt.site';

export function originalEntry(intent) {
  if (intent !== 'view' && intent !== 'download') return null;
  return `owner-original.html?book=${originalServiceKey}&intent=${intent}`;
}

export function signedOriginalURL(ticket, intent) {
  const url = new URL(ticket.url);
  const query = url.searchParams;
  if (!originalEntry(intent) || url.origin !== originalServiceOrigin || url.username || url.password ||
      url.pathname !== '/originals/' + originalServiceKey || url.hash ||
      Array.from(query).length !== 3 || query.get('intent') !== intent ||
      !Number.isSafeInteger(ticket.expires) || ticket.expires <= 0 || query.get('expires') !== String(ticket.expires) ||
      !/^[a-f0-9]{64}$/.test(query.get('signature') || '')) {
    throw new Error('无法核实这份原件的地址，请重新获取。');
  }
  return url.href;
}
