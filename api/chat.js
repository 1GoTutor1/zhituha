import { verifyTelegramInitData } from './_telegram.js';
import { getServiceClient } from './_supabase.js';

const MAX_MESSAGE_LENGTH = 280;
const BLOCKED_WORDS = [
  /^пидр(?:а|у|ом|е|ы|ов|ам|ами|ах|ой|ями)?$/u,
  /^пидор(?:а|у|ом|е|ы|ов|ам|ами|ах)?$/u,
  /^пидорас(?:а|у|ом|е|ы|ов|ам|ами|ах)?$/u,
  /^пидрил(?:а|ы|е|у|ом|ами|ах)?$/u,
  /^ниггер(?:а|у|ом|е|ы|ов|ам|ами|ах)?$/u,
  /^нигер(?:а|у|ом|е|ы|ов|ам|ами|ах)?$/u,
  /^негр(?:а|у|ом|е|ы|ов|ам|ами|ах)?$/u,
  /^шлюх(?:а|и|е|у|ой|ою|ам|ами|ах)?$/u,
];

const HOMOGLYPHS = new Map(Object.entries({
  a: 'а', b: 'в', c: 'с', d: 'д', e: 'е', g: 'г', h: 'н', i: 'и', k: 'к',
  m: 'м', n: 'н', o: 'о', p: 'п', r: 'р', s: 'с', t: 'т', u: 'у',
  v: 'в', x: 'х', y: 'у', '0': 'о', '3': 'з', '4': 'ч',
}));

function normalizedWords(value) {
  return String(value || '')
    .normalize('NFKC')
    .toLocaleLowerCase('ru-RU')
    .replace(/[\u200b-\u200f\ufeff]/gu, '')
    .replace(/[a-z0-9]/gu, character => HOMOGLYPHS.get(character) || character)
    .split(/\s+/u)
    .map(word => word.replace(/[^а-яё]/gu, ''))
    .filter(Boolean);
}

function containsBlockedWord(value) {
  return normalizedWords(value).some(word => BLOCKED_WORDS.some(pattern => pattern.test(word)));
}

function chatError(res, status, error, extra = {}) {
  return res.status(status).json({ error, ...extra });
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  const { BOT_TOKEN, VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  if (!BOT_TOKEN || !VITE_SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    return chatError(res, 500, 'Чат пока не настроен');
  }

  const user = verifyTelegramInitData(req.body?.init_data, BOT_TOKEN);
  if (!user) return chatError(res, 403, 'Подтверди вход через Telegram');

  try {
    const sb = getServiceClient();
    const { data: player, error: playerError } = await sb.from('players')
      .select('id, nickname, role, is_subscribed, is_banned, chat_is_muted, chat_muted_until, chat_mute_reason')
      .eq('telegram_id', String(user.id)).maybeSingle();
    if (playerError) throw playerError;
    if (!player) return chatError(res, 404, 'Игрок не найден');
    if (player.is_banned) return chatError(res, 403, 'Аккаунт заблокирован');
    if (player.is_subscribed !== true) return chatError(res, 403, 'Сначала подпишись на канал игры');

    const muted = player.chat_is_muted === true
      && (!player.chat_muted_until || new Date(player.chat_muted_until).getTime() > Date.now());
    const muteInfo = {
      muted,
      muted_until: muted ? player.chat_muted_until : null,
      mute_reason: muted ? player.chat_mute_reason : null,
    };

    if (req.body?.action === 'admin_status') {
      if (!['admin', 'superadmin'].includes(player.role)) return chatError(res, 403, 'Недостаточно прав');
      const targetId = typeof req.body?.target_player_id === 'string' ? req.body.target_player_id : '';
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(targetId)) {
        return chatError(res, 400, 'Неверный игрок');
      }
      const { data: target, error: targetError } = await sb.from('players')
        .select('id, chat_is_muted, chat_muted_until, chat_mute_reason').eq('id', targetId).maybeSingle();
      if (targetError) throw targetError;
      if (!target) return chatError(res, 404, 'Игрок не найден');
      const targetMuted = target.chat_is_muted === true
        && (!target.chat_muted_until || new Date(target.chat_muted_until).getTime() > Date.now());
      return res.status(200).json({
        muted: targetMuted,
        muted_until: targetMuted ? target.chat_muted_until : null,
        mute_reason: targetMuted ? target.chat_mute_reason : null,
      });
    }

    if (req.body?.action === 'history') {
      const { data, error } = await sb.from('game_chat_messages')
        .select('id, nickname, body, created_at')
        .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(500);
      if (error) throw error;
      return res.status(200).json({ messages: (data || []).reverse(), ...muteInfo });
    }

    if (req.body?.action === 'send') {
      if (muted) {
        return chatError(res, 403, 'Тебе выдали мут', {
          muted_until: player.chat_muted_until,
          mute_reason: player.chat_mute_reason,
        });
      }
      const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
      if (!message) return chatError(res, 400, 'Напиши сообщение');
      if ([...message].length > MAX_MESSAGE_LENGTH) return chatError(res, 400, 'Максимум 280 символов');
      if (containsBlockedWord(message)) return chatError(res, 400, 'В сообщении есть запрещённое слово');

      const { data, error } = await sb.rpc('game_chat_send_rpc', {
        p_player_id: player.id,
        p_message: message,
      });
      if (error) throw error;
      if (data?.error) {
        const status = data.code === 'rate_limited' ? 429 : data.code === 'duplicate' ? 429 : 400;
        return chatError(res, status, data.error, { retry_after: data.retry_after || null });
      }
      return res.status(200).json({ message: data?.message || null });
    }

    return chatError(res, 400, 'Неизвестное действие чата');
  } catch (error) {
    console.error('Game chat request failed:', error?.code || '', error?.message || error);
    return chatError(res, 500, 'Не удалось выполнить запрос чата');
  }
}
