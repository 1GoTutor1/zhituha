Warning: truncated output (original token count: 31429)
Total output lines: 2156

import { Component, useState, useEffect, useRef, useMemo, lazy, Suspense, useCallback, type ReactNode } from 'react';
import { useTelegram } from './useTelegram';
import { supabase } from './supabaseClient';
import { Send, ShieldAlert, Wrench, LoaderCircle, Settings, Coins } from 'lucide-react';
import { isUiSoundEnabled, playUiSound, setUiSoundEnabled, type UiSound } from './sound';
import { isUiVibrationEnabled, setUiVibrationEnabled } from './preferences';
import { 
  BOT_USERNAME, CHANNEL_LINK, POLL, 
  AVATARS,
  getStock, S, APARTMENTS_PER_BUILD, BUTTON_BATCH_SIZE,
  SMARTPHONE_BATCH_SIZE, 
  getDayModifier, getWorkPayForLevel
} from './constants';
import { Btn, Toast, BottomNav, Modal } from './components';
import { getProfileBackground } from './profileBackgrounds';
import { AnimatedNumber } from './AnimatedNumber';
const loadTabs = () => import('./tabs');
const BUSINESS_FIELDS = 'id, owner_id, biz_type, business_name, location_key, cash_balance, taxi_owner_cut_percent, stock, coffee_balance, build_end, car_order_end, last_collected, created_at, passive_level, passive_balance, passive_updated_at';
const HomeTab = lazy(() => loadTabs().then((module) => ({ default: module.HomeTab })));
const MarketTab = lazy(() => loadTabs().then((module) => ({ default: module.MarketTab })));
const BusinessTab = lazy(() => loadTabs().then((module) => ({ default: module.BusinessTab })));
const DailyRewardModal = lazy(() => loadTabs().then((module) => ({ default: module.DailyRewardModal })));
const AdminTab = lazy(() => loadTabs().then((module) => ({ default: module.AdminTab })));
const AppModals = lazy(() => loadTabs().then((module) => ({ default: module.AppModals })));
const CafeTab = lazy(() => loadTabs().then((module) => ({ default: module.CafeTab })));
const JobsTab = lazy(() => loadTabs().then((module) => ({ default: module.JobsTab })));
const ShopTab = lazy(() => loadTabs().then((module) => ({ default: module.ShopTab })));
const InventoryTab = lazy(() => loadTabs().then((module) => ({ default: module.InventoryTab })));
const ProfileTab = lazy(() => loadTabs().then((module) => ({ default: module.ProfileTab })));
const CasinoTab = lazy(() => import('./casino').then((module) => ({ default: module.CasinoTab })));
const BankTab = lazy(() => import('./BankTab').then((module) => ({ default: module.BankTab })));
const FamilyTab = lazy(() => import('./FamilyTab').then((module) => ({ default: module.FamilyTab })));
const BlackMarketTab = lazy(() => import('./BlackMarketTab').then((module) => ({ default: module.BlackMarketTab })));
const SeasonPassTab = lazy(() => loadTabs().then((module) => ({ default: module.SeasonPassTab })));
const DistrictMapTab = lazy(() => import('./DistrictMapTab').then((module) => ({ default: module.DistrictMapTab })));
const CardAlbumTab = lazy(() => import('./CardAlbumTab'));
const MiningTab = lazy(() => import('./MiningTab').then((module) => ({ default: module.MiningTab })));
const CasesTab = lazy(() => import('./CasesTab').then((module) => ({ default: module.CasesTab })));

class TabErrorBoundary extends Component<{ tab: string; children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: { componentStack?: string }) {
    console.error(`Tab render failed (${this.props.tab}):`, error, info.componentStack);
  }

  componentDidUpdate(previousProps: Readonly<{ tab: string; children: ReactNode }>) {
    if (previousProps.tab !== this.props.tab && this.state.error) this.setState({ error: null });
  }

  render() {
    if (this.state.error) {
      return <div className="tab-error-screen" role="alert">
        <b>Не удалось открыть вкладку</b>
        <span>Попробуй перезагрузить игру. Если ошибка повторится, сообщи администратору.</span>
        <button type="button" onClick={() => window.location.reload()}>Перезагрузить игру</button>
      </div>;
    }
    return this.props.children;
  }
}

const VerificationScreen = ({ title, description, error, onRetry }: { title: string; description: string; error?: string; onRetry?: () => void }) => (
  <main className={`access-screen${error ? ' has-error' : ''}`} role={error ? 'alert' : 'status'} aria-live="polite">
    <div className="access-card">
      <div className="access-brand">Ж</div>
      <div className={`access-emblem${error ? ' is-error' : ''}`}>
        {error ? <ShieldAlert size={27} /> : <LoaderCircle size={27} className="access-spinner" />}
      </div>
      <span className="access-kicker">МОНЕТОРИЙ · БЕЗОПАСНЫЙ ВХОД</span>
      <h1>{error ? 'Не удалось проверить доступ' : title}</h1>
      <p>{error || description}</p>
      {!error && <div className="access-progress"><span /></div>}
      {error && onRetry && <button type="button" className="access-retry" onClick={onRetry}>Повторить проверку</button>}
      <small>{error ? 'Игра останется закрытой, пока проверка не пройдёт.' : 'Игра откроется после успешной проверки.'}</small>
    </div>
  </main>
);

export default function App() {
  const { user, hapticFeedback, tg, startParam, authStatus, authError, retryAuth } = useTelegram();

  // Не загружаем игровой интерфейс, пока сервер не подтвердит Telegram initData.
  const [maintenanceChecked, setMaintenanceChecked] = useState(false);
  const [maintenanceEnabled, setMaintenanceEnabled] = useState(false);
  const [maintenanceAdmin, setMaintenanceAdmin] = useState(false);
  const [maintenanceBypass, setMaintenanceBypass] = useState(false);
  const [maintenanceBusy, setMaintenanceBusy] = useState(false);
  const [maintenanceError, setMaintenanceError] = useState('');
  const maintenanceLastCheckedAt = useRef(0);
  const maintenanceRequest = useRef<Promise<void> | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [soundEnabled, setSoundEnabledState] = useState(isUiSoundEnabled);
  const [vibrationEnabled, setVibrationEnabledState] = useState(isUiVibrationEnabled);

  const changeSoundEnabled = (enabled: boolean) => {
    setUiSoundEnabled(enabled);
    setSoundEnabledState(enabled);
  };
  const changeVibrationEnabled = (enabled: boolean) => {
    setUiVibrationEnabled(enabled);
    setVibrationEnabledState(enabled);
    if (enabled) hapticFeedback('light');
  };
  useEffect(() => {
    document.documentElement.dataset.uiTheme = 'dark';
    document.body.dataset.uiTheme = 'dark';
    const themeColor = '#100b18';
    try {
      (window as any).Telegram?.WebApp?.setHeaderColor(themeColor);
      (window as any).Telegram?.WebApp?.setBackgroundColor(themeColor);
    } catch { /* CSS theme still works outside Telegram. */ }
  }, []);
  useEffect(() => {
    const playButtonTap = (event: MouseEvent) => {
      if (!event.isTrusted || !(event.target instanceof Element)) return;
      if (event.target.closest('button:not(:disabled), [role="button"]')) playUiSound('tap');
    };
    document.addEventListener('click', playButtonTap, true);
    return () => document.removeEventListener('click', playButtonTap, true);
  }, []);
  const refreshMaintenance = useCallback(async (force = false) => {
    if (maintenanceRequest.current) return maintenanceRequest.current;
    if (!force && Date.now() - maintenanceLastCheckedAt.current < 2 * 60_000) return;
    maintenanceLastCheckedAt.current = Date.now();
    setMaintenanceError('');
    const request = (async () => {
      try {
        const response = await fetch('/api/maintenance', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'status', init_data: (window as any).Telegram?.WebApp?.initData || '' }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Не удалось проверить режим техработ');
        setMaintenanceEnabled(Boolean(result.enabled));
        setMaintenanceAdmin(Boolean(result.is_admin));
        if (!result.enabled) setMaintenanceBypass(false);
        setMaintenanceChecked(true);
      } catch (error) {
        setMaintenanceError(error instanceof Error ? error.message : 'Не удалось проверить режим техработ');
        setMaintenanceEnabled(false);
        setMaintenanceAdmin(false);
        setMaintenanceChecked(true);
      }
    })();
    maintenanceRequest.current = request;
    try { await request; }
    finally { if (maintenanceRequest.current === request) maintenanceRequest.current = null; }
  }, []);

  useEffect(() => {
    void refreshMaintenance(true);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refreshMaintenance();
    }, 15 * 60_000);
    const onVisible = () => { if (document.visibilityState === 'visible') void refreshMaintenance(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refreshMaintenance]);

  const setMaintenance = async (enabled: boolean) => {
    setMaintenanceBusy(true);
    setMaintenanceError('');
    try {
      const response = await fetch('/api/maintenance', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set', enabled, init_data: (window as any).Telegram?.WebApp?.initData || '' }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Не удалось изменить режим техработ');
      setMaintenanceEnabled(Boolean(result.enabled));
      setMaintenanceAdmin(Boolean(result.is_admin));
      if (!enabled) setMaintenanceBypass(false);
    } catch (error) {
      setMaintenanceError(error instanceof Error ? error.message : 'Не удалось изменить режим техработ');
    } finally { setMaintenanceBusy(false); }
  };
  
  const [loading, setLoading] = useState(!!(window as any).Telegram?.WebApp?.initDataUnsafe?.user);
  const [profileLookupFailed, setProfileLookupFailed] = useState(false);
  const [isCheckingSub, setIsCheckingSub] = useState(Boolean(user?.id));
  const [subscriptionError, setSubscriptionError] = useState('');
  const [proc, setProc] = useState(false);
  const [pid, setPid] = useState<string | null>(null);
  const [numberCollection, setNumberCollection] = useState<any>({ numbers: [], car_plate: null });
  const [phoneNumberRoll, setPhoneNumberRoll] = useState<any>(null);
  const [carPlateRoll, setCarPlateRoll] = useState<any>(null);
  const [numberSpinScreen, setNumberSpinScreen] = useState<{ type: 'phone' | 'car'; stage: 'spinning' | 'stopping' | 'result' } | null>(null);
  const [tgId, setTgId] = useState('');
  const [toast, setToast] = useState<{ msg: string, err: boolean, id: number } | null>(null);
  const [workCaptchaImage, setWorkCaptchaImage] = useState('');
  const [workCaptchaInput, setWorkCaptchaInput] = useState('');
  const [workCaptchaError, setWorkCaptchaError] = useState('');
  const [tab, setTab] = useState<'home' | 'shop' | 'inventory' | 'market' | 'business' | 'jobs' | 'cafe' | 'casino' | 'bank' | 'profile' | 'family' | 'black_market' | 'season_pass' | 'district_map' | 'mining' | 'cases' | 'card_album' | 'admin'>('home');
  const [nick, setNick] = useState('');
  const [inNick, setInNick] = useState('');
  const [gender, setGender] = useState<'male' | 'female' | null>(null);
  const [selG, setSelG] = useState<'male' | 'female' | null>(null);
  const [avatarId, setAvatarId] = useState(1);
  const [role, setRole] = useState('player');
  const [isBanned, setIsBanned] = useState(false);
  const [onboardStep, setOnboardStep] = useState(0);
  const [tutorialWorkClicks, setTutorialWorkClicks] = useState(0);
  const [marketSlots, setMarketSlots] = useState(3);
  const [premiumBalance, setPremiumBalance] = useState(0);
  const [premiumUntil, setPremiumUntil] = useState('');
  const [ownedCosmetics, setOwnedCosmetics] = useState<string[]>([]);
  const [profileFrame, setProfileFrame] = useState('');
  const [profileBackground, setProfileBackground] = useState('');
  const [coffeeBonusUntil, setCoffeeBonusUntil] = useState('');
  const [returnBoostUntil, setReturnBoostUntil] = useState('');
  const [career, setCareer] = useState<any>({ level: 1, xp: 0, xp_to_next: 100, profession: 'miner', unlocked: ['miner'], active_cycle: null, pending_reward: null, inventory: [], inventory_slots: 0, inventory_capacity: 200 });
  const professionFinishRetry = useRef<number | null>(null);

  useEffect(() => () => {
    if (professionFinishRetry.current != null) window.clearTimeout(professionFinishRetry.current);
  }, []);

  useEffect(() => {
    if (!pid) return;
    let lastTouch = 0;
    const touchFamily = () => {
      if (document.visibilityState !== 'visible' || Date.now() - lastTouch < 15 * 60_000) return;
      lastTouch = Date.now();
      void (async () => { try { await supabase.rpc('family_touch_rpc', { p_player_id: pid }); } catch { /* Presence is best-effort. */ } })();
    };
    touchFamily();
    // Family activity only affects long-term leadership checks. Update it on
    // app entry/return and every 15 minutes instead of waking a function every
    // four minutes for every active player.
    const timer = window.setInterval(touchFamily, 15 * 60_000);
    document.addEventListener('visibilitychange', touchFamily);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', touchFamily);
    };
  }, [pid]);
  // undefined = ещё не прочитали из БД; true/false — реальное значение.
  // Раньше стартовало с false → при каждом заходе на секунду мелькал экран
  // «Подпишись на канал», пока loadData не дочитает is_subscribed=true.
  const [isSubscribed, setIsSubscribed] = useState<boolean | undefined>(undefined);

  const [money, setMoney] = useState(3500);
  const [phone, setPhone] = useState(false);
  const [hasCar, setHasCar] = useState(false);
  const [energy, setEnergy] = useState(80);
  const [currentDistrict, setCurrentDistrict] = useState('center');
  const [taxiRide, setTaxiRide] = useState<any>(null);
  const [carModel, setCarModel] = useState('none');
  const [carHealth, setCarHealth] = useState(100);
  const [hasHouse, setHasHouse] = useState(false);
  const [houseType, setHouseType] = useState('none');
  const [refBalance, setRefBalance] = useState(0);
  const [tipBalance, setTipBalance] = useState(0);
  const [myRefCount, setMyRefCount] = useState(0);
  const [isDailyOpen, setIsDailyOpen] = useState(false);
  const [dailyStreak, setDailyStreak] = useState(0);
  const [dailyMissions, setDailyMissions] = useState<any[]>([]);
  const [boostEnd, setBoostEnd] = useState(0);

  const [brewEnd, setBrewEnd] = useState(0);
  const [bLeft, setBLeft] = useState(0);
  const [carOrderEnd, setCarOrderEnd] = useState(0);
  const [carTimeLeft, setCarTimeLeft] = useState(0);
  const [buildEnd, setBuildEnd] = useState(0);
  const [buildTimeLeft, setBuildTimeLeft] = useState(0);
  const [phoneProdEnd, setPhoneProdEnd] = useState(0);
  const [phoneProdTimeLeft, setPhoneProdTimeLeft] = useState(0);

  const [myBizs, setMyBizs] = useState<any[]>([]);
  const [activeBizType, setActiveBizType] = useState<'coffee' | 'salon' | 'construction' | 'taxi' | 'minimarket' | 'auto_repair'>('coffee');
  const [activeBizId, setActiveBizId] = useState<string | null>(null);
  const [businessCatalog, setBusinessCatalog] = useState<any>({ owned_count: 0, limit: 3, locations: [] });
  const [vehicleState, setVehicleState] = useState<any>({ models: [], dealers: [] });
  const chooseBizType = (type: typeof activeBizType) => { setActiveBizType(type); setActiveBizId(null); };
  const [marketTab, setMarketTab] = useState<'items' | 'cars' | 'realestate' | 'shops'>('items');
  const [businessOffers, setBusinessOffers] = useState<any>({ products: [], shops: [], repair_shops: [] });
  const [players, setPlayers] = useState<any[]>([]);
  const [referralLeaderboard, setReferralLeaderboard] = useState<any[]>([]);
  const [referralLeaderboardUnavailable, setReferralLeaderboardUnavailable] = useState(false);
  const [market, setMarket] = useState<any[]>([]);
  
  const [myJob, setMyJob] = useState<any>(null);
  const [allWorkers, setAllWorkers] = useState<any[]>([]);
  const [allBiz, setAllBiz] = useState<any[]>([]);
  const [selCafe, setSelCafe] = useState<any>(null);
  const [boardOpen, setBoardOpen] = useState(false);
  const [adminTab, setAdminTab] = useState<'players' | 'promos' | 'logs' | 'market'>('players');

  const [modifierOpen, setModifierOpen] = useState(false);
  const [promoOpen, setPromoOpen] = useState(false);
  const [promoInput, setPromoInput] = useState('');
  
  const [bugOpen, setBugOpen] = useState(false);
  const [bugText, setBugText] = useState('');

  const [sellOpen, setSellOpen] = useState(false);
  const [sellPrice, setSellPrice] = useState('2000');
  const [sellItemType, setSellItemType] = useState<'phone' | 'car' | 'house'>('phone');
  const [sellItemData, setSellItemData] = useState('none');
  const [sellSource, setSellSource] = useState<'personal' | 'stock' | null>(null);
  const [quitOpen, setQuitOpen] = useState(false);
  const [refOpen, setRefOpen] = useState(false);
  const lock = useRef(false);
  const numberCollectionCache = useRef<{
    playerId: string | null;
    data: any | null;
    updatedAt: number;
    generation: number;
    pending: Promise<void> | null;
  }>({ playerId: null, data: null, updatedAt: 0, generation: 0, pending: null });
  const marketLeaderboardCache = useRef<{
    until: number;
    money: any[];
    referrals: any[];
    referralsUnavailable: boolean;
    pending: Promise<void> | null;
  }>({ until: 0, money: [], referrals: [], referralsUnavailable: false, pending: null });
  const familyInviteHandled = useRef<string | null>(null);

  const dayMod = getDayModifier();
  
  let bizBonusPercent = 0;
  myBizs.forEach(b => {
    if (b.biz_type === 'coffee') bizBonusPercent += 5;
    else if (b.biz_type === 'salon') bizBonusPercent += 10;
    else if (b.biz_type === 'taxi') bizBonusPercent += 15;
    else if (b.biz_type === 'phone_factory') bizBonusPercent += 20;
    else if (b.biz_type === 'construction') bizBonusPercent += 25;
  });

  const baseWorkPay = getWorkPayForLevel(career.level || 1);
  const workPay = Math.floor(baseWorkPay * (1 + bizBonusPercent / 100));

  const showMsg = useCallback((msg: string, err = false, sound?: UiSound) => {
    setToast({ msg, err, id: Date.now() });
    playUiSound(sound || (err ? 'error' : 'success'));
  }, []);
  useEffect(() => {
    const handleCardDrop = (event: Event) => {
      const drop = (event as CustomEvent<{ card?: { title?: string }; is_new?: boolean }>).detail;
      if (!drop?.card) return;
      showMsg(drop.is_new
        ? `Новая карточка: ${drop.card.title || 'открой альбом'}`
        : `Повтор карточки: ${drop.card.title || 'открой альбом'}`, false, 'reward');
    };
    window.addEventListener('zhituha:card-drop', handleCardDrop);
    return () => window.removeEventListener('zhituha:card-drop', handleCardDrop);
  }, [showMsg]);
  const closeToast = () => setToast(null);
  // Идентификатор игрока = Telegram id. В браузере вне Telegram (dev-режим) разрешаем
  // локальную заглушку, но в самом Telegram — только реальный id из initDataUnsafe.
  const isTgEnv = typeof window !== 'undefined' && !!(window as any).Telegram?.WebApp;
  const getUid = () => {
    if (user?.id) return user.id.toString();
    if (isTgEnv) return ''; // без настоящего TG-id работать нельзя (см. gate ниже)
    const saved = localStorage.getItem('zhituha_id');
    if (saved) return saved;
    const id = 'user_' + Math.random().toString(36).substring(2, 8);
    localStorage.setItem('zhituha_id', id);
    return id;
  };

  const sendNotification = (text: string) => {
    // Пуш отправляем только реальным пользователям Telegram (числовной id).
    // Для localStorage-заглушки ("user_xxxx") уведомления не шлем.
    if (!user?.id) return;
    fetch('/api/notify', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ init_data: (window as any).Telegram?.WebApp?.initData || '', text })
    }).catch(err => console.error('Ошибка пуша:', err));
  };

  const submitBug = () => action(async () => {
    if (!bugText.trim()) return showMsg("Напиши текст сообщения", true);
    try {
      const res = await fetch('/api/report-bug', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ init_data: (window as any).Telegram?.WebApp?.initData || '', message: bugText })
      });
      if (!res.ok) throw new Error('Ошибка сервера');
      showMsg("Баг отправлен! Спасибо."); 
      setBugOpen(false); setBugText(''); hapticFeedback('heavy');
    } catch (error: unknown) {
      throw new Error(error instanceof Error ? error.message : "Не удалось связаться с сервером", { cause: error });
    }
  });

  const action = async (fn: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true; setProc(true);
    try { await fn(); } catch (e: any) { showMsg(e.message || "Ошибка", true); } finally { lock.current = false; setProc(false); }
  };

  const refreshNumberCollection = async (force = false) => {
    if (!pid) return;
    const cache = numberCollectionCache.current;
    if (cache.playerId !== pid) {
      cache.playerId = pid;
      cache.data = null;
      cache.updatedAt = 0;
      cache.pending = null;
      cache.generation++;
    }
    const apply = (data: any) => {
      setNumberCollection(data);
      setCarPlateRoll(data.pending_car_plate || null);
      if (data.pending_car_plate) setNumberSpinScreen(current => current ?? { type: 'car', stage: 'result' });
    };
    const pendingPlateExpiresAt = cache.data?.pending_car_plate?.expires_at
      ? Date.parse(cache.data.pending_car_plate.expires_at)
      : Number.POSITIVE_INFINITY;
    if (!force && cache.data && Date.now() - cache.updatedAt < 5_000 && pendingPlateExpiresAt > Date.now()) {
      apply(cache.data);
      return;
    }
    if (!force && cache.pending) return cache.pending;

    const generation = ++cache.generation;
    const request = (async () => {
      const { data, error } = await supabase.rpc('phone_numbers_state_rpc', { p_player_id: pid });
      if (!error && data && generation === cache.generation) {
        cache.data = data;
        cache.updatedAt = Date.now();
        apply(data);
      }
    })();
    cache.pending = request;
    try { await request; }
    finally { if (cache.pending === request) cache.pending = null; }
  };

  useEffect(() => {
    if (tab === 'inventory' && pid) void refreshNumberCollection();
  }, [tab, pid]);

  const spinPhoneNumber = (businessId: string) => action(async () => {
    setNumberSpinScreen({ type: 'phone', stage: 'spinning' });
    try {
      const request = supabase.rpc('spin_phone_number_rpc', { p_player_id: pid, p_business_id: businessId });
      const [{ data, error }] = await Promise.all([request, new Promise(resolve => setTimeout(resolve, 850))]);
      if (err…19429 tokens truncated…  });

  const buyLot = (item: any) => action(async () => {
    if (item.item_type === 'phone_number' || item.item_type === 'car_number') {
      const { data, error } = await supabase.rpc('buy_number_market_lot_rpc', { p_buyer_id: pid, p_item_id: item.id });
      if (error) throw new Error(error.message);
      if (data?.error) throw new Error(data.error);
      setMoney(Number(data.money));
      setMarket((current: any[]) => current.filter((lot) => lot.id !== item.id));
      await refreshNumberCollection(true);
      showMsg(`\u041d\u043e\u043c\u0435\u0440 \u043a\u0443\u043f\u043b\u0435\u043d \u00b7 \u043d\u0430\u043b\u043e\u0433 ${Number(data.income_tax || 0).toLocaleString('ru-RU')} \u20bd`);
      return;
    }
    if (item.item_type === 'phone' && item.item_data === 'phone' && phone) return showMsg("У тебя уже есть телефон", true);
    const { data, error } = await supabase.rpc('buy_market_item', { p_buyer_id: pid, p_item_id: item.id });
    if (error) throw new Error(error.message);
    if (data && data.error) throw new Error(data.error);

    setMoney(Number(data.money));
    if (item.item_type === 'phone') setPhone(true);
    if (item.item_type === 'car') { setHasCar(true); setCarModel(data.item_data); setCarHealth(Number(data.car_health ?? 100)); }
    if (item.item_type === 'house') { setHasHouse(true); setHouseType(data.item_data); }
    setMarket(current => current.filter((lot: any) => lot.id !== item.id));
    await Promise.all([refreshProfile(), refreshVehicleState(), refreshNumberCollection(true)]);

    showMsg(`Покупка успешна!`); hapticFeedback('heavy');
  });

  const inviteFriend = () => {
    if (!tg || !pid) return; hapticFeedback('medium');
    const refLink = `https://t.me/${BOT_USERNAME}?startapp=ref_${getUid()}`;
    const text = "Залетай в «Монеторий» — игру, где решаешь ты! По моему приглашению ты получишь +1000 валюты:";
    tg.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(refLink)}&text=${encodeURIComponent(text)}`);
  };

  const inviteFamily = (familyId: string) => {
    if (!tg || !pid || !familyId) return showMsg('Открой игру в Telegram, чтобы отправить приглашение', true);
    hapticFeedback('medium');
    const inviteLink = `https://t.me/${BOT_USERNAME}?startapp=family_${familyId}`;
    const caption = 'Присоединяйся к нашей семье!';
    tg.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(inviteLink)}&text=${encodeURIComponent(caption)}`);
  };

  useEffect(() => {
    const familyId = startParam?.match(/^family_([0-9a-f-]{36})$/i)?.[1];
    if (!pid || !familyId || familyInviteHandled.current === familyId) return;
    familyInviteHandled.current = familyId;
    setTab('family');
    void (async () => {
      try {
        const { data, error } = await supabase.rpc('family_apply_rpc', { p_player_id: pid, p_family_id: familyId });
        if (error) throw error;
        if (data?.error) throw new Error(data.error);
        showMsg('Заявка отправлена лидеру семьи');
      } catch (error: any) {
        showMsg(error?.message || 'Не удалось отправить заявку в семью', true);
      }
    })();
  }, [pid, startParam]);

  const collectRefBonus = () => action(async () => {
    const { data, error } = await supabase.rpc('collect_ref_bonus_rpc', { p_player_id: pid });
    if (error) throw error;
    if (data && data.error) throw new Error(data.error);
    
    setMoney(data.money);
    setRefBalance(0);
    showMsg(`Собрано ${data.collected} с рефералов!`, false, 'reward'); hapticFeedback('heavy'); setRefOpen(false);
  });

  const collectTips = () => action(async () => {
    const { data, error } = await supabase.rpc('collect_tips_rpc', { p_player_id: pid });
    if (error) throw error;
    if (data && data.error) throw new Error(data.error);
    
    setMoney(data.money);
    setTipBalance(0);
    showMsg(`Собрано ${data.collected}₽ чаевых!`, false, 'reward'); hapticFeedback('heavy');
  });

  const handleAvatar = () => {
    setTab('profile');
    hapticFeedback('light');
  };

  const openAdmin = () => {
    if (role !== 'superadmin' && role !== 'admin') return;
    setAdminTab('players');
    setTab('admin');
    hapticFeedback('heavy');
  };

  const redeemPromo = () => action(async () => {
    if (!promoInput) return;
    const { data, error } = await supabase.rpc('redeem_promo', { p_code: promoInput.toUpperCase(), p_player_id: pid });
    if (error) throw error;
    if (data && data.error) throw new Error(data.error);
    // Деньги начисляет сервер — ставим точный баланс из ответа (сервер возвращает money).
    setMoney(Number(data.money != null ? data.money : money + data.amount));
    showMsg(`+${data.amount} монет!`); setPromoOpen(false); setPromoInput('');
  });

  const resetGame = () => action(async () => {
    const c1 = window.confirm("ВНИМАНИЕ! Ты собираешься ПОЛНОСТЬЮ ОБНУЛИТЬ игру (деньги, бизнесы, машины, квартиры у ВСЕХ игроков). Продолжить?");
    if (!c1) return;
    const c2 = window.confirm("ТОЧНО-ТОЧНО? Это действие нельзя будет отменить!");
    if (!c2) return;

    const { data, error } = await supabase.rpc('reset_game_rpc', { p_admin_id: pid });
    if (error) throw new Error(error.message);
    if (data && data.error) throw new Error(data.error);

    showMsg("Игра полностью сброшена!"); hapticFeedback('heavy');
    await Promise.all([loadData(true), loadMarket(true)]);
  });
  
    const quickBuyBiz = (type: 'coffee' | 'salon' | 'taxi' | 'construction') => {
    setActiveBizType(type); setActiveBizId(myBizs.find(b => b.biz_type === type)?.id || null); setTab('business');
  };

  const app = useMemo(() => ({
    user, tg, startParam, proc, toast, tab, setTab, hapticFeedback, nick, money, setMoney, phone, hasCar, carModel, energy, currentDistrict, travelToDistrict, taxiRide, requestTaxiRide, hasHouse, houseType, refBalance, tipBalance, myRefCount, myBizs, activeBizType, setActiveBizType: chooseBizType, carOrderEnd, carTimeLeft, buildEnd, buildTimeLeft, phoneProdEnd, phoneProdTimeLeft, marketTab, setMarketTab, businessOffers, refreshBusinessOffers, upgradeCasinoBusiness, vehicleState, refreshVehicleState, garageSetActive, homeUpgrade, buyTaxiVehicle, sellTaxiVehicle, buyBusinessProduct, restockBusinessProduct, setBusinessProductPrice, configureBusinessAutostock, transferBusinessCash, repairPersonalCarAtShop, repairTaxiCarAtShop, carHealth, players, referralLeaderboard, referralLeaderboardUnavailable, market, myJob, allWorkers, setAllWorkers, allBiz, setAllBiz, selCafe, setSelCafe, boardOpen, setBoardOpen, sellOpen, setSellOpen, sellPrice, setSellPrice, sellItemType, setSellItemType, sellItemData, setSellItemData, sellSource, setSellSource, quitOpen, setQuitOpen, refOpen, setRefOpen, refreshProfile, avatarId, tgId, setInNick, selG, inNick, brewEnd, bLeft, coffeeBonusUntil, returnBoostUntil, pid, onboardStep, tutorialWorkClicks, marketSlots, premiumBalance, premiumUntil, ownedCosmetics, profileFrame, profileBackground, donateAction, buyStars, workPay, bizBonusPercent, modifierOpen, setModifierOpen, isDailyOpen, setIsDailyOpen, dailyStreak, dailyMissions, boostEnd, claimDaily, claimDailyMission, promoOpen, setPromoOpen, promoInput, setPromoInput, redeemPromo, adminTab, setAdminTab, role, supabase, showMsg, skipTutorial, drinkTutorialCoffee, action, work, buyCoffee, collect, orderCar, startBuild, hire, fire, quit, buyPhone, listItem, buyLot, inviteFriend, inviteFamily, collectRefBonus, collectTips, handleAvatar, openAdmin, verifySubscription, selectGender, reg, claimTutorialReward, cancelLot, sellBusiness, collectTaxi, orderPhones, loadData,
    numberCollection, phoneNumberRoll, setPhoneNumberRoll, carPlateRoll, numberSpinScreen, setNumberSpinScreen, refreshNumberCollection, spinPhoneNumber, sellPhoneNumber, activatePhoneNumber, spinCarPlate, resolveCarPlateRoll, activateCarNumber, sellCarNumber, listNumberMarketLot, openNumberCase,
    maintenanceEnabled, maintenanceAdmin, maintenanceBypass, maintenanceBusy, maintenanceError, setMaintenance,
    settingsOpen, setSettingsOpen, soundEnabled, changeSoundEnabled, vibrationEnabled, changeVibrationEnabled,
    bugOpen, setBugOpen, bugText, setBugText, submitBug, resetGame, quickBuyBiz, upgradeBusinessPassive, collectBusinessPassive, businessCatalog, loadBusinessCatalog, purchaseBusinessLocation, leaseBusinessLocation, finishBusinessLease, createBusinessAuction, bidBusinessAuction, activeBizId, setActiveBizId,
    career, selectProfession, selectTaxiCar, repairTaxiDriverCar, startProfessionCycle, stepProfessionCycle, finishProfessionCycle, claimProfessionReward, sellInventory,
    adminDeleteMarketLot, loadMarket, loadLeaderboard
  }), [
    user, tg, startParam, proc, toast, tab, nick, money, phone, hasCar, carModel, energy, currentDistrict, taxiRide, requestTaxiRide, hasHouse, houseType, refBalance, tipBalance, myRefCount, myBizs, activeBizType, chooseBizType, activeBizId, businessCatalog, loadBusinessCatalog, purchaseBusinessLocation, leaseBusinessLocation, finishBusinessLease, createBusinessAuction, bidBusinessAuction, vehicleState, refreshVehicleState, garageSetActive, homeUpgrade, buyTaxiVehicle, sellTaxiVehicle, carOrderEnd, carTimeLeft, buildEnd, buildTimeLeft, phoneProdEnd, phoneProdTimeLeft, marketTab, businessOffers, refreshBusinessOffers, upgradeCasinoBusiness, buyBusinessProduct, restockBusinessProduct, setBusinessProductPrice, configureBusinessAutostock, transferBusinessCash, repairPersonalCarAtShop, repairTaxiCarAtShop, carHealth, players, referralLeaderboard, referralLeaderboardUnavailable, market, myJob, allWorkers, allBiz, selCafe, boardOpen, sellOpen, sellPrice, sellItemType, sellItemData, sellSource, quitOpen, refOpen, refreshProfile, avatarId, tgId, selG, inNick, brewEnd, bLeft, coffeeBonusUntil, returnBoostUntil, pid, onboardStep, tutorialWorkClicks, marketSlots, premiumBalance, premiumUntil, ownedCosmetics, profileFrame, profileBackground, donateAction, buyStars, openAdmin, workPay, bizBonusPercent, modifierOpen, isDailyOpen, dailyStreak, dailyMissions, boostEnd, promoOpen, promoInput, adminTab, role, bugOpen, bugText, showMsg, maintenanceEnabled, maintenanceAdmin, maintenanceBypass, maintenanceBusy, maintenanceError, setMaintenance, settingsOpen, setSettingsOpen, soundEnabled, changeSoundEnabled, vibrationEnabled, career, selectProfession, repairTaxiDriverCar, startProfessionCycle, stepProfessionCycle, finishProfessionCycle, claimProfessionReward, sellInventory, numberCollection, phoneNumberRoll, carPlateRoll, numberSpinScreen, setNumberSpinScreen, refreshNumberCollection, spinPhoneNumber, sellPhoneNumber, activatePhoneNumber, spinCarPlate, resolveCarPlateRoll, activateCarNumber, sellCarNumber, listNumberMarketLot, openNumberCase, loadLeaderboard
  ]);

  const activeBiz = myBizs.find(b => b.id === activeBizId) || myBizs.find(b => b.biz_type === activeBizType);
  const currentStock = getStock(activeBiz);

  // Быстрая покупка бизнеса прямо с главной. Название спрашиваем в модалке (как в BusinessTab),
  // чтобы не вставлять пустую строку и не падать на NOT NULL / уникальности имени.


  const pageStyle: any = { padding: 'calc(140px + env(safe-area-inset-top, 20px)) 20px calc(100px + env(safe-area-inset-bottom, 20px))', textAlign: 'center', minHeight: '100vh', width: '100vw', overflowX: 'hidden', ...(profileBackground ? getProfileBackground(profileBackground) : {}), transition: 'background 0.35s ease', color: 'var(--text-main)' };
  const authPageStyle: any = { ...pageStyle, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' };

  if (isTgEnv && authStatus === 'checking') return <VerificationScreen title="Проверяем Telegram" description="Подтверждаем подпись и аккаунт." />;
  if (isTgEnv && authStatus !== 'verified') return <VerificationScreen title="Проверка входа" description="Игра закрыта, пока аккаунт Telegram не будет подтверждён." error={authError || 'Не удалось проверить Telegram.'} onRetry={retryAuth} />;
  if (!maintenanceChecked) return <VerificationScreen title="Проверяем доступ" description="Проверяем, открыта ли игра." error={maintenanceError || undefined} onRetry={maintenanceError ? () => void refreshMaintenance() : undefined} />;
  if (maintenanceEnabled && !maintenanceAdmin) return <div style={authPageStyle}><Wrench size={56} color="#3d7ea6" style={{ marginBottom: 18 }} /><h1 style={{ marginBottom: 8 }}>Технические работы</h1><p style={{ color: '#6b5f45', maxWidth: 320 }}>Игра временно закрыта. Загляни чуть позже.</p></div>;
  if (maintenanceEnabled && maintenanceAdmin && !maintenanceBypass) return <div style={authPageStyle}><Wrench size={56} color="#3d7ea6" style={{ marginBottom: 18 }} /><h1 style={{ marginBottom: 8 }}>Игра закрыта</h1><p style={{ color: '#6b5f45', maxWidth: 320 }}>Игроки не могут войти. Ты можешь зайти и проверить обновление, пока игра закрыта для остальных.</p><div style={{ display: 'flex', width: 'min(100%, 360px)', gap: 10, marginTop: 10 }}><Btn variant="secondary" onClick={() => setMaintenanceBypass(true)}>Войти для теста</Btn><Btn variant="primary" disabled={maintenanceBusy} onClick={() => void setMaintenance(false)}>{maintenanceBusy ? 'Открываем…' : 'Открыть всем'}</Btn></div>{maintenanceError && <p role="alert" style={{ color: '#c0453a', marginTop: 12 }}>{maintenanceError}</p>}</div>;
  if (isTgEnv && isCheckingSub) return <VerificationScreen title="Проверяем подписку" description="Подписка на канал проверяется перед входом." />;
  if (isTgEnv && subscriptionError) return <VerificationScreen title="Проверка подписки" description="Повтори проверку, чтобы войти в игру." error={subscriptionError} onRetry={verifySubscription} />;
  if (isTgEnv && isSubscribed !== true && isSubscribed !== false) return <VerificationScreen title="Доступ ещё не подтверждён" description="Игра остаётся закрытой, пока сервер не подтвердит подписку." error="Подписку пока не удалось проверить." onRetry={verifySubscription} />;
  if (loading) return <VerificationScreen title="Загружаем игру" description="Всё проверено. Подготавливаем профиль." />;
  if (isBanned) return <div style={authPageStyle}><ShieldAlert size={80} color="#c0453a" style={{ marginBottom: 20 }} /><h1>Вы забанены!</h1><p style={{ color: '#6b5f45', maxWidth: '300px' }}>Администрация заблокировала ваш аккаунт.</p></div>;
  if (profileLookupFailed && !pid) return (
    <div style={authPageStyle}>
      <Toast toast={toast} onClose={closeToast} />
      <h1>Не удалось загрузить профиль</h1>
      <p style={{ color: '#6b5f45', maxWidth: 320 }}>Аккаунт не сброшен. Не создавай персонажа повторно — попробуй загрузить профиль ещё раз.</p>
      <Btn variant="primary" disabled={proc} onClick={() => void loadData()}>Повторить</Btn>
    </div>
  );
  
  // Окно подписки показываем ТОЛЬКО когда точно знаем (из БД), что не подписан.
  // isSubscribed === undefined (данные ещё грузятся) — не мигаем экраном.
  if (user && isSubscribed === false) return (
    <div style={authPageStyle}>
      <Toast toast={toast} onClose={closeToast} /><Send size={60} color="#3d7ea6" style={{ marginBottom: 20 }} /><h1>Подпишись на канал!</h1>
      <p style={{ color: '#6b5f45', marginBottom: 30, maxWidth: '300px' }}>Чтобы играть в «Монеторий», нужно быть подписанным на наш канал.</p>
      <Btn variant="secondary" onClick={() => tg?.openTelegramLink(CHANNEL_LINK)} style={{ maxWidth: '280px', marginBottom: 15 }}><Send size={20} /> Подписаться</Btn>
      <Btn variant="primary" onClick={verifySubscription} style={{ maxWidth: '280px' }}>Я подписался</Btn>
    </div>
  );

  if (!nick || !gender) return (
    <div style={authPageStyle}>
      <Toast toast={toast} onClose={closeToast} /><h1>Монеторий</h1><p style={{ color: '#6b5f45', marginBottom: '30px' }}>Создай персонажа</p>
      <div style={{ display: 'flex', gap: '20px', marginBottom: '20px' }}>
        <button onClick={() => selectGender('male')} style={{ fontSize: 20, padding: '10px 20px', cursor: 'pointer', backgroundColor: selG === 'male' ? 'rgba(61,126,166,0.15)' : '#fbf4e4', border: selG === 'male' ? '2px solid #3d7ea6' : '2px solid transparent', borderRadius: 8, color: '#2f2a1d' }}>Парень</button>
        <button onClick={() => selectGender('female')} style={{ fontSize: 20, padding: '10px 20px', cursor: 'pointer', backgroundColor: selG === 'female' ? 'rgba(61,126,166,0.15)' : '#fbf4e4', border: selG === 'female' ? '2px solid #3d7ea6' : '2px solid transparent', borderRadius: 8, color: '#2f2a1d' }}>Девушка</button>
      </div>
      {selG && <div style={{ display: 'flex', justifyContent: 'center', gap: '10px', maxWidth: '300px', marginBottom: '20px' }}>{AVATARS.filter(a => a.gender === selG).map(a => <button key={a.id} onClick={() => { setAvatarId(a.id); hapticFeedback('light'); }} style={{ width: 60, height: 60, borderRadius: '50%', background: a.bg, fontSize: 30, cursor: 'pointer', border: avatarId === a.id ? '3px solid white' : '3px solid transparent', boxShadow: avatarId === a.id ? '0 0 15px rgba(90,70,40,0.5)' : 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: '0.2s' }}>{a.emoji}</button>)}</div>}
      {user?.first_name ? <div style={{ ...S.input, maxWidth: '280px', backgroundColor: 'transparent', border: 'none', fontSize: 22, fontWeight: 'bold' }}>Ник: {user.first_name}</div> : <input type="text" value={inNick} onChange={(e: any) => setInNick(e.target.value)} placeholder="Ник..." style={{ ...S.input, maxWidth: '280px' }} />}
      <Btn variant="primary" onClick={reg} disabled={proc} style={{ maxWidth: '280px' }}>Начать жизнь</Btn>
    </div>
  );

  return (
    <div style={pageStyle}>
      {maintenanceEnabled && maintenanceAdmin && maintenanceBypass && <div className="maintenance-testing-banner"><div><b>ТЕХРАБОТЫ · ТЕСТОВЫЙ ВХОД</b><span>Игра пока закрыта для остальных</span></div><Btn variant="primary" disabled={maintenanceBusy} onClick={() => void setMaintenance(false)}>{maintenanceBusy ? 'Открываем…' : 'Открыть для всех'}</Btn></div>}
      <Toast toast={toast} onClose={closeToast} />
      <header className="game-topbar">
        <div className="game-topbar-brand"><span className="game-topbar-mark">М</span><span><b>Монеторий</b><small>ИГРА, ГДЕ РЕШАЕШЬ ТЫ</small></span></div>
        <div className="game-topbar-actions">
          <div className="game-topbar-balance"><Coins size={16} /><AnimatedNumber value={money} /></div>
          <button type="button" aria-label="Настройки" onClick={() => setSettingsOpen(true)}><Settings size={18} /></button>
        </div>
      </header>
      <Suspense fallback={null}><DailyRewardModal app={app} /><AppModals app={app} /></Suspense>
      <Modal open={modifierOpen} onClose={() => setModifierOpen(false)}>
        <div style={{ fontSize: 40, marginBottom: 10 }}>{dayMod?.icon || '🔥'}</div>
        <h3 style={{ marginTop: 0, color: dayMod?.color || '#2f2a1d' }}>{dayMod?.name || 'Событие'}</h3>
        <p style={{ fontSize: 16 }}>{dayMod?.desc || 'Описание'}</p>
        <p style={{ color: '#6b5f45', fontSize: 12, marginBottom: 20 }}>Событие действует до полуночи по Москве.</p>
        <Btn variant="secondary" onClick={() => setModifierOpen(false)} style={{ background: '#e7d9b8', boxShadow: 'none', color: '#2f2a1d' }}>Понятно</Btn>
      </Modal>

      <Modal open={Boolean(workCaptchaImage)} onClose={() => {}} contentStyle={{ maxWidth: 360, textAlign: 'center' }}>
        <h3 style={{ margin: '0 0 8px' }}>Проверка активности</h3>
        <p style={{ color: 'var(--text-muted)', fontSize: 14, marginBottom: 14 }}>Введи цифры с картинки в том же порядке:</p>
        <img src={workCaptchaImage} alt="Пять цифр для проверки" width={160} height={44} style={{ display: 'block', margin: '0 auto 12px', borderRadius: 8, background: '#100b18' }} />
        <input
          aria-label="Код проверки"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={5}
          value={workCaptchaInput}
          onChange={event => setWorkCaptchaInput(event.target.value.replace(/[^1-5]/g, '').slice(0, 5))}
          onKeyDown={event => { if (event.key === 'Enter' && workCaptchaInput.length === 5 && !proc) void verifyWorkCaptcha(); }}
          placeholder="Пять цифр"
          style={{ width: '100%', padding: '12px 14px', borderRadius: 10, border: '1px solid var(--surface-line)', background: 'var(--surface-soft)', color: 'var(--text-main)', fontSize: 18, textAlign: 'center', letterSpacing: 6, marginBottom: 10 }}
        />
        {workCaptchaError && <p role="alert" style={{ color: '#ff7187', fontSize: 13, marginBottom: 10 }}>{workCaptchaError}</p>}
        <Btn variant="primary" disabled={proc || workCaptchaInput.length !== 5} onClick={() => void verifyWorkCaptcha()} style={{ width: '100%' }}>
          {proc ? 'Проверяем…' : 'Подтвердить'}
        </Btn>
      </Modal>

      <TabErrorBoundary tab={tab}>
      <Suspense fallback={<div className="loading">Загрузка…</div>}>
        <main className={`game-content-backplate${tab === 'home' ? ' game-home-backplate' : ''}`}>
        {tab === 'home' && <HomeTab app={app} />}
        {tab === 'cafe' && <CafeTab app={app} />}
        {tab === 'business' && <BusinessTab app={app} activeBiz={activeBiz} currentStock={currentStock} />}
        {tab === 'jobs' && <JobsTab app={app} />}
        {tab === 'shop' && <ShopTab app={app} />}
        {tab === 'market' && <MarketTab app={app} />}
        {tab === 'cases' && <CasesTab app={app} />}
        {tab === 'inventory' && <InventoryTab app={app} />}
        {tab === 'casino' && <CasinoTab app={app} />}
        {tab === 'bank' && <BankTab app={app} />}
        {tab === 'profile' && <ProfileTab app={app} />}
        {tab === 'family' && <FamilyTab app={app} />}
        {tab === 'black_market' && <BlackMarketTab app={app} />}
        {tab === 'season_pass' && <SeasonPassTab app={app} />}
        {tab === 'district_map' && <DistrictMapTab app={app} />}
        {tab === 'mining' && <MiningTab app={app} />}
        {tab === 'card_album' && <CardAlbumTab app={app} />}
        {tab === 'admin' && <AdminTab app={app} />}
        </main>
      </Suspense>
      </TabErrorBoundary>
      {tab !== 'admin' && <BottomNav app={app} />}
    </div>
  );
}
