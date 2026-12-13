// Vercel Serverless Function: 텔레그램 과제제출방 자동 업로드
//
// 준비 (한 번만):
//  1) 텔레그램 @BotFather 에서 봇을 만들고 토큰을 받습니다.
//  2) Vercel > Settings > Environment Variables 에 TELEGRAM_BOT_TOKEN = <토큰> 추가 후 Redeploy.
//  3) 각 소속 텔레그램 방에 봇을 초대합니다.
//  4) 앱 관리자 화면(공유 창 ⚙️)에서 [방 찾기] → 소속마다 방을 골라 저장합니다.
//     (방 이름에 소속 이름(예: '다이나믹팀')이 들어 있으면 저장하지 않아도 자동으로 찾습니다.)
//
// 소속→방 연결표는 구글 시트 '통독_캠페인' 시트의 캠페인ID='텔레그램_설정' 행에 저장됩니다. (방 번호만, 토큰은 저장 안 함)
//
// GET  /api/telegram?action=status              → 봇 연결 상태, 소속별 연결된 방
// GET  /api/telegram?action=chats               → 봇이 들어가 있는 방 목록 (최근 24시간 안에 초대된 방)
// POST /api/telegram?action=send&dept=..&caption=..&filename=..&title=..&performer=..&part=1&parts=1
//      본문 = MP3 파일 그대로 (4MB 이하)

export const config = { maxDuration: 60 };

const DEFAULT_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbzHnO0-Yvmfr2A0ImQewLiWhvVEt1HG9pLFUEEexaBr0GwEnYRNGtNyBibvOJdRQW2lPg/exec';
const SETTINGS_KEY = '텔레그램_설정';
// 모든 소속이 같이 쓰는 기본 과제방 (소속별 방을 따로 지정하지 않으면 여기로 올라감)
const DEFAULT_CHAT = { id: process.env.TELEGRAM_DEFAULT_CHAT_ID || '-1003029572807', title: '과제제출방' };
// 과제제출방 안의 소속별 주제(Topic) 번호 — 소속을 누르면 이 주제로 올라감
const DEFAULT_TOPICS = {
  경영팀: 9,
  지벳팀: 6,
  학생팀: 4,
  중고등부: 4, // 학생팀 주제
  초등부: 4, // 학생팀 주제
  // 다이나믹팀: 주제 번호를 알려 주면 추가 (없으면 General)
};

let currentScriptUrl = '';
function scriptUrl() {
  for (const u of [process.env.GOOGLE_SCRIPT_URL, currentScriptUrl, DEFAULT_SCRIPT_URL]) {
    if (typeof u === 'string' && /^https:\/\/script\.google(usercontent)?\.com\//.test(u.trim())) return u.trim();
  }
  return DEFAULT_SCRIPT_URL;
}

function token() {
  return String(process.env.TELEGRAM_BOT_TOKEN || '').trim();
}

async function tg(method, params, formData) {
  const url = `https://api.telegram.org/bot${token()}/${method}`;
  const res = formData
    ? await fetch(url, { method: 'POST', body: formData })
    : await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params || {}),
      });
  const data = await res.json().catch(() => ({ ok: false, description: `HTTP ${res.status}` }));
  return data;
}

function decodeSettings(desc) {
  try {
    const s = String(desc || '');
    if (!s.startsWith('tg1:')) return {};
    return JSON.parse(Buffer.from(s.slice(4), 'base64').toString('utf8')) || {};
  } catch {
    return {};
  }
}

async function loadMapping() {
  try {
    const r = await fetch(scriptUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'dbList', table: '통독_캠페인', key: SETTINGS_KEY, limit: 1 }),
      redirect: 'follow',
    });
    const j = await r.json();
    const row = (j.rows || [])[0];
    return row ? decodeSettings(row['설명']) : {};
  } catch {
    return {};
  }
}

async function listChats() {
  const res = await tg('getUpdates', { limit: 100, allowed_updates: ['message', 'my_chat_member', 'channel_post'] });
  if (!res.ok) return { ok: false, message: res.description || '텔레그램 응답 오류', chats: [] };
  const map = new Map();
  for (const u of res.result || []) {
    const chat =
      (u.my_chat_member && u.my_chat_member.chat) ||
      (u.message && u.message.chat) ||
      (u.channel_post && u.channel_post.chat);
    if (!chat || chat.type === 'private') continue;
    const leftNow =
      u.my_chat_member &&
      ['left', 'kicked'].includes(u.my_chat_member.new_chat_member && u.my_chat_member.new_chat_member.status);
    if (leftNow) {
      map.delete(String(chat.id));
      continue;
    }
    map.set(String(chat.id), { id: String(chat.id), title: chat.title || String(chat.id), type: chat.type });
  }
  return { ok: true, chats: [...map.values()] };
}

async function resolveChat(dept) {
  const mapping = await loadMapping();
  const topic = (mapping[dept] && mapping[dept].threadId) || DEFAULT_TOPICS[dept] || null;
  if (mapping[dept] && mapping[dept].id) return { ...mapping[dept], threadId: topic };
  if (topic) return { ...DEFAULT_CHAT, title: `${DEFAULT_CHAT.title} › ${dept}`, threadId: topic };
  // 방 이름에 소속 이름이 들어 있으면 자동으로 사용
  const found = await listChats();
  const hit = (found.chats || []).find((c) => String(c.title).replace(/\s/g, '').includes(String(dept).replace(/\s/g, '')));
  return hit || DEFAULT_CHAT;
}

async function readBody(req) {
  if (Buffer.isBuffer(req.body)) return req.body;
  const chunks = [];
  for await (const c of req) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
  return Buffer.concat(chunks);
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();

  const q = req.query || {};
  const action = String(q.action || 'status');
  currentScriptUrl = String(q.scriptUrl || '');

  if (!token()) {
    return res.status(200).json({
      ok: false,
      configured: false,
      message: '텔레그램 봇이 아직 연결되지 않았습니다. (Vercel 환경변수 TELEGRAM_BOT_TOKEN 필요)',
    });
  }

  try {
    if (action === 'status') {
      const me = await tg('getMe');
      const mapping = await loadMapping();
      return res.status(200).json({
        ok: !!me.ok,
        configured: true,
        bot: me.ok ? { username: me.result.username, name: me.result.first_name } : null,
        mapping,
        message: me.ok ? '봇 연결됨' : me.description || '봇 토큰을 확인해 주세요.',
      });
    }

    if (action === 'chatinfo') {
      const id = String(q.id || '').trim();
      if (!/^-?\d+$/.test(id)) return res.status(400).json({ ok: false, message: '방 아이디 숫자를 넣어 주세요.' });
      const r = await tg('getChat', { chat_id: id });
      if (!r.ok) return res.status(200).json({ ok: false, message: r.description || '방을 찾지 못했습니다.' });
      const m = await tg('getChatMember', { chat_id: id, user_id: Number(token().split(':')[0]) });
      return res.status(200).json({
        ok: true,
        chat: { id: String(r.result.id), title: r.result.title || '', type: r.result.type },
        botStatus: m.ok ? m.result.status : 'unknown',
        isForum: !!r.result.is_forum,
        topics: DEFAULT_TOPICS,
        topicCheck: q.checkTopics
          ? Object.fromEntries(
              await Promise.all(
                [...new Set(Object.values(DEFAULT_TOPICS))].map(async (t) => {
                  const c = await tg('sendChatAction', { chat_id: id, message_thread_id: t, action: 'upload_voice' });
                  return [String(t), c.ok ? 'ok' : c.description];
                })
              )
            )
          : undefined,
      });
    }

    if (action === 'chats') {
      const r = await listChats();
      return res.status(200).json({ configured: true, ...r });
    }

    if (action === 'send') {
      if (req.method !== 'POST') return res.status(405).json({ ok: false, message: 'POST 로 보내 주세요.' });
      const dept = String(q.dept || '').trim();
      if (!dept) return res.status(400).json({ ok: false, message: '소속을 골라 주세요.' });
      const chat = await resolveChat(dept);
      if (!chat) {
        return res.status(200).json({
          ok: false,
          notMapped: true,
          message: `${dept} 텔레그램 방이 아직 연결되지 않았습니다. 관리자에게 방 연결을 요청해 주세요.`,
        });
      }
      const buf = await readBody(req);
      if (!buf || buf.length < 100) return res.status(400).json({ ok: false, message: '녹음 파일이 비어 있습니다.' });

      const filename = String(q.filename || '성경낭독.mp3');
      const form = new FormData();
      form.append('chat_id', chat.id);
      if (chat.threadId) form.append('message_thread_id', String(chat.threadId));
      form.append('audio', new Blob([buf], { type: 'audio/mpeg' }), filename);
      if (q.caption) form.append('caption', String(q.caption).slice(0, 1000));
      if (q.title) form.append('title', String(q.title).slice(0, 60));
      if (q.performer) form.append('performer', String(q.performer).slice(0, 60));
      const r = await tg('sendAudio', null, form);
      if (!r.ok) {
        return res.status(200).json({ ok: false, message: `텔레그램 전송 실패: ${r.description || '알 수 없는 오류'}` });
      }
      return res.status(200).json({ ok: true, chatTitle: chat.title, messageId: r.result && r.result.message_id });
    }

    return res.status(400).json({ ok: false, message: `알 수 없는 요청: ${action}` });
  } catch (e) {
    return res.status(200).json({ ok: false, message: `서버 오류: ${e && e.message ? e.message : e}` });
  }
}
