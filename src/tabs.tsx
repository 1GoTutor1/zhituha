Warning: truncated output (original token count: 61452)
Total output lines: 2596

import { useState, useEffect, useRef, useCallback } from 'react';
import { Coins, UserPlus, Briefcase, Coffee, Users, Smartphone, Phone, Car, Building, Store, Hammer, ChevronRight, Gift, Wrench, Search, ShieldAlert, Ban, Trash2, ArrowLeft, X, Backpack, Bug, AlertTriangle, Wallet, ScrollText, RefreshCw, Trophy, Palette, Settings, Volume2, VolumeX, Vibrate, Pickaxe, TreePine, Fish, Sprout, PackageCheck, CarFront, Crown, Ticket, LockKeyhole, Check, Medal, Sparkles, BookOpen } from 'lucide-react';
import { 
  getAvatar, BUILDING_PRICE,
  TAXI_REPAIR_LADA, TAXI_REPAIR_TOYOTA, DAILY_REWARDS, S, getDayModifier,
  BUTTON_BATCH_COST, SMARTPHONE_BATCH_COST, BUTTON_BATCH_SIZE, SMARTPHONE_BATCH_SIZE,
  DEFAULT_SELL_LADA, DEFAULT_SELL_TOYOTA, DEFAULT_SELL_APARTMENT, DEFAULT_SELL_PHONE,
  DEFAULT_SELL_BUTTON, DEFAULT_SELL_SMARTPHONE, BIZ_JOBS, BUSINESS_PASSIVE_TIERS, getStock,
  PLAYER_PROFESSIONS, PROFESSION_LOOT, PROFESSION_RARITIES
} from './constants';
import { Btn, Modal } from './components';
import { NumberSpinMachine } from './NumberSpinMachine';
import { AnimatedNumber } from './AnimatedNumber';
import { ItemArtwork } from './ItemArtwork';
import { ProfessionScene } from './ProfessionScene';
import { getProfileBackground, PROFILE_BACKGROUND_NAMES } from './profileBackgrounds';
import { DISTRICTS, districtForLocation, RETIRED_LOCATION_KEYS } from './districts';

const coffeeBonusMinutes = (productId: string) => productId === 'coffee_small' ? 5 : productId === 'coffee_medium' ? 7 : 9;
const bulkRestockDiscountPercent = (quantity: number) => quantity >= 500 ? 5 : quantity >= 250 ? 4 : quantity >= 100 ? 2 : 0;

const CarPlate = ({ plate, compact = false }: { plate: string; compact?: boolean }) => {
  const match = String(plate || '').toUpperCase().match(/^([\u0410-\u042fA-Z])(\d{3})([\u0410-\u042fA-Z]{2})\s*(\d{2,3})$/);
  if (!match) return <div className={'ru-license-plate' + (compact ? ' is-compact' : '')}>{plate}</div>;
  const latinMap: Record<string, string> = { '\u0410': 'A', '\u0412': 'B', '\u0415': 'E', '\u041a': 'K', '\u041c': 'M', '\u041d': 'H', '\u041e': 'O', '\u0420': 'P', '\u0421': 'C', '\u0422': 'T', '\u0423': 'Y', '\u0425': 'X' };
  const latin = (value: string) => [...value].map(letter => latinMap[letter] || letter).join('');
  const glyphPaths: Record<string, string[]> = {
    A: ['M5.5 70.5 L22 5.5 L38.5 70.5', 'M12 48 H32'], B: ['M7 5.5 V70.5', 'M7 5.5 H24 Q38 5.5 38 21.5 Q38 37.5 24 37.5 H7', 'M22 37.5 Q39 37.5 39 54 Q39 70.5 23 70.5 H7'],
    C: ['M38 11 H18 Q7 11 7 22 V54 Q7 70 19 70 H38'], E: ['M38 5.5 H7 V70.5 H38', 'M8 38 H31'], H: ['M7 5.5 V70.5', 'M38 5.5 V70.5', 'M7 38 H38'],
    K: ['M7 5.5 V70.5', 'M38 5.5 L12 37.5 L39 70.5'], M: ['M6 70.5 V5.5 L22 37.5 L38 5.5 V70.5'], O: ['M18 5.5 H28 Q38 5.5 38 16 V60 Q38 70.5 28 70.5 H18 Q7 70.5 7 60 V16 Q7 5.5 18 5.5 Z'],
    P: ['M7 70.5 V5.5 H24 Q38 5.5 38 21 V25 Q38 38 24 38 H7'], R: ['M7 70.5 V5.5 H24 Q38 5.5 38 21 V25 Q38 38 24 38 H7', 'M22 38 L39 70.5'],
    S: ['M38 9 H18 Q7 9 7 20 V28 Q7 38 18 38 H28 Q39 38 39 49 V59 Q39 70.5 28 70.5 H7'], T: ['M5.5 5.5 H39', 'M22 5.5 V70.5'], X: ['M7 5.5 L38 70.5', 'M38 5.5 L7 70.5'], Y: ['M7 5.5 L22.5 37.5 L38 5.5', 'M22.5 37.5 V70.5'],
    '0': ['M18 5.5 H28 Q38 5.5 38 16 V60 Q38 70.5 28 70.5 H18 Q7 70.5 7 60 V16 Q7 5.5 18 5.5 Z'], '1': ['M10 16 L22 5.5 V70.5', 'M9 70.5 H37'], '2': ['M7 19 Q7 5.5 19 5.5 H27 Q38 5.5 38 17 V28 L7 59 V70.5 H39'],
    '3': ['M7 5.5 H27 Q38 5.5 38 17 V28 Q38 35 29 38 Q39 41 39 50 V59 Q39 70.5 27 70.5 H7'], '4': ['M30 70.5 V5.5', 'M7 44 H39', 'M7 44 L30 5.5'], '5': ['M38 5.5 H9 V35 H27 Q39 35 39 47 V59 Q39 70.5 27 70.5 H7'],
    '6': ['M37 7 H19 Q7 7 7 19 V58 Q7 70.5 19 70.5 H27 Q39 70.5 39 59 V49 Q39 39 27 39 H7'], '7': ['M7 9 H39 L15 70.5'], '8': ['M19 37.5 C11 37.5 7 31 7 21.5 C7 11 11.5 5.5 22.5 5.5 C33 5.5 38 11 38 21.5 C38 31 33 37.5 25 37.5 C16 37.5 7 42 7 54 C7 65 12 70.5 22.5 70.5 C33 70.5 39 65 39 54 C39 42 30 37.5 19 37.5'],
    '9': ['M39 38 H18 Q7 38 7 27 V17 Q7 5.5 19 5.5 H27 Q39 5.5 39 17 V58 Q39 70.5 27 70.5 H10'], U: ['M7 5.5 V59 Q7 70.5 19 70.5 H27 Q39 70.5 39 59 V5.5'],
  };
  const glyph = (char: string, x: number, y: number, scale = 1, strokeWidth = 11) => (
    <g key={char + '-' + x + '-' + y} transform={'translate(' + x + ' ' + y + ') scale(' + scale + ')'} fill="none" stroke="#101010" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      {(glyphPaths[char] || []).map((path, index) => <path key={index} d={path} />)}
    </g>
  );
  const [firstLetter, digits, lastLetters, region] = [latin(match[1]), match[2], latin(match[3]), match[4]];
  const mainGlyphs = [glyph(firstLetter, 18, 18), ...digits.split('').map((char, index) => glyph(char, 82 + index * 48, 18)), ...lastLetters.split('').map((char, index) => glyph(char, 248 + index * 52, 18))];
  const regionScale = 58 / 77;
  const regionStep = 37;
  const regionStart = 394 + (126 - (region.length * regionStep - 3)) / 2;
  const regionGlyphs = region.split('').map((char, index) => glyph(char, regionStart + index * regionStep, 8, regionScale, 12));
  const rusGlyphs = ['R', 'U', 'S'].map((char, index) => glyph(char, 424 + index * 14, 80, 20 / 76, 11.5));
  return <svg className={'ru-license-plate' + (compact ? ' is-compact' : '')} viewBox="0 0 520 112" role="img" aria-label={'Vehicle plate ' + match[1] + ' ' + digits + ' ' + match[3] + ', region ' + region}>
    <rect x="1.75" y="1.75" width="516.5" height="108.5" rx="5" fill="#fff" stroke="#111" strokeWidth="3.5" />
    {mainGlyphs}
    <path d="M394 3.5 V108.5" stroke="#111" strokeWidth="3" />
    {regionGlyphs}
    {rusGlyphs}
    <path d="M466 82 H490 V98 H466 Z" fill="#fff" /><path d="M466 87.333 H490 V92.666 H466 Z" fill="#244b9b" /><path d="M466 92.666 H490 V98 H466 Z" fill="#d52b32" />
  </svg>;
};

const phoneNumberMultipliers = (value: string) => {
  let digits = String(value || '').replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('7')) digits = digits.slice(1);
  const prefix = digits.slice(0, 3);
  const tail = digits.slice(3);
  let prefixMultiplier = 1;
  let prefixReason = 'обычный префикс';
  if (prefix.length === 3 && /^([0-9])\1{2}$/.test(prefix)) { prefixMultiplier = 3; prefixReason = `три одинаковые цифры ${prefix}`; }
  else if (prefix.length === 3 && prefix === [...prefix].reverse().join('')) { prefixMultiplier = 2; prefixReason = `зеркальный префикс ${prefix}`; }
  else if (prefix[0] === prefix[1] || prefix[1] === prefix[2]) { prefixMultiplier = 1.5; prefixReason = `пара цифр в ${prefix}`; }

  const counts = new Map<string, number>();
  let run = 1; let maxRun = 1;
  for (let i = 0; i < tail.length; i += 1) {
    counts.set(tail[i], (counts.get(tail[i]) || 0) + 1);
    if (i > 0) { run = tail[i] === tail[i - 1] ? run + 1 : 1; maxRun = Math.max(maxRun, run); }
  }
  const maxRepeat = Math.max(0, ...counts.values());
  const pairCount = [...counts.values()].filter(count => count === 2).length;
  let bodyMultiplier = 1;
  let bodyReason = 'обычная комбинация';
  const offer = (multiplier: number, reason: string) => { if (multiplier > bodyMultiplier) { bodyMultiplier = multiplier; bodyReason = reason; } };
  if (maxRepeat === 7) offer(32, 'все семь цифр одинаковые');
  else if (maxRepeat === 6) offer(16, 'шесть одинаковых цифр');
  else if (maxRepeat === 5) offer(8, 'пять одинаковых цифр');
  else if (maxRepeat === 4) offer(4, 'четыре одинаковые цифры');
  else if (maxRepeat === 3) offer(2.5, 'три одинаковые цифры');
  else if (pairCount >= 2) offer(1.5, 'две пары цифр');
  else if (maxRepeat === 2) offer(1.2, 'одна пара цифр');
  if (maxRun >= 7) offer(10, 'семь одинаковых подряд');
  else if (maxRun >= 6) offer(6, 'шесть одинаковых подряд');
  else if (maxRun >= 5) offer(3, 'пять одинаковых подряд');
  else if (maxRun >= 4) offer(2, 'четыре одинаковых подряд');
  if (tail.length === 7 && tail === [...tail].reverse().join('')) offer(8, 'палиндром из семи цифр');
  if (tail.length === 7 && tail[0] === tail[2] && tail[0] === tail[4] && tail[0] === tail[6] && tail[1] === tail[3] && tail[1] === tail[5]) offer(7, 'чередующийся рисунок цифр');
  const lastFour = tail.slice(-4);
  if (lastFour === '7777') offer(10, 'последние четыре цифры — 7777');
  else if (['0000', '8888', '9999'].includes(lastFour)) offer(8, `последние четыре цифры — ${lastFour}`);
  else if (['1234','2345','3456','4567','5678','6789','9876','8765','7654','6543','5432','4321'].includes(lastFour)) offer(5, `последние цифры идут подряд: ${lastFour}`);
  else if (['1212','3434','5656','7878','9090'].includes(lastFour)) offer(4, `повторяющаяся пара ${lastFour}`);
  return { prefixMultiplier, prefixReason, bodyMultiplier, bodyReason, totalMultiplier: prefixMultiplier * bodyMultiplier };
};

const CAR_PLATE_RECOGNIZED_SERIES: Record<string, { multiplier: number; reason: string }> = {
  'ААА': { multiplier: 8, reason: 'знаковая серия ААА' },
  'АМР': { multiplier: 7, reason: 'легендарная серия АМР' },
  'ЕКХ': { multiplier: 7, reason: 'легендарная серия ЕКХ' },
  'АУЕ': { multiplier: 7, reason: 'редкая буквенная комбинация АУЕ' },
  'ХКХ': { multiplier: 6, reason: 'узнаваемая серия ХКХ' },
  'ВОР': { multiplier: 5, reason: 'читаемое слово ВОР' },
  'ХАМ': { multiplier: 5, reason: 'читаемое слово ХАМ' },
  'АМО': { multiplier: 4, reason: 'узнаваемая серия АМО' },
  'АММ': { multiplier: 4, reason: 'узнаваемая серия АММ' },
  'АОО': { multiplier: 4, reason: 'узнаваемая серия АОО' },
  'АРМ': { multiplier: 4, reason: 'узнаваемая серия АРМ' },
  'АТК': { multiplier: 4, reason: 'узнаваемая серия АТК' },
  'ВКР': { multiplier: 4, reason: 'узнаваемая серия ВКР' },
  'ВМР': { multiplier: 4, reason: 'узнаваемая серия ВМР' },
  'ВОО': { multiplier: 4, reason: 'узнаваемая серия ВОО' },
  'ЕКР': { multiplier: 4, reason: 'узнаваемая серия ЕКР' },
  'ЕОО': { multiplier: 4, reason: 'узнаваемая серия ЕОО' },
  'ЕРЕ': { multiplier: 4, reason: 'узнаваемая серия ЕРЕ' },
  'ККХ': { multiplier: 4, reason: 'узнаваемая серия ККХ' },
  'КММ': { multiplier: 4, reason: 'узнаваемая серия КММ' },
  'КМР': { multiplier: 4, reason: 'узнаваемая серия КМР' },
  'КОО': { multiplier: 4, reason: 'узнаваемая серия КОО' },
  'ММР': { multiplier: 4, reason: 'узнаваемая серия ММР' },
  'МОО': { multiplier: 4, reason: 'узнаваемая серия МОО' },
  'ОКО': { multiplier: 4, reason: 'узнаваемая серия ОКО' },
  'ООА': { multiplier: 4, reason: 'узнаваемая серия ООА' },
  'ООН': { multiplier: 4, reason: 'узнаваемая серия ООН' },
  'ООС': { multiplier: 4, reason: 'узнаваемая серия ООС' },
  'ОРР': { multiplier: 4, reason: 'узнаваемая серия ОРР' },
  'ОСК': { multiplier: 4, reason: 'узнаваемая серия ОСК' },
  'ОСМ': { multiplier: 4, reason: 'узнаваемая серия ОСМ' },
  'ОТТ': { multiplier: 4, reason: 'узнаваемая серия ОТТ' },
  'САС': { multiplier: 4, reason: 'узнаваемая серия САС' },
  'СКР': { multiplier: 4, reason: 'узнаваемая серия СКР' },
  'СОО': { multiplier: 4, reason: 'узнаваемая серия СОО' },
  'ССС': { multiplier: 8, reason: 'три одинаковые буквы ССС' },
  'ООО': { multiplier: 8, reason: 'знаковая серия ООО' },
};

const carPlateMultipliers = (plate: string) => {
  const match = String(plate || '').toUpperCase().match(/^([А-Я])(\d{3})([А-Я]{2})\s*(\d{2,3})$/);
  if (!match) return { digitMultiplier: 1, digitReason: 'обычная комбинация', letterMultiplier: 1, letterReason: 'обычные буквы', regionMultiplier: 1, regionReason: 'обычный регион', totalMultiplier: 1 };
  const [, firstLetter, digits, lastLetters, region] = match;
  const letters = firstLetter + lastLetters;
  let digitMultiplier = 1; let digitReason = 'обычные цифры';
  if (digits === '777') { digitMultiplier = 12; digitReason = '777 — особая комбинация'; }
  else if (['001','888'].includes(digits)) { digitMultiplier = 8; digitReason = `${digits} — редкая комбинация`; }
  else if (digits === '999') { digitMultiplier = 7; digitReason = '999 — три девятки'; }
  else if (digits === '555') { digitMultiplier = 6; digitReason = '555 — три пятёрки'; }
  else if (digits === '007') { digitMultiplier = 5; digitReason = '007 — особая комбинация'; }
  else if (/^(\d)\1{2}$/.test(digits)) { digitMultiplier = 4; digitReason = `${digits} — три одинаковые цифры`; }
  else if (/^[1-9]00$/.test(digits)) { digitMultiplier = 2.5; digitReason = `${digits} — круглая комбинация`; }
  else if (digits[0] === digits[1] || digits[1] === digits[2]) { digitMultiplier = 1.5; digitReason = 'пара одинаковых цифр'; }
  else if (['123','321'].includes(digits)) { digitMultiplier = 2; digitReason = 'цифры идут по порядку'; }
  let letterMultiplier = 1; let letterReason = 'обычные буквы';
  const letterOrder = 'АВЕКМНОРСТУХ';
  const letterIndexes = [...letters].map(letter => letterOrder.indexOf(letter));
  const recognizedSeries = CAR_PLATE_RECOGNIZED_SERIES[letters];
  if (recognizedSeries) { letterMultiplier = recognizedSeries.multiplier; letterReason = recognizedSeries.reason; }
  else if (letters[0] === letters[1] && letters[1] === letters[2]) { letterMultiplier = 8; letterReason = 'три одинаковые буквы'; }
  else if (letters[0] === letters[1] || letters[1] === letters[2] || letters[0] === letters[2]) { letterMultiplier = 2.5; letterReason = 'пара одинаковых букв'; }
  else if (letterIndexes.every((value, index) => value >= 0 && (index === 0 || value === letterIndexes[index - 1] + 1)) || letterIndexes.every((value, index) => value >= 0 && (index === 0 || value === letterIndexes[index - 1] - 1))) { letterMultiplier = 3; letterReason = 'буквы идут подряд'; }
  if (['А','М','О'].includes(firstLetter)) { letterMultiplier *= 1.2; letterReason += ` · ${firstLetter} похожа на латинскую`; }
  const regionMultiplier = ['77','99','777'].includes(region) ? 2 : 1;
  const regionReason = regionMultiplier > 1 ? `регион ${region}` : `регион ${region}`;
  return { digitMultiplier, digitReason, letterMultiplier, letterReason, regionMultiplier, regionReason, totalMultiplier: digitMultiplier * letterMultiplier * regionMultiplier };
};

const CarNumberCollection = ({ app }: { app: any }) => {
  const numbers = app.numberCollection?.car_numbers || [];
  const foreverNumbers = app.numberCollection?.forever_car_numbers || [];
  const [listingNumber, setListingNumber] = useState<any>(null);
  const [listingPrice, setListingPrice] = useState('');
  const openListing = (number: any) => { setListingNumber(number); setListingPrice(String(Math.max(1, Number(number.estimated_value) || 1))); };
  const closeListing = () => setListingNumber(null);
  const submitListing = () => {
    const price = Number(listingPrice);
    if (!listingNumber || !Number.isSafeInteger(price) || price < 1 || price > 100000000) return;
    const number = listingNumber;
    closeListing();
    app.listNumberMarketLot('car_number', number.id, price);
  };
  if (!numbers.length && !foreverNumbers.length) return <div className="car-number-empty">{'\u041f\u043e\u043a\u0430 \u043d\u0435\u0442 \u0430\u0432\u0442\u043e\u043c\u043e\u0431\u0438\u043b\u044c\u043d\u044b\u0445 \u043d\u043e\u043c\u0435\u0440\u043e\u0432. \u041a\u0440\u0443\u0442\u0438 \u043d\u043e\u043c\u0435\u0440 \u0438 \u0440\u0435\u0448\u0430\u0439, \u0447\u0442\u043e \u0441 \u043d\u0438\u043c \u0434\u0435\u043b\u0430\u0442\u044c.'}</div>;
  return <>
    {!!numbers.length && <div className="car-number-list">{numbers.map((number: any) => <article className="car-number-row" key={number.id}>
      <div className="car-number-plate"><CarPlate plate={number.plate} compact /><small>{number.is_active ? '\u0421\u0435\u0439\u0447\u0430\u0441 \u0441\u0442\u043e\u0438\u0442 \u043d\u0430 \u043c\u0430\u0448\u0438\u043d\u0435' : '\u0413\u043e\u0441\u0443\u0434\u0430\u0440\u0441\u0442\u0432\u043e \u043e\u0446\u0435\u043d\u0438\u043b\u043e \u0432'} {number.is_active ? '' : Number(number.estimated_value).toLocaleString('ru-RU') + ' \u20bd'}</small></div>
      <div className="car-number-actions">{!number.is_active && <button type="button" disabled={app.proc} onClick={() => openListing(number)}>{'\u041d\u0430 \u0440\u044b\u043d\u043e\u043a'}</button>}{app.hasCar && !number.is_active && <button type="button" disabled={app.proc} onClick={() => app.activateCarNumber(number.id)}>{'\u0423\u0441\u0442\u0430\u043d\u043e\u0432\u0438\u0442\u044c'}</button>}<button type="button" className="is-sell" disabled={app.proc || number.is_active} onClick={() => app.sellCarNumber(number.id)}>{number.is_active ? '\u041d\u0430 \u043c\u0430\u0448\u0438\u043d\u0435' : '\u041f\u0440\u043e\u0434\u0430\u0442\u044c'}</button></div>
    </article>)}</div>}
    {!!foreverNumbers.length && <section style={{ marginTop: 14, display: 'grid', gap: 8 }}><div style={{ textAlign: 'left' }}><b>Коллекция навсегда</b><small style={{ display: 'block', color: '#6b5f45' }}>Легендарные номера от 30 000 ₽, которые были у тебя в гараже в конце сезона.</small></div>{foreverNumbers.map((number: any) => <article className="car-number-row" key={`forever-${number.plate}`}><div className="car-number-plate"><CarPlate plate={number.plate} compact /><small>Навсегда · {Number(number.estimated_value).toLocaleString('ru-RU')} ₽</small></div></article>)}</section>}
    <Modal open={!!listingNumber} onClose={closeListing} contentStyle={{ maxWidth: 360 }}>
      {listingNumber && <div style={{ display: 'grid', gap: 12, textAlign: 'left' }}><h3 style={{ margin: 0 }}>{'\u0412\u044b\u0441\u0442\u0430\u0432\u0438\u0442\u044c \u043d\u043e\u043c\u0435\u0440 \u043d\u0430 \u0440\u044b\u043d\u043e\u043a'}</h3><CarPlate plate={listingNumber.plate} /><small>{'\u041e\u0446\u0435\u043d\u043a\u0430 \u0433\u043e\u0441\u0443\u0434\u0430\u0440\u0441\u0442\u0432\u0430'} {'\u00b7'} {Number(listingNumber.estimated_value).toLocaleString('ru-RU')} {'\u20bd'}</small><label htmlFor="car-number-market-price">{'\u0426\u0435\u043d\u0430 \u043f\u0440\u043e\u0434\u0430\u0436\u0438'}, {'\u20bd'}</label><input id="car-number-market-price" type="number" min={1} max={100000000} step={1} value={listingPrice} onChange={event => setListingPrice(event.target.value)} style={S.input} /><div style={{ display: 'flex', gap: 8 }}><Btn variant="secondary" onClick={closeListing}>{'\u041e\u0442\u043c\u0435\u043d\u0430'}</Btn><Btn variant="primary" disabled={app.proc || !Number.isSafeInteger(Number(listingPrice)) || Number(listingPrice) < 1 || Number(listingPrice) > 100000000} onClick={submitListing}>{'\u0412\u044b\u0441\u0442\u0430\u0432\u0438\u0442\u044c'}</Btn></div></div>}
    </Modal>
  </>;
};

const NumberSpinScreen = ({ app }: { app: any }) => {
  const [phoneListingOpen, setPhoneListingOpen] = useState(false);
  const [phoneListingPrice, setPhoneListingPrice] = useState('');
  const spin = app.numberSpinScreen;
  useEffect(() => {
    setPhoneListingOpen(false);
    setPhoneListingPrice('');
  }, [spin?.type, app.phoneNumberRoll?.number_id]);
  if (!spin) return null;
  const spinning = spin.stage !== 'result';
  const isCar = spin.type === 'car';
  const roll = isCar ? app.carPlateRoll : app.phoneNumberRoll;
  const factors = roll ? (isCar ? carPlateMultipliers(roll.plate) : phoneNumberMultipliers(roll.number)) : null;
  const factorData: any = factors;
  const capped = Boolean(isCar && roll && factors && Number(roll.estimated_value) < 1000 * factors.totalMultiplier);
  const closePhone = () => { app.setPhoneNumberRoll(null); app.setNumberSpinScreen(null); };
  const openPhoneListing = () => {
    setPhoneListingPrice(String(Math.max(1, Number(roll?.estimated_value) || 1)));
    setPhoneListingOpen(true);
  };
  const submitPhoneListing = () => {
    const price = Number(phoneListingPrice);
    if (!Number.isSafeInteger(price) || price < 1 || price > 100000000) {
      app.showMsg('Укажи цену от 1 до 100 000 000 ₽', true);
      return;
    }
    app.listNumberMarketLot('phone_number', roll.number_id, price);
  };

  return <div className={`number-spin-screen${isCar ? ' is-car' : ' is-phone'}`} role="dialog" aria-modal="true" aria-label={isCar ? 'Крутка автомобильного номера' : 'Крутка телефонного номера'}>
    <div className="number-spin-shell">
      <header className="number-spin-header">
        <div className="number-spin-brand"><span>М</span><div><b>Монеторий</b><small>{isCar ? 'КРУТКА ГОСНОМЕРА' : 'НОМЕРНОЙ АВТОМАТ'}</small></div></div>
        {!isCar && !spinning && <button type="button" onClick={closePhone}>Закрыть</button>}
      </header>
      <main className="number-spin-content">
        <div className="number-spin-eyebrow">{isCar ? 'НОВЫЙ АВТОМОБИЛЬНЫЙ НОМЕР' : 'НОВЫЙ МОБИЛЬНЫЙ НОМЕР'}</div>
        {spinning ? <>
          <h1>{spin.stage === 'stopping' ? 'Останавливаем барабаны' : isCar ? 'Крутим госномер' : 'Крутим номер'}</h1>
          <p>{spin.stage === 'stopping' ? 'Фиксируем выпавшую комбинацию' : 'Каждая цифра и буква крутится отдельно'}</p>
          <NumberSpinMachine isCar={isCar} targetValue={spin.stage === 'stopping' && roll ? (isCar ? roll.plate : roll.number) : null} stopping={spin.stage === 'stopping'} onSettled={() => app.setNumberSpinScreen({ type: spin.type, stage: 'result' })} />
          <div className={`number-spin-progress${spin.stage === 'stopping' ? ' is-stopping' : ''}`}><i /></div>
          <small>{spin.stage === 'stopping' ? 'Номер уже определён' : 'Сверяем комбинацию и её цену'}</small>
        </> : roll && factors ? <>
          <h1>Выпал красивый номер</h1>
          {isCar ? <CarPlate plate={roll.plate} /> : <div className="number-spin-phone-result">{roll.number}</div>}
          <section className="number-spin-factors">
            <div><span>{isCar ? `Цифры ${roll.plate.match(/\d{3}/)?.[0]}` : 'Префикс'}</span><small>{isCar ? factorData.digitReason : factorData.prefixReason}</small><b>×{String(isCar ? factorData.digitMultiplier : factorData.prefixMultiplier).replace('.', ',')}</b></div>
            <div><span>{isCar ? 'Буквы' : 'Комбинация цифр'}</span><small>{isCar ? factorData.letterReason : factorData.bodyReason}</small><b>×{String(isCar ? factorData.letterMultiplier : factorData.bodyMultiplier).replace('.', ',')}</b></div>
            {isCar && <div><span>Регион</span><small>{factorData.regionReason}</small><b>×{String…49452 tokens truncated… }}><b>{item.name}</b><div style={{ color: '#6b5f45', fontSize: 12 }}>{item.description}</div></div>
            <button onClick={() => app.donateAction('purchase', { item_id: item.id })} disabled={app.proc || owned || app.premiumBalance < item.price} style={{ ...S.btnPurple, gridColumn: '1 / -1', padding: '10px 12px', opacity: owned ? .55 : 1 }}>{owned ? '\u041A\u0443\u043F\u043B\u0435\u043D\u043E' : `${item.price} жет.`}</button>
          </div>;
        })}
      </div>
    </>}

  </div>;
};

export const ShopTab = ({ app }: { app: any }) => {
  const [moneyAmount, setMoneyAmount] = useState('2500');
  const [premiumAmount, setPremiumAmount] = useState('1');
  const premiumActive = Date.parse(app.premiumUntil || '') > Date.now();
  const premiumExpiry = premiumActive ? new Date(app.premiumUntil).toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' }) : '';
  return (
  <div style={{ maxWidth: '400px', margin: '0 auto', animation: 'fadeIn 0.3s' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><h2>Донат</h2><button onClick={() => app.setTab('home')} style={{ ...S.btnSecondary, width: 'auto', padding: '8px 12px', fontSize: 12 }}>На главную</button></div>
    <div style={{ ...S.card, border: '2px solid #8a6ac0' }}>
      <h3 style={{ marginTop: 0, color: '#7656a8' }}>◆ Донат-жетоны</h3>
      <p style={{ color: '#6b5f45', fontSize: 13 }}>Покупай жетоны за Telegram Stars. Все пакеты доступны в Telegram Mini App.</p>
      {[{ id: 'starter', stars: 15, gems: 50 }, { id: 'popular', stars: 50, gems: 250 }, { id: 'big', stars: 100, gems: 500 }].map(pack => <button key={pack.id} onClick={() => app.buyStars(pack.id)} disabled={app.proc} style={{ ...S.btnPurple, width: '100%', marginTop: 8 }}>⭐ {pack.stars} Stars → {pack.gems} жетонов</button>)}
      <div style={{ borderTop: '1px solid rgba(90,70,40,.15)', marginTop: 14, paddingTop: 12 }}>
        <b>Обмен игровой валюты</b>
        <p style={{ color: '#6b5f45', fontSize: 12, margin: '6px 0' }}>2 500 монет → 1 жетон · 1 жетон → 1 500 монет</p>
        <input aria-label="Количество игровых монет для обмена" type="number" min="2500" max="200000" step="2500" value={moneyAmount} onChange={e => setMoneyAmount(e.target.value)} style={S.input} />
        <button onClick={() => app.donateAction('exchange', { direction: 'money_to_premium', amount: Number(moneyAmount) })} disabled={app.proc || Number(moneyAmount) < 2500 || Number(moneyAmount) > 200000 || Number(moneyAmount) % 2500 !== 0 || Number(moneyAmount) > app.money} style={{ ...S.btnSecondary, width: '100%', marginBottom: 8 }}>Обменять монеты на жетоны</button>
        <input aria-label="Количество жетонов для обмена на игровые монеты" type="number" min="1" max="100" step="1" value={premiumAmount} onChange={e => setPremiumAmount(e.target.value)} style={S.input} />
        <button onClick={() => app.donateAction('exchange', { direction: 'premium_to_money', amount: Number(premiumAmount) })} disabled={app.proc || !Number.isSafeInteger(Number(premiumAmount)) || Number(premiumAmount) < 1 || Number(premiumAmount) > 100 || Number(premiumAmount) > app.premiumBalance} style={{ ...S.btnSecondary, width: '100%' }}>Обменять на {Math.max(0, Number(premiumAmount) || 0) * 1500} монет</button>
      </div>
    </div>
    <div style={S.card}>
      <h3 style={{ marginTop: 0 }}>{'\u0423\u043B\u0443\u0447\u0448\u0435\u043D\u0438\u044F \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u0430'}</h3>
      <div style={{ margin: '0 0 9px', color: '#7656a8', fontWeight: 700 }}>Баланс: {app.premiumBalance} жетонов</div>
      <div className="premium-pass-card" style={{ display: 'grid', gridTemplateColumns: '34px minmax(0, 1fr)', alignItems: 'center', gap: '8px 11px', padding: 14, marginBottom: 14, border: '1px solid rgba(212,155,42,.48)', borderRadius: 14, textAlign: 'left' }}>
        <Crown size={29} aria-hidden="true" style={{ color: '#bd8420', gridRow: '1 / span 2' }} />
        <b style={{ fontSize: 17, lineHeight: 1.25 }}>VIP Premium · 14 дней</b>
        <div style={{ gridColumn: '1 / -1', color: 'var(--text-muted)', fontSize: 13, lineHeight: 1.4 }}>×2 шанс редкой и эпической находки. Бонус складывается с удачей семьи. Покупка продлевает срок на 14 дней.{premiumActive && <small style={{ display: 'block', marginTop: 5, color: '#328357' }}>Активен до {premiumExpiry}</small>}</div>
        <button onClick={() => app.donateAction('purchase', { item_id: 'premium_14d' })} disabled={app.proc || app.premiumBalance < 499} style={{ ...S.btnPurple, gridColumn: '1 / -1', padding: '11px 12px' }}>499 жет.</button>
      </div>
      {PREMIUM_ITEMS.filter(item => item.id === 'market_slots_2').map(item => <div key={item.id} style={{ display: 'grid', gridTemplateColumns: '34px minmax(0, 1fr)', alignItems: 'center', gap: '8px 11px', textAlign: 'left' }}>
        <span style={{ fontSize: 26, textAlign: 'center' }}>{item.icon}</span><div style={{ minWidth: 0 }}><b>{item.name}</b><div style={{ color: 'var(--text-muted)', fontSize: 12, lineHeight: 1.4 }}>{item.description}</div></div>
        <button onClick={() => app.donateAction('purchase', { item_id: item.id })} disabled={app.proc || app.marketSlots >= 9 || app.premiumBalance < item.price} style={{ ...S.btnPurple, gridColumn: '1 / -1', padding: '11px 12px' }}>{app.marketSlots >= 9 ? '\u041C\u0430\u043A\u0441\u0438\u043C\u0443\u043C' : `${item.price} жет.`}</button>
      </div>)}
    </div>
  </div>
  );
};

export const InventoryTab = ({ app }: { app: any }) => {
  const [selected, setSelected] = useState<any>(null);
  const [quantity, setQuantity] = useState(1);
  const [confirmRareSale, setConfirmRareSale] = useState(false);
  const [numberToList, setNumberToList] = useState<any>(null);
  const [numberListingPrice, setNumberListingPrice] = useState('');
  const openNumberListing = (number: any, type: 'phone_number' | 'car_number') => {
    setNumberToList({ ...number, type });
    setNumberListingPrice(String(Math.max(1, Number(number.estimated_value) || 1)));
  };
  const closeNumberListing = () => setNumberToList(null);
  const submitNumberListing = () => {
    if (!numberToList) return;
    const price = Number(numberListingPrice);
    if (!Number.isSafeInteger(price) || price < 1 || price > 100000000) { app.showMsg('\u0423\u043a\u0430\u0436\u0438 \u0446\u0435\u043d\u0443 \u043e\u0442 1 \u0434\u043e 100 000 000 \u20bd', true); return; }
    const listing = numberToList;
    closeNumberListing();
    app.listNumberMarketLot(listing.type, listing.id, price);
  };
  useEffect(() => {
    try { localStorage.removeItem('zhituha_inventory_new'); } catch { /* Storage may be disabled. */ }
    window.dispatchEvent(new Event('zhituha:inventory-seen'));
  }, []);
  const inventory = Array.isArray(app.career?.inventory) ? app.career.inventory : [];
  const rarityRank: Record<string, number> = { epic: 4, rare: 3, uncommon: 2, common: 1 };
  const sorted = [...inventory].sort((a, b) => (rarityRank[b.rarity] || 0) - (rarityRank[a.rarity] || 0) || a.item_name.localeCompare(b.item_name, 'ru'));
  const garage = app.vehicleState?.garage;
  type GarageVehicle = { id: string; model_id: string; model_name: string; health: number; plate: string | null; is_active: boolean; is_listed: boolean };
  const garageVehicles: GarageVehicle[] = Array.isArray(garage?.vehicles) ? garage.vehicles : app.hasCar ? [{
    id: 'legacy-active', model_id: app.carModel,
    model_name: app.vehicleState?.models?.find((model: { model_id: string }) => model.model_id === app.carModel)?.model_name || app.carModel,
    health: app.carHealth, plate: app.numberCollection?.car_plate, is_active: true, is_listed: false,
  }] : [];
  const garageSlots = Number(garage?.garage_slots || 1);
  const garageUsed = Number(garage?.garage_used ?? garageVehicles.length);
  const homeLabels: Record<string, string> = { apartment: 'Квартира', house: 'Дом', penthouse: 'Пентхаус' };
  const homeUpgrade = app.houseType === 'apartment'
    ? { type: 'house', label: 'Дом', cost: 450000, slots: 4 }
    : app.houseType === 'house' ? { type: 'penthouse', label: 'Пентхаус', cost: 2500000, slots: 6 } : null;
  const listActiveCar = () => {
    const base = Number(app.vehicleState?.models?.find((model: { model_id: string }) => model.model_id === app.carModel)?.base_price || 0);
    app.setSellItemType('car'); app.setSellItemData(app.carModel);
    app.setSellPrice(String(base || (app.carModel === 'lada' ? DEFAULT_SELL_LADA : DEFAULT_SELL_TOYOTA)));
    app.setSellSource('personal'); app.setSellOpen(true);
  };
  const openStack = (item: any) => { setSelected(item); setQuantity(1); setConfirmRareSale(false); };
  const closeStack = () => { setSelected(null); setConfirmRareSale(false); };
  const proceedSale = () => {
    if (!selected) return;
    if (['rare','epic'].includes(selected.rarity) && !confirmRareSale) { setConfirmRareSale(true); return; }
    const amount = Math.max(1, Math.min(Number(selected.quantity) || 1, Math.floor(Number(quantity) || 1)));
    app.sellInventory(selected.item_id, amount);
    closeStack();
  };
  return <div style={{ maxWidth: 440, margin: '0 auto', animation: 'fadeIn 0.3s' }}>
    <h2>Инвентарь</h2>
    {app.hasHouse && <section style={{ ...S.card, display: 'grid', gap: 10, textAlign: 'left', padding: 13 }}>
      <div className="garage-heading"><div><b>Твоё жильё · {homeLabels[app.houseType] || 'Жильё'}</b><small>Дом открывается здесь, в разделе «Инвентарь».</small></div><Building size={23} /></div>
      <small>Жильё увеличивает вместимость гаража: квартира — 2 места, дом — 4, пентхаус — 6.</small>
      {homeUpgrade && <Btn variant="secondary" disabled={app.proc || !garage || app.money < homeUpgrade.cost} onClick={() => app.homeUpgrade(homeUpgrade.type)}>
        Улучшить до «{homeUpgrade.label}» · {homeUpgrade.cost.toLocaleString('ru-RU')} ₽
      </Btn>}
      {app.houseType === 'penthouse' && <small>Это максимальный уровень жилья.</small>}
      <Btn variant="purple" disabled={app.proc || !garage || garageUsed > 1} onClick={() => {
        app.setSellItemType('house'); app.setSellItemData(app.houseType);
        app.setSellPrice(String(DEFAULT_SELL_APARTMENT + (app.houseType === 'house' ? 450000 : app.houseType === 'penthouse' ? 2950000 : 0)));
        app.setSellSource('personal'); app.setSellOpen(true);
      }}>Выставить жильё на рынок</Btn>
      {garage && garageUsed > 1 && <small>Для продажи жилья оставь не больше одной машины, включая выставленные на рынок.</small>}
    </section>}
    <div className="inventory-capacity-card"><Backpack size={19} /><div><b>Материалы и находки</b><span>{Number(app.career?.inventory_slots || 0)} / 200 слотов</span></div><div className="inventory-capacity-track"><i style={{ width: `${Math.min(100, Number(app.career?.inventory_slots || 0) / 2)}%` }} /></div></div>
    {sorted.length ? <div className="inventory-stack-grid">{sorted.map(item => {
      const rarity = PROFESSION_RARITIES[item.rarity as keyof typeof PROFESSION_RARITIES] || PROFESSION_RARITIES.common;
      return <button type="button" className="inventory-stack" key={item.item_id} onClick={() => openStack(item)} style={{ '--rarity-color': rarity.color } as React.CSSProperties}>
        <span className="inventory-stack-icon"><ItemArtwork item={item} size={54} /></span><b>{item.item_name}</b><span className="inventory-stack-count">×{item.quantity}</span><small>{rarity.name}</small>
      </button>;
    })}</div> : <div className="inventory-empty"><Backpack size={38} /><b>Пока пусто</b><span>Предметы из профессий будут появляться здесь.</span></div>}
    {app.phone ? <div style={{ ...S.card, display: 'flex', flexDirection: 'column', gap: 15 }}><div style={{ textAlign: 'left' }}><div style={{ fontWeight: 'bold', fontSize: 18 }}>Смартфон</div></div><Btn variant="purple" onClick={() => { app.setSellItemType('phone'); app.setSellItemData('phone'); app.setSellPrice(String(DEFAULT_SELL_PHONE)); app.setSellSource('personal'); app.setSellOpen(true); }} disabled={app.proc}>Выставить</Btn><Btn variant="primary" onClick={() => app.buyPhone(false)} disabled={app.proc}>Сдать (+1400)</Btn></div> : null}
    {!!(app.numberCollection?.numbers || []).length && <section style={{ ...S.card, maxWidth: 'none', display: 'grid', gap: 10 }}><div style={{ textAlign: 'left' }}><b>Коллекция номеров</b><small style={{ display: 'block', color: '#6b5f45', marginTop: 3 }}>Номера можно собирать без смартфона и продавать государству по примерной цене.</small></div>{app.numberCollection.numbers.map((number: any) => <div key={number.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: 10, borderRadius: 10, background: 'rgba(90,70,40,.06)', textAlign: 'left' }}><div><b style={{ fontVariantNumeric: 'tabular-nums' }}>{number.number}</b><small style={{ display: 'block', color: '#6b5f45' }}>Оценка · {Number(number.estimated_value).toLocaleString('ru-RU')} ₽{number.is_active ? ' · установлен' : ''}</small></div><div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'end' }}>{app.phone && !number.is_active && <button type="button" disabled={app.proc} onClick={() => app.activatePhoneNumber(number.id)} style={{ border: 0, borderRadius: 8, padding: '7px 9px', background: '#3d7ea6', color: 'white' }}>Установить</button>}<button type="button" disabled={app.proc || number.is_active} onClick={() => openNumberListing(number, 'phone_number')} style={{ border: 0, borderRadius: 8, padding: '7px 9px', background: '#3d7ea6', color: 'white' }}>{'\u041d\u0430 \u0440\u044b\u043d\u043e\u043a'}</button><button type="button" disabled={app.proc} onClick={() => app.sellPhoneNumber(number.id)} style={{ border: 0, borderRadius: 8, padding: '7px 9px', background: '#e6dfd2', color: '#372e24' }}>Продать</button></div></div>)}</section>}
    <section className="car-number-inventory-section"><div className="car-number-collection-heading"><div><span>АВТОМОБИЛЬНЫЕ НОМЕРА</span><small>{(app.numberCollection?.car_numbers || []).length} номеров</small></div><CarFront size={18} /></div><CarNumberCollection app={app} /></section>
    <section className="garage-card" style={{ ...S.card, maxWidth: 'none', display: 'grid', gap: 12, textAlign: 'left' }}>
      <div className="garage-heading"><div><b>Гараж</b><small>{garage ? 'Занято ' + garageUsed + ' из ' + garageSlots + ' мест' : 'Данные гаража загружаются'}</small></div><CarFront size={21} /></div>
      {app.vehicleState?.garageError && <div role="alert" className="garage-load-error">Не удалось загрузить гараж. <button type="button" disabled={app.proc} onClick={() => void app.refreshVehicleState()}>Повторить</button></div>}
      {garageVehicles.map(car => <div key={car.id} className={'garage-vehicle-row' + (car.is_active ? ' is-active' : '')}>
        <VehicleArtwork modelId={car.model_id} />
        <div className="garage-vehicle-info"><b>{car.model_name}</b><small>Состояние {car.health}%{car.plate ? ' · ' + car.plate : ''}</small><small>{car.is_listed ? 'На рынке · место зарезервировано' : car.is_active ? 'Активная машина' : 'На парковке'}</small></div>
        {!car.is_active && !car.is_listed && <button type="button" disabled={app.proc || !garage} onClick={() => app.garageSetActive(car.id)} aria-label={'Выбрать ' + car.model_name}>Выбрать</button>}
      </div>)}
      {garage && !garageVehicles.length && <small>Машин пока нет. Купить автомобиль можно на рынке у автосалона или игрока.</small>}
      {garage && garageUsed > garageSlots && <small>В гараже больше машин, чем доступно мест. Машины сохранены; для новых покупок расширь жильё.</small>}
      {app.hasCar && <div className="garage-active-actions">
        <div><small className="plate-caption">НОМЕР АКТИВНОЙ МАШИНЫ</small>{app.numberCollection?.car_plate && <CarPlate plate={app.numberCollection.car_plate} />}</div>
        <Btn variant="secondary" disabled={app.proc || app.money < 4000} onClick={app.spinCarPlate}>Перебросить номер · 4 000 ₽</Btn>
        {app.carHealth < 100 && <Btn variant="secondary" onClick={() => { app.setMarketTab('shops'); app.setTab('market'); }}>Найти автомастерскую</Btn>}
        <Btn variant="purple" onClick={listActiveCar} disabled={app.proc}>Выставить активную машину на рынок</Btn>
      </div>}
    </section>
    <Modal open={!!numberToList} onClose={closeNumberListing} contentStyle={{ maxWidth: 360 }}>
      {numberToList && <div style={{ display: 'grid', gap: 12, textAlign: 'left' }}>
        <h3 style={{ margin: 0 }}>{'\u0412\u044b\u0441\u0442\u0430\u0432\u0438\u0442\u044c \u043d\u043e\u043c\u0435\u0440 \u043d\u0430 \u0440\u044b\u043d\u043e\u043a'}</h3>
        {numberToList.type === 'car_number' ? <CarPlate plate={numberToList.number} /> : <b style={{ fontSize: 20, letterSpacing: 1 }}>{numberToList.number}</b>}
        <small>{'\u041e\u0446\u0435\u043d\u043a\u0430 \u0433\u043e\u0441\u0443\u0434\u0430\u0440\u0441\u0442\u0432\u0430'} {'\u00b7'} {Number(numberToList.estimated_value).toLocaleString('ru-RU')} {'\u20bd'}</small>
        <label htmlFor="number-market-price">{'\u0426\u0435\u043d\u0430 \u043f\u0440\u043e\u0434\u0430\u0436\u0438'}, {'\u20bd'}</label>
        <input id="number-market-price" type="number" min={1} max={100000000} step={1} value={numberListingPrice} onChange={event => setNumberListingPrice(event.target.value)} style={S.input} />
        <div style={{ display: 'flex', gap: 8 }}><Btn variant="secondary" onClick={closeNumberListing}>{'\u041e\u0442\u043c\u0435\u043d\u0430'}</Btn><Btn variant="primary" disabled={app.proc || !Number.isSafeInteger(Number(numberListingPrice)) || Number(numberListingPrice) < 1 || Number(numberListingPrice) > 100000000} onClick={submitNumberListing}>{'\u0412\u044b\u0441\u0442\u0430\u0432\u0438\u0442\u044c'}</Btn></div>
      </div>}
    </Modal>
    <Modal open={!!selected} onClose={closeStack} contentStyle={{ maxWidth: 360 }}>
      {selected && (() => { const rarity = PROFESSION_RARITIES[selected.rarity as keyof typeof PROFESSION_RARITIES] || PROFESSION_RARITIES.common; const amount = Math.max(1, Math.min(Number(selected.quantity) || 1, Number(quantity) || 1)); return <div className="inventory-item-detail">
        <div className="inventory-item-model" style={{ '--rarity-color': rarity.color } as React.CSSProperties}><ItemArtwork item={selected} size={140} /></div>
        <div className="inventory-item-rarity" style={{ color: rarity.color }}>{rarity.name}</div><h3>{selected.item_name}</h3>
        <div className="inventory-item-quantity">В наличии: ×{selected.quantity}</div>
        <label htmlFor="inventory-sell-quantity">Количество для продажи</label>
        <input id="inventory-sell-quantity" type="number" min={1} max={selected.quantity} value={quantity} onChange={event => { setQuantity(Math.max(1, Math.min(Number(selected.quantity), Number(event.target.value) || 1))); setConfirmRareSale(false); }} />
        <div className="inventory-item-total">Государство заплатит · {(amount * Number(selected.sell_price)).toLocaleString('ru-RU')} ₽</div>
        {confirmRareSale && <p className="inventory-rare-confirm">Подтверди продажу редкой находки. Её нельзя будет вернуть.</p>}
        <div className="inventory-detail-actions"><Btn variant={confirmRareSale ? 'danger' : 'primary'} disabled={app.proc} onClick={proceedSale}>{confirmRareSale ? 'Подтвердить продажу' : 'Продать государству'}</Btn><Btn variant="secondary" disabled={app.proc} onClick={closeStack}>Назад</Btn></div>
      </div>; })()}
    </Modal>
  </div>;
};

const NicknameSettings = ({ app }: { app: any }) => {
  const [draft, setDraft] = useState(app.nick || '');
  const [changedAt, setChangedAt] = useState<string | null>(null);
  const [statusLoaded, setStatusLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    if (!app.pid) return;
    void fetch('/api/players', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'profile_refresh', init_data: (window as any).Telegram?.WebApp?.initData || '' }),
    }).then(response => response.json()).then(result => {
      if (active && result.player) setChangedAt(result.player.nickname_changed_at || null);
    }).catch(() => {}).finally(() => { if (active) setStatusLoaded(true); });
    return () => { active = false; };
  }, [app.pid]);

  const availableAt = changedAt ? Date.parse(changedAt) + 14 * 24 * 60 * 60 * 1000 : 0;
  const onCooldown = availableAt > Date.now();
  const nextDate = onCooldown ? new Date(availableAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }) : '';

  const submit = () => app.action(async () => {
    const response = await fetch('/api/players', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'change_nickname', nickname: draft, init_data: (window as any).Telegram?.WebApp?.initData || '' }),
    });
    const result = await response.json();
    if (!response.ok || result?.error) {
      if (result?.next_change_at) setChangedAt(new Date(Date.parse(result.next_change_at) - 14 * 24 * 60 * 60 * 1000).toISOString());
      throw new Error(result?.error || 'Не удалось сменить ник');
    }
    setChangedAt(result.nickname_changed_at);
    setDraft(result.nickname);
    await app.loadData(true);
    app.showMsg(`Ник изменён на ${result.nickname}`);
  });

  return <div style={{ marginTop: 14, padding: 12, borderRadius: 12, background: 'rgba(255,255,255,.04)', textAlign: 'left' }}>
    <label htmlFor="profile-nickname" style={{ display: 'block', fontSize: 13, fontWeight: 700, marginBottom: 7 }}>Игровой ник</label>
    <div style={{ display: 'flex', gap: 8 }}>
      <input id="profile-nickname" value={draft} maxLength={20} autoComplete="off" onChange={event => setDraft(event.target.value.replace(/[^A-Za-z]/g, '').slice(0, 20))} placeholder="Только A–Z" style={{ ...S.input, minWidth: 0, margin: 0, flex: 1 }} />
      <button type="button" disabled={app.proc || !statusLoaded || onCooldown || draft.length < 3 || draft.toLowerCase() === String(app.nick || '').toLowerCase()} onClick={submit} style={{ ...S.btnPrimary, width: 'auto', padding: '9px 12px', whiteSpace: 'nowrap' }}>Сменить</button>
    </div>
    <small style={{ display: 'block', marginTop: 7, color: '#aaa0b5', lineHeight: 1.4 }}>{!statusLoaded ? 'Проверяем доступность смены…' : onCooldown ? `Следующая смена ника: ${nextDate}` : 'Ник можно менять раз в 14 дней. Только английские буквы, от 3 до 20.'}</small>
  </div>;
};
