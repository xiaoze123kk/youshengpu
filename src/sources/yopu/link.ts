export interface YopuLink { id: string; url: string; }

export function parseYopuLink(input: string): YopuLink {
  const message = '请粘贴有谱么单首曲谱的 HTTPS 分享链接';
  let url: URL;
  try { url = new URL(input.trim()); } catch { throw new Error(message); }
  if (url.protocol !== 'https:' || !['yopu.co', 'yoopu.me'].includes(url.hostname)
      || url.port || url.username || url.password) throw new Error(message);
  const match = /^\/view\/([A-Za-z0-9]{8})$/.exec(url.pathname);
  if (!match) throw new Error(message);
  return { id: match[1], url: `https://yopu.co/view/${match[1]}` };
}
