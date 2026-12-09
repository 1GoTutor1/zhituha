import { Component, useState, useEffect, useRef, useMemo, lazy, Suspense, useCallback, type ReactNode } from 'react';
import { useTelegram } from './useTelegram';
import { supabase } from './supabaseClient';
import HomeChat from './HomeChat';
import { Send, ShieldAlert, Wrench, LoaderCircle, Settings, Coins } from 'lucide-react';
import { isUiSoundEnabled, playUiSound, setUiSoundEnabled, type UiSound } from './sound';
import { getMusicVolume, setMusicVolume, startBackgroundMusic, stopBackgroundMusic } from './backgroundMusic';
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
  const [musicVolume, setMusicVolumeState] = useState(getMusicVolume);
  const [vibrationEnabled, setVibrationEnabledState] = useState(isUiVibrationEnabled);

  const changeSoundEnabled = (enabled: boolean) => {
    setUiSoundEnabled(enabled);
    setSoundEnabledState(enabled);
  };
  const changeMusicVolume = (volume: number) => setMusicVolumeState(setMusicVolume(volume));
  const changeVibrationEnabled = (enabled: boolean) => {
    setUiVibrationEnabled(enabled);
    setVibrationEnabledState(enabled);
    if (enabled) hapticFeedback('light');
  };
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') startBackgroundMusic();
      else stopBackgroundMusic();
    };
    handleVisibility();
    document.addEventListener('pointerdown', startBackgroundMusic);
    document.addEventListener('keydown', startBackgroundMusic);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('pointerdown', startBackgroundMusic);
      document.removeEventListener('keydown', startBackgroundMusic);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);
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
  const [tab, setTab] = useState<'home' | 'shop' | 'inventory' | 'market' | 'business' | 'jobs' | 'cafe' | 'casino' | 'bank' | 'profile' | 'family' | 'black_market' | 'season_pass' | 'district_map' | 'mining' | 'cases' | 'card_album' | 'admin'>(() => new URLSearchParams(window.location.search).get('leaderboard') === 'level' ? 'market' : 'home');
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
  const [adminTab, setAdminTab] = useState<'players' | 'promos' | 'logs' | 'market' | 'growth'>('players');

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
      if (error) throw new Error(error.message);
      if (data?.error) throw new Error(data.error);
      setMoney(Number(data.money));
      setPhoneNumberRoll(data);
      setNumberSpinScreen({ type: 'phone', stage: 'stopping' });
      const cache = numberCollectionCache.current;
      if (cache.playerId === pid) {
        cache.generation++;
        cache.pending = null;
        if (cache.data && Date.now() - cache.updatedAt < 5_000) {
          const number = { id: data.number_id, number: data.number, estimated_value: data.estimated_value, is_active: false, created_at: new Date().toISOString() };
          const nextCollection = { ...cache.data, numbers: [number, ...(cache.data.numbers || []).filter((entry: any) => entry.id !== number.id)] };
          cache.data = nextCollection;
          cache.updatedAt = Date.now();
          setNumberCollection(nextCollection);
        } else {
          cache.updatedAt = 0;
        }
      }
    } catch (error) {
      setNumberSpinScreen(null);
      throw error;
    }
  });

  const sellPhoneNumber = (numberId: string) => action(async () => {
    const { data, error } = await supabase.rpc('sell_phone_number_to_state_rpc', { p_player_id: pid, p_number_id: numberId });
    if (error) throw new Error(error.message);
    if (data?.error) throw new Error(data.error);
    setMoney(Number(data.money));
    if (phoneNumberRoll?.number_id === numberId) {
      setPhoneNumberRoll(null);
      setNumberSpinScreen(null);
    }
    showMsg(`Номер продан государству · +${Number(data.price).toLocaleString('ru-RU')} ₽`);
    await refreshNumberCollection(true);
  });

  const activatePhoneNumber = (numberId: string) => action(async () => {
    const { data, error } = await supabase.rpc('activate_phone_number_rpc', { p_player_id: pid, p_number_id: numberId });
    if (error) throw new Error(error.message);
    if (data?.error) throw new Error(data.error);
    showMsg('Номер установлен на телефон');
    await refreshNumberCollection(true);
  });

  const spinCarPlate = () => action(async () => {
    setNumberSpinScreen({ type: 'car', stage: 'spinning' });
    try {
      const request = supabase.rpc('spin_car_plate_rpc', { p_player_id: pid });
      const [{ data, error }] = await Promise.all([request, new Promise(resolve => setTimeout(resolve, 850))]);
      if (error) throw new Error(error.message);
      if (data?.error) throw new Error(data.error);
      setMoney(Number(data.money));
      setCarPlateRoll(data);
      setNumberSpinScreen({ type: 'car', stage: 'stopping' });
      const cache = numberCollectionCache.current;
      if (cache.playerId === pid) {
        cache.generation++;
        cache.pending = null;
        cache.updatedAt = 0;
      }
    } catch (error) {
      setNumberSpinScreen(null);
      throw error;
    }
  });

  const resolveCarPlateRoll = (rollId: string, choice: 'keep' | 'activate' | 'sell') => action(async () => {
    const { data, error } = await supabase.rpc('resolve_car_plate_spin_rpc', { p_player_id: pid, p_roll_id: rollId, p_action: choice });
    if (error) throw new Error(error.message);
    if (data?.error) throw new Error(data.error);
    if (data.money != null) setMoney(Number(data.money));
    setCarPlateRoll(null);
    setNumberSpinScreen(null);
    showMsg(choice === 'sell' ? `Номер продан государству · +${Number(data.price).toLocaleString('ru-RU')} ₽` : choice === 'activate' ? `Номер ${data.plate} установлен на автомобиль` : 'Номер сохранён в коллекции');
    await refreshNumberCollection(true);
  });

  const activateCarNumber = (numberId: string) => action(async () => {
    const { data, error } = await supabase.rpc('activate_car_number_rpc', { p_player_id: pid, p_number_id: numberId });
    if (error) throw new Error(error.message);
    if (data?.error) throw new Error(data.error);
    showMsg(`Номер ${data.plate} установлен на автомобиль`);
    await refreshNumberCollection(true);
  });

  const sellCarNumber = (numberId: string) => action(async () => {
    const { data, error } = await supabase.rpc('sell_car_number_to_state_rpc', { p_player_id: pid, p_number_id: numberId });
    if (error) throw new Error(error.message);
    if (data?.error) throw new Error(data.error);
    setMoney(Number(data.money));
    showMsg(`Номер продан государству · +${Number(data.price).toLocaleString('ru-RU')} ₽`);
    await refreshNumberCollection(true);
  });

  const openNumberCase = async (caseId: string) => {
    if (lock.current) throw new Error('Подожди, выполняется другое действие');
    lock.current = true; setProc(true);
    try {
      const { data, error } = await supabase.rpc('open_number_case_rpc', { p_player_id: pid, p_case_id: caseId });
      if (error) throw new Error(error.message);
      if (data?.error) throw new Error(data.error);
      if (data.money != null) setMoney(Number(data.money));
      if (data.premium_balance != null) setPremiumBalance(Number(data.premium_balance));
      if (data.reward_type === 'plate') {
        const cache = numberCollectionCache.current;
        if (cache.playerId === pid && cache.data) {
          const nextNumber = { id: data.number_id, plate: data.plate, estimated_value: data.estimated_value, is_active: cache.data.car_plate === data.plate, created_at: new Date().toISOString() };
          const nextCollection = { ...cache.data, car_numbers: [nextNumber, ...(cache.data.car_numbers || []).filter((entry: any) => entry.id !== data.number_id)] };
          cache.data = nextCollection; cache.updatedAt = Date.now(); setNumberCollection(nextCollection);
        }
      }
      return data;
    } finally { lock.current = false; setProc(false); }
  };

  // Обновление ТОЛЬКО безопасных полей профиля игрока.
  // Деньги/энергия — исключительно через RPC change_stats.
  const listNumberMarketLot = (numberType: 'phone_number' | 'car_number', numberId: string, price: number) => action(async () => {
    if (!Number.isSafeInteger(price) || price < 1) throw new Error('Price must be a positive whole number');
    const { data, error } = await supabase.rpc('list_number_market_lot_rpc', {
      p_seller_id: pid,
      p_number_type: numberType,
      p_number_id: numberId,
      p_price: price,
      p_bonus_slots: dayMod?.type === 'market_slots' ? 2 : 0,
    });
    if (error) throw new Error(error.message);
    if (data?.error) throw new Error(data.error);
    if (numberType === 'phone_number' && phoneNumberRoll?.number_id === numberId) {
      setPhoneNumberRoll(null);
      setNumberSpinScreen(null);
    }
    await Promise.all([refreshNumberCollection(true), loadMarket()]);
    setMarketTab('items');
    setTab('market');
    showMsg('\u041d\u043e\u043c\u0435\u0440 \u0432\u044b\u0441\u0442\u0430\u0432\u043b\u0435\u043d \u043d\u0430 \u0440\u044b\u043d\u043e\u043a');
  });

  const SYNC_ALLOWED_FIELDS = ['nickname', 'gender', 'avatar_id', 'onboarding_step'];

  const sync = async (updates: any) => {
    if (!pid) return false;
    // has_car/has_house прилетают в camelCase из кода — нормализуем в колонки БД.
    const normalized: any = { ...updates };
    if ('has_car' in normalized && !('car_model' in normalized)) normalized.car_model = normalized.has_car;
    if ('has_house' in normalized && !('house_type' in normalized)) normalized.house_type = normalized.has_house;
    delete normalized.has_car;
    delete normalized.has_house;
    const safe: any = {};
    for (const key of SYNC_ALLOWED_FIELDS) {
      if (key in normalized) safe[key] = normalized[key];
    }
    if (Object.keys(safe).length === 0) return false;
    const { error } = await supabase.rpc('update_profile_rpc', { p_player_id: pid, p_updates: safe });
    if (error) throw new Error("Ошибка БД: " + error.message);
    return true;
  };

  const advanceTutorial = async (step: number) => { setOnboardStep(step); await sync({ onboarding_step: step }); };
  const skipTutorial = () => { advanceTutorial(onboardStep + 1); hapticFeedback('light'); };

  const checkCoffee = async () => {
    if (!pid || !brewEnd || brewEnd > Date.now()) return;
    setBrewEnd(0);
    setBLeft(0);
    showMsg('Кофе готов: можно пить!');
    hapticFeedback('heavy');
  };
  const pollMyBizs = async () => {
    if (!pid) return [];
    const { data } = await supabase.from('businesses')
      .select(BUSINESS_FIELDS)
      .eq('owner_id', pid);
    if (data) setMyBizs(data);
    return data || [];
  };

  const pollWorkers = async (businesses = myBizs) => {
    if (!pid) return;
    const businessIds = businesses.map((business: any) => String(business.id)).filter(Boolean);
    let query = supabase.from('business_workers')
      .select('id, business_id, player_id, player_name, role, salary');
    if (!boardOpen) {
      query = businessIds.length
        ? query.or(`player_id.eq.${pid},business_id.in.(${businessIds.join(',')})`)
        : query.eq('player_id', pid);
    }
    const { data, error } = await query;
    if (error || !data) return;
    setAllWorkers(data);
    setMyJob(data.find((worker: any) => worker.player_id === pid) || null);
  };

  const loadData = async (silent = false) => {
    if (lock.current && !silent) return;
    if (!silent) { setLoading(true); setProfileLookupFailed(false); }
    try {
      const uid = getUid(); setTgId(uid);
      if (!uid) return; // в Telegram без реального user.id данные не грузим

      // Ранняя проверка подписки (до основного экрана): читаем только is_subscribed,
      // снимаем loading и НЕ даём мелькнуть окну «Подпишись на канал», если игрок
      // уже подписан. Остальные данные дозагрузятся в основном запросе ниже.
      if (!silent && !user?.id) {
        setLoading(false);
      }
      
      // Загружаем только свои бизнесы и текущее место работы. Общий список
      // компаний и работников нужен лишь после открытия доски вакансий.
      const profileResponse = await fetch('/api/players', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'me', init_data: (window as any).Telegram?.WebApp?.initData || '' }),
      });
      const profileResult = await profileResponse.json();
      if (!profileResponse.ok) throw new Error(profileResult.error || 'Profile request failed');
      const d = profileResult.player;
      setProfileLookupFailed(false);
      if (!d) { if (user?.first_name) setInNick(user.first_name); return; }
      if (d.is_banned) { setIsBanned(true); setLoading(false); return; }
      if (profileResult.return_bonus?.granted) {
        showMsg('С возвращением! Начислено 5 000 ₽ и +15% к игровому заработку на 2 часа.');
      }
      const [myBRes, wRes] = await Promise.all([
        supabase.from('businesses').select(BUSINESS_FIELDS).eq('owner_id', d.id),
        supabase.from('business_workers')
          .select('id, business_id, player_id, player_name, role, salary')
          .eq('player_id', d.id)
      ]);
      const currentJob = wRes.data?.[0] || null;
      const employerRes = currentJob
        ? await supabase.from('businesses')
          .select('id, owner_id, owner_name, biz_type, business_name, worker_id, worker_name, coffee_balance, last_collected')
          .eq('id', currentJob.business_id)
          .maybeSingle()
        : null;

      setPid(d.id); setNick(d.nickname); setGender(d.gender); setAvatarId(d.avatar_id || 1);
      setRole(d.role || 'player'); setMoney(Number(d.money));
      setPhone(Number(d.phone_count) > 0); setHasCar(d.has_car || false); setCarModel(d.car_model || 'none'); setCarHealth(Number(d.car_health ?? 100));
      setNumberCollection((current: any) => ({ ...current, car_plate: d.has_car ? (d.car_plate || current.car_plate) : null }));
      setEnergy(Number(d.energy ?? 80)); setCurrentDistrict(d.current_district || 'center');
      setHasHouse(d.has_house || false); setHouseType(d.house_type || 'none');
      setRefBalance(Number(d.referral_balance) || 0); setDailyStreak(Number(d.daily_streak) || 0);
      setBoostEnd(Number(d.boost_end) || 0); setOnboardStep(Number(d.onboarding_step) || 0);
      setMarketSlots(Number(d.market_slots) || 3);
      setPremiumBalance(Number(d.premium_balance) || 0);
      setPremiumUntil(d.premium_until || '');
      setOwnedCosmetics(Array.isArray(d.owned_cosmetics) ? d.owned_cosmetics : []);
      setProfileFrame(d.profile_frame || '');
      setProfileBackground(d.profile_background || '');
      setCoffeeBonusUntil(d.coffee_bonus_until || '');
      setReturnBoostUntil(d.return_boost_until || '');
      if (profileResult.profession) setCareer(profileResult.profession);
      if (profileResult.profession_state_unavailable) {
        showMsg('Профиль и уровень сохранены, но состояние профессии не загрузилось. Повтори позже или проверь миграцию профессий.', true);
      }
      if (Array.isArray(profileResult.daily_missions)) setDailyMissions(profileResult.daily_missions);
      setBrewEnd(Number(d.brew_end) || 0);
      setTipBalance(Number(d.tip_balance) || 0);
      setIsSubscribed(d.is_subscribed !== false); // undefined -> true/false из БД, без мигания окна подписки

      // Показываем основной экран сразу после профиля; бизнесы и вакансии дозагружаются параллельно.
      if (!silent) setLoading(false);

      if (!silent) {
        const timeDiff = Date.now() - (Number(d.last_claim) || 0);
        if (timeDiff > 86400000) { 
           if (timeDiff > 172800000 && Number(d.daily_streak) !== 0) {
             setDailyStreak(0);
           }
           setIsDailyOpen(true);
        }
      }
      
      if (profileResult.referrals_count != null) setMyRefCount(Number(profileResult.referrals_count) || 0);
      
      if (myBRes.data) {
        setMyBizs(myBRes.data);
        setCarOrderEnd(Number(myBRes.data.find((x: any) => x.biz_type === 'salon')?.car_order_end) || 0);
        setBuildEnd(Number(myBRes.data.find((x: any) => x.biz_type === 'construction')?.build_end) || 0);
        setPhoneProdEnd(Number(myBRes.data.find((x: any) => x.biz_type === 'phone_factory')?.build_end) || 0);
      }
      setAllBiz(employerRes?.data ? [employerRes.data] : []);
      if (!pid) setAllWorkers(currentJob ? [currentJob] : []);
      setMyJob(currentJob);
    } catch (e) {
      console.error(e);
      if (!silent && !pid) setProfileLookupFailed(true);
      if (!silent) showMsg(e instanceof Error ? e.message : 'Не удалось загрузить профиль. Проверьте настройки Vercel.', true);
    } finally { if (!silent) setLoading(false); }
  };

  useEffect(() => {
    if (!pid) { setTaxiRide(null); return; }
    let active = true;
    void supabase.rpc('district_taxi_ride_state_rpc', { p_player_id: pid }).then(({ data, error }: any) => {
      if (active && !error) setTaxiRide(data?.ride || null);
    });
    return () => { active = false; };
  }, [pid]);

  useEffect(() => {
    if (!pid || !taxiRide?.id) return;
    const target = taxiRide.status === 'in_trip' ? taxiRide.completes_at : taxiRide.arrives_at;
    const delay = Math.max(0, new Date(target).getTime() - Date.now());
    const timer = window.setTimeout(async () => {
      try {
        const { data, error } = await supabase.rpc('district_taxi_finish_ride_rpc', {
          p_player_id: pid, p_ride_id: taxiRide.id,
        });
        if (error) throw error;
        if (data?.error) throw new Error(data.error);
        if (data?.completed) {
          setCurrentDistrict(data.current_district);
          setTaxiRide(null);
          showMsg(`Приехали: ${data.destination_name}. Поездка завершена.`);
          void loadData(true);
          return;
        }
        setTaxiRide((current: any) => current?.id === taxiRide.id
          ? { ...current, status: data.status || current.status,
            ...(data.status === 'in_trip' ? { completes_at: new Date(Date.now() + Number(data.remaining_ms || 10_000)).toISOString() }
              : { arrives_at: new Date(Date.now() + Number(data.remaining_ms || 5_000)).toISOString() }) }
          : current);
      } catch (error: any) {
        showMsg(error?.message || 'Не удалось обновить поездку', true);
        setTaxiRide((current: any) => current?.id === taxiRide.id
          ? { ...current, ...(current.status === 'in_trip'
            ? { completes_at: new Date(Date.now() + 3000).toISOString() }
            : { arrives_at: new Date(Date.now() + 3000).toISOString() }) }
          : current);
      }
    }, delay);
    return () => window.clearTimeout(timer);
  }, [pid, taxiRide?.id, taxiRide?.status, taxiRide?.arrives_at, taxiRide?.completes_at]);

  const requestTaxiRide = (destination: string, businessId: string, taxiClass: string) => action(async () => {
    const { data, error } = await supabase.rpc('district_taxi_order_rpc', {
      p_player_id: pid, p_destination: destination, p_business_id: businessId, p_class: taxiClass,
    });
    if (error) throw new Error(error.message);
    if (data?.error) throw new Error(data.error);
    setMoney(Number(data.money));
    setTaxiRide(data.ride);
    showMsg(`${data.ride.car_name} едет к тебе. Списание: ${data.ride.fare} ₽.`);
  });

  const loadLeaderboard = useCallback(async (force = false) => {
    const cache = marketLeaderboardCache.current;
    if (!force && cache.until > Date.now()) {
      setPlayers(cache.money);
      setReferralLeaderboard(cache.referrals);
      setReferralLeaderboardUnavailable(cache.referralsUnavailable);
      return;
    }
    if (force && cache.pending) await cache.pending;
    if (!cache.pending) {
      cache.pending = (async () => {
        const leaderboardResponse = await fetch('/api/players', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'leaderboard', init_data: (window as any).Telegram?.WebApp?.initData || '' }),
        });
        const leaderboard = await leaderboardResponse.json();
        if (leaderboardResponse.ok) cache.money = leaderboard.players || [];
        cache.referrals = Array.isArray(leaderboard.referrals) ? leaderboard.referrals : [];
        cache.referralsUnavailable = !leaderboardResponse.ok || leaderboard.referrals_unavailable === true;
        setPlayers(cache.money);
        setReferralLeaderboard(cache.referrals);
        setReferralLeaderboardUnavailable(cache.referralsUnavailable);
        if (leaderboardResponse.ok) cache.until = Date.now() + 60_000;
      })().finally(() => { cache.pending = null; });
    }
    await cache.pending;
  }, []);

  const loadMarket = async (force = false, includeLeaderboard = true) => {
    if (includeLeaderboard) await loadLeaderboard(force);
    const mRes = await supabase.from('market_items').select('*').order('created_at', { ascending: false });
    if (mRes.data) setMarket(mRes.data);
  };

  useEffect(() => { 
    if (user && (!isTgEnv || user.verified)) loadData();
    else if (!isTgEnv) setLoading(false);
  }, [user]);

  // Обновление профиля игрока (деньги/энергия/таймеры) — отдельный лёгкий запрос,
  // чтобы не тянуть ради этого все бизнесы.
  const refreshProfessionState = async () => {
    if (!pid) return;
    const { data, error } = await supabase.rpc('profession_state_rpc', { p_player_id: pid });
    if (error || data?.error) {
      console.error('Profession state refresh failed:', error?.message || data.error);
      return null;
    }
    if (data) setCareer((current: any) => ({ ...data, taxi_fleet: current?.taxi_fleet ?? data.taxi_fleet }));
    return data;
  };

  const refreshTaxiFleetState = async () => {
    if (!pid) return null;
    const { data, error } = await supabase.rpc('taxi_fleet_rpc', { p_player_id: pid });
    if (error || data?.error) {
      console.error('Taxi fleet refresh failed:', error?.message || data.error);
      return null;
    }
    if (data) setCareer((current: any) => ({ ...current, taxi_fleet: data }));
    return data;
  };

  const refreshProfile = async (includeProfession = false) => {
    if (!user?.id || !pid) return;
    const response = await fetch('/api/players', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: includeProfession ? 'me' : 'profile_refresh', init_data: (window as any).Telegram?.WebApp?.initData || '' }) });
    const result = await response.json();
    const data = response.ok ? result.player : null;
    if (!data) return;
    if (result.return_bonus?.granted) {
      showMsg('С возвращением! Начислено 5 000 ₽ и +15% к игровому заработку на 2 часа.');
    }
    if (result.profession) setCareer(result.profession);
    if (Array.isArray(result.daily_missions)) setDailyMissions(result.daily_missions);
    if (data.is_banned) { setIsBanned(true); return; }
    setMoney(Number(data.money));
    setRefBalance(Number(data.referral_balance) || 0); setTipBalance(Number(data.tip_balance) || 0);
    setBoostEnd(Number(data.boost_end) || 0); setBrewEnd(Number(data.brew_end) || 0);
    setCoffeeBonusUntil(data.coffee_bonus_until || '');
    setReturnBoostUntil(data.return_boost_until || '');
    // Имущество/слоты — чтобы после покупки/продажи телефона, машины, квартиры
    // цифры на экране сходились с БД без полного reload.
    setPhone(Number(data.phone_count) > 0);
    setHasCar(!!data.has_car); setCarModel(data.car_model || 'none'); setCarHealth(Number(data.car_health ?? 100));
    setEnergy(Number(data.energy ?? 0)); setCurrentDistrict(data.current_district || 'center');
    setHasHouse(!!data.has_house); setHouseType(data.house_type || 'none');
    setMarketSlots(Number(data.market_slots) || 3);
    setPremiumBalance(Number(data.premium_balance) || 0);
    setPremiumUntil(data.premium_until || '');
    setOwnedCosmetics(Array.isArray(data.owned_cosmetics) ? data.owned_cosmetics : []);
    setProfileFrame(data.profile_frame || '');
    setProfileBackground(data.profile_background || '');
    return data;
  };

  const donationAction = async (action: string, extra: Record<string, unknown> = {}) => {
    const response = await fetch('/api/donations', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, init_data: (window as any).Telegram?.WebApp?.initData || '', ...extra }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Ошибка донат-магазина');
    return result;
  };

  const buyStars = (packageId: string) => action(async () => {
    const result = await donationAction('create_invoice', { package_id: packageId });
    if (!tg?.openInvoice || !result.invoice_url) throw new Error('Открой игру в Telegram, чтобы оплатить Stars');
    tg.openInvoice(result.invoice_url, async (status: string) => {
      if (status === 'paid') {
        const expectedCredits: Record<string, number> = { starter: 50, popular: 250, big: 500 };
        const expectedBalance = premiumBalance + (expectedCredits[packageId] || 0);
        for (let attempt = 0; attempt < 6; attempt++) {
          await new Promise(resolve => setTimeout(resolve, 1000));
          let updated;
          try { updated = await refreshProfile(); } catch { /* Retry while Telegram delivers the payment webhook. */ }
          if (Number(updated?.premium_balance) >= expectedBalance) {
            showMsg('Stars получены! Жетоны начислены');
            return;
          }
        }
        showMsg('Оплата прошла. Баланс синхронизируется, зайди в игру чуть позже.');
      } else if (status === 'failed' || status === 'cancelled') {
        try { await donationAction('close_invoice', { order_id: result.order_id }); }
        catch (error) { console.error('Не удалось закрыть неоплаченный счёт:', error); }
        showMsg(status === 'failed' ? 'Платёж не прошёл. Новый счёт можно открыть сразу.' : 'Счёт закрыт. Новый можно открыть сразу.');
      }
    });
  });

  const donateAction = (actionType: string, extra: Record<string, unknown> = {}) => action(async () => {
    const result = await donationAction(actionType, extra);
    if (result.player) {
      setPremiumBalance(Number(result.player.premium_balance) || 0);
      setMoney(Number(result.player.money) || 0);
      setMarketSlots(Number(result.player.market_slots) || 3);
      setOwnedCosmetics(Array.isArray(result.player.owned_cosmetics) ? result.player.owned_cosmetics : []);
      setProfileFrame(result.player.profile_frame || '');
      setProfileBackground(result.player.profile_background || '');
      if (Object.prototype.hasOwnProperty.call(result.player, 'premium_until')) setPremiumUntil(result.player.premium_until || '');
    }
    showMsg(result.message || 'Готово!');
    if (actionType === 'purchase_autostock') await refreshBusinessOffers();
  });

  const refreshDailyMissions = async () => {
    if (!pid) return;
    const { data, error } = await supabase.rpc('daily_missions_state_rpc', { p_player_id: pid });
    if (!error && data && !data.error) setDailyMissions(data.missions || []);
  };

  // Обновляем полосу сразу после подтверждённого сервером действия.
  const advanceMissionProgress = (missionId: string, amount = 1) => {
    setDailyMissions(current => current.map(mission => mission.id === missionId
      ? { ...mission, progress: Math.min(Number(mission.target), Number(mission.progress) + amount) }
      : mission));
  };

  const loadBusinessCatalog = async () => {
    const { data, error } = await supabase.rpc('business_catalog_rpc', { p_player_id: pid });
    if (!error && data) setBusinessCatalog(data);
  };

  const travelToDistrict = (district: string) => action(async () => {
    const { data, error } = await supabase.rpc('district_travel_rpc', { p_player_id: pid, p_district: district });
    if (error) throw new Error(error.message);
    if (data?.error) throw new Error(data.error);
    setCurrentDistrict(data.current_district);
    setEnergy(Number(data.energy));
    if (data.personal_car_health != null) setCarHealth(Number(data.personal_car_health));
    showMsg(`Ты приехал: ${data.district_name} · −${data.energy_spent} энергии`);
  });

  useEffect(() => {
    if (tab === 'market') { loadMarket(); refreshMarketData(); }
    if (tab === 'business') refreshMarketData();
    if (tab === 'shop') { refreshProfile(); pollMyBizs(); }
    if (tab === 'inventory') {
      void Promise.all([refreshProfile(), refreshProfessionState(), refreshVehicleState()]);
      void pollMyBizs();
    }
    if (['business', 'jobs', 'cafe'].includes(tab)) {
      const refreshWorkData = async () => {
        const businesses = await pollMyBizs();
        await pollWorkers(businesses);
      };
      const refreshVisibleWorkData = () => {
        if (document.visibilityState !== 'visible') return;
        void refreshProfile();
        void refreshWorkData();
      };
      refreshVisibleWorkData();
      const int = setInterval(refreshVisibleWorkData, POLL);
      document.addEventListener('visibilitychange', refreshVisibleWorkData);
      return () => {
        clearInterval(int);
        document.removeEventListener('visibilitychange', refreshVisibleWorkData);
      };
    }
  }, [tab, pid, boardOpen]);

  useEffect(() => {
    if (onboardStep === 3 && tab === 'business') advanceTutorial(4);
    if (onboardStep === 4 && tab === 'market') advanceTutorial(5);
  }, [tab, onboardStep]);

  const finishOrder = async (biz: any, msg: string, notifyText: string) => {
    // Атомарно завершаем таймер бизнеса на сервере: списываем заказ/стройку на склад.
    // Возвращает true, если завершили впервые (защита от повторного срабатывания).
    try {
      const { data, error } = await supabase.rpc('finish_business_timer_rpc', { p_biz_id: biz.id, p_player_id: pid });
      if (error || !data || !data.success) return false;
      showMsg(msg, false, 'reward'); hapticFeedback('heavy'); loadData(true); sendNotification(notifyText);
      return true;
    } catch { return false; }
  };

  useEffect(() => {
    const int = setInterval(() => {
      const now = Date.now();
      if (brewEnd > 0) {
        const r = Math.max(0, Math.ceil((brewEnd - now) / 1000)); setBLeft(r);
        if (r === 0) checkCoffee();
      } else { setBLeft(0); }
      
      if (carOrderEnd > 0) {
        const r = Math.max(0, Math.ceil((carOrderEnd - now) / 1000)); setCarTimeLeft(r);
        if (r === 0) {
          setCarOrderEnd(0);
          const salon = myBizs.find(b => b.biz_type === 'salon');
          if (salon) {
            const s = getStock(salon); const model = s.current_model || 'lada'; const amount = s.order_amount || 1;
            const modelName = vehicleState.models.find((item: any) => item.model_id === model)?.model_name || model;
            finishOrder(salon,
              'Машины приехали!', `🚗 В автосалон приехали ${modelName} ×${amount}!`);
          }
        }
      } else { setCarTimeLeft(0); }

      if (buildEnd > 0) {
        const r = Math.max(0, Math.ceil((buildEnd - now) / 1000)); setBuildTimeLeft(r);
        if (r === 0) {
          setBuildEnd(0);
          const constr = myBizs.find(b => b.biz_type === 'construction');
          if (constr) {
            finishOrder(constr,
              'Дом построен!', `🏗 Дом построен! +${APARTMENTS_PER_BUILD} квартир.`);
          }
        }
      } else { setBuildTimeLeft(0); }

      if (phoneProdEnd > 0) {
        const r = Math.max(0, Math.ceil((phoneProdEnd - now) / 1000)); setPhoneProdTimeLeft(r);
        if (r === 0) {
          setPhoneProdEnd(0);
          const factory = myBizs.find(b => b.biz_type === 'phone_factory');
          if (factory) {
            const s = getStock(factory); const model = s.current_phone_model || 'button';
            const amount = model === 'button' ? BUTTON_BATCH_SIZE : SMARTPHONE_BATCH_SIZE;
            finishOrder(factory,
              'Партия готова!', `📱 Партия телефонов (${amount} шт.) готова!`);
          }
        }
      } else { setPhoneProdTimeLeft(0); }
    }, 1000);
    return () => clearInterval(int);
  }, [brewEnd, carOrderEnd, buildEnd, phoneProdEnd, pid, myBizs, vehicleState]);

  const selectGender = (g: 'male' | 'female') => { setSelG(g); setAvatarId(AVATARS.find(a => a.gender === g)?.id || 1); hapticFeedback('light'); };
  
  const reg = () => action(async () => {
    const final = user?.first_name || inNick;
    if (!final.trim() || !selG) return showMsg("Заполни поля!", true);
    let refBy = startParam ? (startParam.startsWith('ref_') ? startParam.split('_')[1] : startParam) : null;
    if (refBy === getUid()) refBy = null;
    
    const response = await fetch('/api/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        init_data: (window as any).Telegram?.WebApp?.initData || '',
        nickname: final,
        gender: selG,
        avatar_id: avatarId,
        referrer_id: refBy,
      }),
    });
    let result: any;
    try {
      result = await response.json();
    } catch {
      if (import.meta.env.DEV && response.status === 404) {
        throw new Error('Локальный Vite не запускает серверный /api/register. Для регистрации нужен backend через Vercel Dev.');
      }
      throw new Error('Сервер регистрации вернул пустой или некорректный ответ.');
    }
    if (!response.ok || !result.player) throw new Error(result.error || 'Не удалось создать аккаунт');
    const data = result.player;
    setPid(data.id); setNick(data.nickname || final); setGender(data.gender || selG); setAvatarId(data.avatar_id || avatarId);
    setMoney(Number(data.money) || 0);
    setCareer((current: any) => ({
      ...current,
      level: Math.max(1, Number(data.player_level) || 1),
      xp: Math.max(0, Number(data.player_xp) || 0),
      profession: data.active_profession || current.profession,
      unlocked: Array.isArray(data.unlocked_professions) && data.unlocked_professions.length
        ? data.unlocked_professions : current.unlocked,
    }));
    window.setTimeout(() => { void loadData(true); }, 0);
    if (result.referred) showMsg("Бонус +1000 монет за приглашение!");
  });

  const checkSubOnLoad = async () => {
    if (!user?.id) { setIsCheckingSub(false); setIsSubscribed(undefined); return; }
    setIsCheckingSub(true);
    setSubscriptionError('');
    try {
      const response = await fetch('/api/players', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'subscription_check', init_data: (window as any).Telegram?.WebApp?.initData || '' }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Проверка подписки временно недоступна');
      const subscribed = result.is_subscribed === true;
      setIsSubscribed(subscribed);
      return subscribed;
    } catch (error) {
      setIsSubscribed(undefined);
      setSubscriptionError(error instanceof Error ? error.message : 'Не удалось проверить подписку');
      return null;
    } finally { setIsCheckingSub(false); }
  };

  useEffect(() => { 
    if (user && (!isTgEnv || user.verified)) checkSubOnLoad();
    else if (!isTgEnv) { setIsCheckingSub(false); setIsSubscribed(undefined); setSubscriptionError(''); }
  }, [user]);

  const verifySubscription = async () => {
    if (!user?.id) return;
    hapticFeedback('medium');
    const subscribed = await checkSubOnLoad();
    if (subscribed === true) showMsg("Подписка подтверждена. Добро пожаловать!");
    else if (subscribed === false) showMsg("Подписка пока не найдена. Подпишись на канал и попробуй ещё раз.", true);
  };

  const drinkTutorialCoffee = () => action(async () => {
    await advanceTutorial(3);
    showMsg('Продолжаем обучение');
    hapticFeedback('light');
  });

  const claimTutorialReward = () => action(async () => {
    if (onboardStep !== 5) return;
    const { data, error } = await supabase.rpc('claim_tutorial_reward_rpc', { p_player_id: pid });
    if (error) throw error;
    if (data?.error) return showMsg(data.error, true);
    setMoney(Number(data.money)); setOnboardStep(6);
    showMsg("Туториал пройден! +2000 монет"); hapticFeedback('heavy');
  });

  const claimDaily = () => action(async () => {
    const { data, error } = await supabase.rpc('claim_daily_reward_rpc', { p_player_id: pid });
    if (error) throw error;
    if (data?.error) return showMsg(data.error, true);
    setDailyStreak(Number(data.daily_streak) || 0);
    setIsDailyOpen(false);
    if (typeof data.money === 'number') setMoney(data.money);
    if (typeof data.boost_end === 'number') setBoostEnd(data.boost_end);
    if (data.reward_type === 'money') showMsg(data.boost_awarded ? `Награда: +${data.reward_amount} монет и БУСТ x1.1!` : `Награда: +${data.reward_amount} монет!`, false, 'reward');
    else showMsg(`Награда: +${data.reward_amount} монет!`, false, 'reward');
    hapticFeedback('heavy');
  });

  const claimDailyMission = (missionId: string) => action(async () => {
    const { data, error } = await supabase.rpc('daily_mission_claim_rpc', { p_player_id: pid, p_mission_id: missionId });
    if (error) throw error;
    if (data?.error) throw new Error(data.error);
    setMoney(Number(data.money));
    showMsg(`Задание выполнено · +${Number(data.reward).toLocaleString('ru-RU')} ₽`, false, 'reward');
    await refreshDailyMissions();
  });
  const collectTaxi = () => action(async () => {
    const taxi = myBizs.find(b => b.biz_type === 'taxi');
    if (!taxi) return;
    const s = getStock(taxi); const cars = s.taxi_cars || [];
    if (!cars.length) return;

    // Доход, износ и last_claim считаются на сервере (защита от фрода времени/двойного сбора).
    const { data, error } = await supabase.rpc('taxi_collect_rpc', { p_biz_id: taxi.id, p_player_id: pid });
    if (error) throw new Error(error.message);
    if (data && data.error) return showMsg(data.error, true);
    if (data) {
      if (data.money != null) setMoney(Number(data.money));
      setMyBizs(prev => prev.map(b => b.id === taxi.id ? { ...b, stock: data.stock } : b));
      const taxNotice = Number(data.business_tax) > 0 ? ` · налог 13%: −${Number(data.business_tax).toLocaleString('ru-RU')} ₽` : '';
      showMsg(`Собрано ${Number(data.income).toLocaleString('ru-RU')} ₽${taxNotice}`, false, 'reward');
    }
  });

  const orderPhones = (model: 'button' | 'smartphone') => action(async () => {
    const factory = myBizs.find(b => b.biz_type === 'phone_factory');
    if (!factory || phoneProdEnd > 0) return showMsg("Производство уже идет!", true);
    // По дизайн-доку без Сборщика станок стоит (сервер тоже проверяет).
    if (!roleCount(factory.id, 'Сборщик')) return showMsg("Нужен хотя бы один сборщик!", true);

    // Цену партии, длительность и штрафы (Инженер) считает сервер (start_phone_order_rpc).
    const { data, error } = await supabase.rpc('start_phone_order_rpc', { p_biz_id: factory.id, p_player_id: pid, p_model: model });
    if (error) throw new Error(error.message);
    if (data && data.error) throw new Error(data.error);
    if (data) {
      setMoney(Number(data.money));
      setPhoneProdEnd(Number(data.build_end));
      setMyBizs(prev => prev.map(b => b.id === factory.id ? { ...b, build_end: Number(data.build_end) } : b));
      if (Number(data.fine) > 0) showMsg(`Нет инженера: x3 времени + ${data.fine}₽ простоя станка`, true);
    }
    showMsg(`Заказана партия: ${model === 'button' ? 'Кнопочные' : 'Смартфоны'}`); hapticFeedback('heavy');
  });

  // Сколько мест роли уже нанято в бизнесе (для проверки обязательных ролей на клиенте;
  // сервер всё равно перепроверяет в start_*_rpc).
  const roleCount = (bizId: string | undefined, role: string) =>
    allWorkers.filter(w => w.business_id === bizId && w.role === role).length;

  const purchaseBusinessLocation = (locationKey: string) => action(async () => {
    const { data, error } = await supabase.rpc('purchase_business_location_rpc', { p_player_id: pid, p_location_key: locationKey });
    if (error) throw new Error(error.message);
    if (data?.error) throw new Error(data.error);
    setMoney(Number(data.money));
    setActiveBizType(data.biz_type);
    setActiveBizId(data.business_id);
    showMsg(`${data.business_name} куплен за ${Number(data.price).toLocaleString('ru-RU')} ₽`);
    await Promise.all([loadData(true), loadBusinessCatalog()]);
  });

  const leaseBusinessLocation = (locationKey: string) => action(async () => {
    const { data, error } = await supabase.rpc('start_business_lease_rpc', { p_player_id: pid, p_location_key: locationKey });
    if (error) throw new Error(error.message);
    if (data?.error) throw new Error(data.error);
    setMoney(Number(data.money));
    setActiveBizType(data.biz_type);
    setActiveBizId(data.business_id);
    showMsg(`Аренда начата: внесено ${Number(data.down_payment).toLocaleString('ru-RU')} ₽`);
    await Promise.all([loadData(true), loadBusinessCatalog()]);
  });

  const finishBusinessLease = (businessId: string) => action(async () => {
    const { data, error } = await supabase.rpc('finish_business_lease_rpc', { p_player_id: pid, p_business_id: businessId });
    if (error) throw new Error(error.message);
    if (data?.error) throw new Error(data.error);
    setMoney(Number(data.money));
    showMsg(`Бизнес полностью выкуплен · оплачено ${Number(data.paid || 0).toLocaleString('ru-RU')} ₽`);
    await Promise.all([loadData(true), loadBusinessCatalog()]);
  });

  const refreshBusinessOffers = async () => {
    if (!pid) return;
    const { data: results, error } = await (supabase as any).rpcBatch([
      { name: 'business_shop_state_rpc' },
      { name: 'business_autostock_state_rpc' },
      { name: 'casino_business_state_rpc' },
    ]);
    if (!error && Array.isArray(results)) {
      const [shopResult, autostockResult, casinoResult] = results as any[];
      const data = shopResult.data;
      const autostock = autostockResult.data;
      const casinoBusiness = casinoResult.data;
      if (shopResult.error || !data) return;
      setBusinessOffers({ ...data, autostock: autostock?.businesses || [], casinoBusiness: casinoBusiness?.owned ? casinoBusiness : null });
      setCarHealth(Number(data.personal_car_health ?? 100));
    }
  };

  const upgradeCasinoBusiness = (businessId: string) => action(async () => {
    const { data, error } = await supabase.rpc('casino_business_upgrade_rpc', { p_player_id: pid, p_business_id: businessId });
    if (error || data?.error) {
      await Promise.all([refreshBusinessOffers(), pollMyBizs()]);
      throw new Error(error?.message || data.error);
    }
    showMsg(`Казино улучшено до уровня ${data.level} · доля ${data.share_percent}%`);
    await refreshBusinessOffers();
    await pollMyBizs();
  });

  const refreshVehicleState = async () => {
    if (!pid) return;
    const { data: results, error } = await (supabase as any).rpcBatch([
      { name: 'business_vehicle_state_rpc' },
      { name: 'player_garage_state_rpc' },
    ]);
    if (error || !Array.isArray(results)) {
      setVehicleState((current: any) => ({ ...current, garage: null, garageError: true }));
      return;
    }
    const [vehicleResult, garageResult] = results as any[];
    setVehicleState((current: any) => ({
      ...current, ...(!vehicleResult?.error ? vehicleResult?.data : {}),
      garage: garageResult?.error ? null : garageResult?.data,
      garageError: !!garageResult?.error || !garageResult?.data,
    }));
  };

  const refreshMarketData = async () => {
    if (!pid) return;
    const { data: results, error } = await (supabase as any).rpcBatch([
      { name: 'business_shop_state_rpc' },
      { name: 'business_autostock_state_rpc' },
      { name: 'casino_business_state_rpc' },
      { name: 'business_vehicle_state_rpc' },
      { name: 'player_garage_state_rpc' },
      { name: 'business_catalog_rpc' },
    ]);
    if (error || !Array.isArray(results)) return;
    const [shopResult, autostockResult, casinoResult, vehicleResult, garageResult, catalogResult] = results as any[];
    if (!shopResult?.error && shopResult?.data) {
      setBusinessOffers({
        ...shopResult.data,
        autostock: autostockResult?.error ? [] : autostockResult?.data?.businesses || [],
        casinoBusiness: !casinoResult?.error && casinoResult?.data?.owned ? casinoResult.data : null,
      });
      setCarHealth(Number(shopResult.data.personal_car_health ?? 100));
    }
    setVehicleState((current: any) => ({
      ...current, ...(!vehicleResult?.error ? vehicleResult?.data : {}),
      garage: garageResult?.error ? null : garageResult?.data,
      garageError: !!garageResult?.error || !garageResult?.data,
    }));
    if (!catalogResult?.error && catalogResult?.data) setBusinessCatalog(catalogResult.data);
  };

  const buyTaxiVehicle = (dealerId: string, modelId: string) => action(async () => {
    const taxi = myBizs.find(b => b.id === activeBizId && b.biz_type === 'taxi') || myBizs.find(b => b.biz_type === 'taxi');
    if (!taxi) throw new Error('Таксопарк не найден');
    const { data, error } = await supabase.rpc('taxi_purchase_vehicle_rpc', {
      p_player_id: pid, p_taxi_business_id: taxi.id, p_dealer_id: dealerId, p_model_id: modelId,
    });
    if (error) throw new Error(error.message);
    if (data?.error) throw new Error(data.error);
    setMyBizs(current => current.map(b => b.id === taxi.id ? {
      ...b, stock: { ...(b.stock || {}), taxi_cars: data.cars }, cash_balance: Number(data.taxi_cash),
    } : b));
    showMsg(`${data.model_name} куплен для автопарка за ${Number(data.price).toLocaleString('ru-RU')} ₽`);
    await refreshVehicleState();
  });

  const sellTaxiVehicle = (taxiBusinessId: string, carIndex: number) => action(async () => {
    const { data, error } = await supabase.rpc('taxi_sell_vehicle_rpc', {
      p_player_id: pid, p_taxi_business_id: taxiBusinessId, p_car_index: carIndex,
    });
    if (error) throw new Error(error.message);
    if (data?.error) throw new Error(data.error);
    setMyBizs(current => current.map(b => b.id === taxiBusinessId ? {
      ...b, stock: { ...(b.stock || {}), taxi_cars: data.cars }, cash_balance: Number(data.cash_balance),
    } : b));
    showMsg(`Машина продана в парк за ${Number(data.sale_price).toLocaleString('ru-RU')} ₽`);
  });

  const garageSetActive = (vehicleId: string) => action(async () => {
    const { data, error } = await supabase.rpc('garage_set_active_rpc', { p_player_id: pid, p_vehicle_id: vehicleId });
    if (error) throw new Error(error.message);
    if (data?.error) throw new Error(data.error);
    await Promise.all([refreshProfile(), refreshVehicleState(), refreshNumberCollection(true)]);
    showMsg('Машина выбрана для поездок');
  });

  const homeUpgrade = (targetType: string) => action(async () => {
    const { data, error } = await supabase.rpc('home_upgrade_rpc', { p_player_id: pid, p_target_type: targetType });
    if (error || data?.error) {
      await Promise.all([refreshProfile(), refreshVehicleState()]);
      throw new Error(error?.message || data.error);
    }
    setMoney(Number(data.money));
    setHouseType(data.house_type);
    await refreshVehicleState();
    showMsg(`Жильё улучшено · теперь в гараже ${data.garage_slots} места`);
  });

  const transferBusinessCash = (businessId: string, amount: number, direction: 'deposit' | 'withdraw') => action(async () => {
    if (!Number.isSafeInteger(amount) || amount < 1) throw new Error('Введи сумму целым числом больше нуля');
    const { data, error } = await supabase.rpc('business_cash_transfer_rpc', {
      p_player_id: pid, p_business_id: businessId, p_amount: amount, p_direction: direction,
    });
    if (error) throw new Error(error.message);
    if (data?.error) throw new Error(data.error);
    setMoney(Number(data.money));
    setMyBizs(current => current.map(b => b.id === businessId ? { ...b, cash_balance: Number(data.cash_balance) } : b));
    showMsg(direction === 'deposit' ? 'Деньги внесены в кассу бизнеса' : 'Деньги сняты из кассы бизнеса');
  });

  const buyBusinessProduct = (businessId: string, productId: string, quantity: number) => action(async () => {
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 20) throw new Error('Количество должно быть от 1 до 20');
    const { data, error } = await supabase.rpc('business_shop_buy_rpc', {
      p_player_id: pid, p_business_id: businessId, p_product_id: productId, p_quantity: quantity,
    });
    if (error) throw new Error(error.message);
    if (data?.error) throw new Error(data.error);
    setMoney(Number(data.money));
    if (data.energy != null) setEnergy(Number(data.energy));
    if (data.coffee_bonus_until) setCoffeeBonusUntil(data.coffee_bonus_until);
    const energyMessage = Number(data.energy_restored) > 0 ? ` · +${Number(data.energy_restored)} энергии` : '';
    const bonusMessage = data.coffee_bonus_until ? ` · +10% к заработку на ${Number(data.coffee_bonus_minutes)} мин` : '';
    showMsg(`${data.product_name} ×${data.quantity}: −${Number(data.total).toLocaleString('ru-RU')} ₽${energyMessage}${bonusMessage}`);
    await refreshBusinessOffers();
  });

  const restockBusinessProduct = (businessId: string, productId: string, quantity: number) => action(async () => {
    const { data, error } = await supabase.rpc('business_shop_restock_rpc', {
      p_player_id: pid, p_business_id: businessId, p_product_id: productId, p_quantity: quantity,
    });
    if (error) throw new Error(error.message);
    if (data?.error) throw new Error(data.error);
    setMyBizs(current => current.map(b => b.id === businessId ? { ...b, cash_balance: Number(data.cash_balance) } : b));
    const discountNote = Number(data.discount_percent) > 0
      ? ` · скидка ${Number(data.discount_percent)}% (−${Number(data.discount_amount).toLocaleString('ru-RU')} ₽)`
      : '';
    showMsg(`Закуплено ${Number(data.purchased_quantity ?? quantity)} шт. · списано ${Number(data.cost).toLocaleString('ru-RU')} ₽${discountNote} · на складе ${data.quantity} шт.`);
    await Promise.all([refreshBusinessOffers(), pollMyBizs()]);
  });

  const configureBusinessAutostock = (businessId: string, productId: string, threshold: number, refill: number, enabled: boolean) => action(async () => {
    const { data, error } = await supabase.rpc('business_autostock_configure_rpc', {
      p_player_id: pid, p_business_id: businessId, p_product_id: productId,
      p_threshold: threshold, p_refill_quantity: refill, p_enabled: enabled,
    });
    if (error) throw new Error(error.message);
    if (data?.error) throw new Error(data.error);
    showMsg(enabled ? 'Автопополнение настроено' : 'Автопополнение отключено');
    await refreshBusinessOffers();
  });

  const setBusinessProductPrice = (businessId: string, productId: string, price: number) => action(async () => {
    const { data, error } = await supabase.rpc('business_shop_set_price_rpc', {
      p_player_id: pid, p_business_id: businessId, p_product_id: productId, p_price: price,
    });
    if (error) throw new Error(error.message);
    if (data?.error) throw new Error(data.error);
    showMsg(`Цена сохранена: ${Number(data.retail_price).toLocaleString('ru-RU')} ₽`);
    await refreshBusinessOffers();
  });

  const repairPersonalCarAtShop = (shopId: string) => action(async () => {
    const { data, error } = await supabase.rpc('business_repair_personal_car_rpc', { p_player_id: pid, p_shop_id: shopId });
    if (error) throw new Error(error.message);
    if (data?.error) throw new Error(data.error);
    setMoney(Number(data.money)); setCarHealth(Number(data.car_health));
    showMsg(`Машина отремонтирована за ${Number(data.cost).toLocaleString('ru-RU')} ₽`);
  });

  const repairTaxiCarAtShop = (shopId: string, taxiBusinessId: string, carIndex: number) => action(async () => {
    const { data, error } = await supabase.rpc('business_repair_taxi_car_rpc', {
      p_player_id: pid, p_shop_id: shopId, p_taxi_business_id: taxiBusinessId, p_car_index: carIndex,
    });
    if (error) throw new Error(error.message);
    if (data?.error) throw new Error(data.error);
    setMyBizs(current => current.map(b => b.id === taxiBusinessId ? { ...b, stock: { ...(b.stock || {}), taxi_cars: data.cars }, cash_balance: Number(data.cash_balance) } : b));
    showMsg(`Машина таксопарка отремонтирована за ${Number(data.cost).toLocaleString('ru-RU')} ₽`);
    await refreshBusinessOffers();
  });

  const createBusinessAuction = (bizId: string, startingPrice: number) => action(async () => {
    if (!Number.isSafeInteger(startingPrice) || startingPrice < 1) throw new Error('Укажи начальную цену целым числом');
    const { data, error } = await supabase.rpc('create_business_auction_rpc', { p_player_id: pid, p_biz_id: bizId, p_starting_price: startingPrice });
    if (error) throw new Error(error.message);
    if (data?.error) throw new Error(data.error);
    showMsg(`Бизнес выставлен на торги на 24 часа · от ${Number(data.starting_price).toLocaleString('ru-RU')} ₽`);
    await loadBusinessCatalog();
  });

  const bidBusinessAuction = (auctionId: string, bid: number) => action(async () => {
    if (!Number.isSafeInteger(bid) || bid < 1) throw new Error('Укажи ставку целым числом');
    const { data, error } = await supabase.rpc('bid_business_auction_rpc', { p_player_id: pid, p_auction_id: auctionId, p_bid: bid });
    if (error) throw new Error(error.message);
    if (data?.error) throw new Error(data.error);
    showMsg(`Ставка ${Number(data.highest_bid).toLocaleString('ru-RU')} ₽ принята`);
    await Promise.all([refreshProfile(), loadBusinessCatalog()]);
  });

  const sellBusiness = (biz: any) => action(async () => {
    if (!window.confirm("Продать бизнес за 50%?")) return;
    const { data, error } = await supabase.rpc('sell_business_to_state_rpc', { p_player_id: pid, p_biz_id: biz.id });
    if (error) throw new Error(error.message);
    if (data && data.error) throw new Error(data.error);
    showMsg(`Бизнес продан государству за ${Number(data?.refund ?? 0).toLocaleString('ru-RU')} ₽`); loadData(true); loadBusinessCatalog(); loadMarket();
  });

  const cancelLot = (item: any) => action(async () => {
    if (!window.confirm("Снять лот?")) return;
    // Возврат товара на склад/в инвентарь делает сервер внутри cancel_lot_rpc (после p_add_stock).
    const { data, error } = await supabase.rpc('cancel_lot_rpc', { p_player_id: pid, p_item_id: item.id, p_add_stock: true });
    if (error) throw new Error(error.message);
    if (data && data.error) throw new Error(data.error);

    if (data.item_type === 'phone_number' || data.item_type === 'car_number') {
      await Promise.all([refreshNumberCollection(true), loadMarket()]);
      showMsg('\u041d\u043e\u043c\u0435\u0440 \u0432\u0435\u0440\u043d\u0443\u0442 \u0432 \u043a\u043e\u043b\u043b\u0435\u043a\u0446\u0438\u044e');
      return;
    }

    await Promise.all([refreshProfile(), refreshVehicleState(), refreshNumberCollection(true), pollMyBizs(), loadMarket()]);
    showMsg(data.returned_to_garage ? 'Машина вернулась в гараж!' : 'Лот снят, имущество возвращено');
  });

  const adminDeleteMarketLot = (item: any) => action(async () => {
    if (!window.confirm(`Удалить лот игрока ${item.seller_name || 'без имени'}? Выставленная вещь вернётся владельцу.`)) return;
    const { data, error } = await supabase.rpc('admin_delete_market_lot_rpc', {
      p_admin_id: pid,
      p_item_id: item.id,
    });
    if (error) throw new Error(error.message);
    if (data?.error) throw new Error(data.error);
    setMarket((current: any[]) => current.filter((lot) => lot.id !== item.id));
    if (data.item_returned === false) {
      showMsg(data.warning || 'Лот удалён, но товар не удалось вернуть: склад продавца больше не существует.', true);
    } else {
      showMsg('Лот удалён, вещь возвращена продавцу');
    }
  });

  const orderCar = (model: string, amount: number) => action(async () => {
    const salon = myBizs.find(b => b.id === activeBizId && b.biz_type === 'salon') || myBizs.find(b => b.biz_type === 'salon');
    if (!salon || carOrderEnd > 0) return showMsg("У тебя уже едут машины!", true);
    // По дизайн-доку без Механика заказ не оформить (сервер тоже проверяет).
    if (!roleCount(salon.id, 'Механик')) return showMsg("Нужен хотя бы один механик!", true);

    // Цену партии, время (15/45 мин) и штрафы (Продавец) считает сервер (start_car_order_rpc).
    const { data, error } = await supabase.rpc('start_car_order_rpc', { p_biz_id: salon.id, p_player_id: pid, p_model: model, p_amount: amount });
    if (error) throw new Error(error.message);
    if (data && data.error) throw new Error(data.error);
    if (data) {
      setMyBizs(prev => prev.map(b => b.id === salon.id ? { ...b, cash_balance: Number(data.cash_balance) } : b));
      setCarOrderEnd(Number(data.car_order_end));
      if (Number(data.fine) > 0) showMsg(`Нет продавца: x3 времени + ${data.fine}₽ таможни`, true);
    }
    const modelName = vehicleState.models.find((item: any) => item.model_id === model)?.model_name || model;
    showMsg(`Заказ: ${modelName} ×${amount}`); hapticFeedback('heavy');
    await Promise.all([pollMyBizs(), refreshVehicleState()]);
  });

  const startBuild = () => action(async () => {
    const constr = myBizs.find(b => b.biz_type === 'construction');
    if (!constr || buildEnd > 0) return showMsg("Стройка уже идет!", true);
    // По дизайн-доку без Строителя стройка не запускается (сервер тоже проверяет).
    if (!roleCount(constr.id, 'Строитель')) return showMsg("Нужен хотя бы один строитель!", true);

    // Стоимость (350к), время (база 1 час) и штраф без Прораба считает сервер (start_build_rpc).
    const { data, error } = await supabase.rpc('start_build_rpc', { p_biz_id: constr.id, p_player_id: pid });
    if (error) throw new Error(error.message);
    if (data && data.error) throw new Error(data.error);
    if (data) {
      setMoney(Number(data.money));
      setBuildEnd(Number(data.build_end));
      setMyBizs(prev => prev.map(b => b.id === constr.id ? { ...b, build_end: Number(data.build_end) } : b));
      if (Number(data.fine) > 0) showMsg(`Нет прораба: x3 времени + ${data.fine}₽/час простоя`, true);
    }
    showMsg("Стройка началась!"); hapticFeedback('heavy');
  });

  const work = () => action(async () => {
    const { data, error } = await supabase.rpc('work_rpc', { p_player_id: pid });
    if (error) throw error;
    if (data?.captcha_required) {
      const image = String(data.captcha_image || '');
      if (!image.startsWith('data:image/svg+xml;base64,')) {
        showMsg('Защита CAPTCHA ещё не обновлена на сервере. Обнови приложение позже.', true);
        return;
      }
      setWorkCaptchaImage(image);
      setWorkCaptchaInput('');
      setWorkCaptchaError('');
      return;
    }
    if (data?.ignored) return;
    if (data?.blocked) return showMsg('Слишком много неверных ответов. Подожди минуту.', true);
    if (data?.error) return showMsg(data.error, true);
    setMoney(Number(data.money));
    if (data.energy != null) setEnergy(Number(data.energy));
    if (data.level != null) {
      setCareer((current: any) => ({
        ...current,
        level: Number(data.level),
        xp: Number(data.xp) || 0,
        xp_to_next: Number(data.xp_to_next) || current.xp_to_next,
        unlocked: Array.isArray(data.unlocked) ? data.unlocked : current.unlocked,
      }));
    }
    window.dispatchEvent(new CustomEvent('zhituha:work-reward', { detail: Number(data.work_pay) }));
    advanceMissionProgress('work_5');
    hapticFeedback('medium');
    // The action and mission progress commit together; update the visible count immediately.
    if (onboardStep === 0) { if (tutorialWorkClicks >= 2) { setTutorialWorkClicks(0); await advanceTutorial(1); } else setTutorialWorkClicks(c => c + 1); }
  });

  const verifyWorkCaptcha = () => action(async () => {
    const { data, error } = await supabase.rpc('verify_work_captcha_rpc', {
      p_player_id: pid,
      p_code: workCaptchaInput,
    });
    if (error) throw error;
    if (data?.captcha_required && data?.captcha_image) {
      setWorkCaptchaImage(String(data.captcha_image));
      setWorkCaptchaInput('');
      setWorkCaptchaError('Код неверный или истёк. Введи новый.');
      return;
    }
    if (data?.captcha_required) {
      setWorkCaptchaImage('');
      setWorkCaptchaInput('');
      showMsg('Защита CAPTCHA ещё не обновлена на сервере. Обнови приложение позже.', true);
      return;
    }
    if (data?.blocked) {
      setWorkCaptchaImage('');
      setWorkCaptchaInput('');
      setWorkCaptchaError('');
      showMsg('Слишком много неверных ответов. Подожди минуту.', true);
      return;
    }
    if (data?.error || !data?.success) {
      setWorkCaptchaImage('');
      setWorkCaptchaError('');
      showMsg('Проверка истекла. Нажми «Работать» ещё раз.', true);
      return;
    }
    setWorkCaptchaImage('');
    setWorkCaptchaInput('');
    setWorkCaptchaError('');
    window.setTimeout(() => work(), 0);
  });

  const selectProfession = (profession: string) => action(async () => {
    const { data, error } = await supabase.rpc('select_profession_rpc', { p_player_id: pid, p_profession: profession });
    if (error) throw error;
    if (data?.error) throw new Error(data.error);
    setCareer((current: any) => ({ ...current, profession: data.profession }));
    showMsg('Профессия выбрана');
  });

  const selectTaxiCar = (carIndex: number) => action(async () => {
    const { data, error } = await supabase.rpc('select_taxi_car_rpc', { p_player_id: pid, p_car_index: carIndex });
    if (error) throw error;
    if (data?.error) throw new Error(data.error);
    setCareer((current: any) => ({ ...current, taxi_fleet: data.fleet }));
    showMsg('Машина выбрана для смены');
  });

  const repairTaxiDriverCar = (carIndex: number, shopId: string) => action(async () => {
    const { data, error } = await supabase.rpc('taxi_driver_repair_rpc', {
      p_player_id: pid, p_shop_id: shopId, p_car_index: carIndex,
    });
    if (error) throw error;
    if (data?.error) throw new Error(data.error);
    if (data.money != null) setMoney(Number(data.money));
    if (data.fleet) setCareer((current: any) => ({ ...current, taxi_fleet: data.fleet }));
    showMsg(`Машина восстановлена до 100% за ${Number(data.cost).toLocaleString('ru-RU')} ₽`);
  });

  const startProfessionCycle = () => action(async () => {
    const { data, error } = await supabase.rpc('start_profession_cycle_rpc', { p_player_id: pid });
    if (error) throw error;
    if (data?.pending_reward) {
      setCareer((current: any) => ({ ...current, pending_reward: data.pending_reward }));
      showMsg('Нашёл незабранный результат смены — выбери, что с ним сделать.');
      return;
    }
    if (data?.active_cycle) {
      setCareer((current: any) => ({ ...current, active_cycle: data.active_cycle }));
      return;
    }
    if (data?.error) throw new Error(data.error);
    setCareer((current: any) => ({ ...current, active_cycle: data.active_cycle }));
    hapticFeedback('medium');
  });

  const completeProfessionCycle = async () => {
    const { data, error } = await supabase.rpc('finish_profession_cycle_rpc', { p_player_id: pid });
    if (error) throw error;
    if (data?.error) {
      if (data.pending_reward) {
        setCareer((current: any) => ({ ...current, pending_reward: data.pending_reward }));
        showMsg('Нашёл незабранный результат смены — выбери, что с ним сделать.');
        return;
      }
      const remainingSeconds = Number(data.remaining_seconds);
      if (data.error === 'Работа ещё выполняется' && Number.isFinite(remainingSeconds) && remainingSeconds > 0) {
        setCareer((current: any) => current.active_cycle
          ? { ...current, active_cycle: { ...current.active_cycle, actions_done: 3,
              completes_at: new Date(Date.now() + remainingSeconds * 1000).toISOString() } }
          : current);
        showMsg(`Смена почти готова. Заберу результат автоматически через ${remainingSeconds} сек.`);
        if (professionFinishRetry.current != null) window.clearTimeout(professionFinishRetry.current);
        professionFinishRetry.current = window.setTimeout(() => {
          professionFinishRetry.current = null;
          void action(completeProfessionCycle);
        }, (remainingSeconds + 1) * 1000);
        return;
      }
      throw new Error(data.error);
    }
    if (professionFinishRetry.current != null) {
      window.clearTimeout(professionFinishRetry.current);
      professionFinishRetry.current = null;
    }
    advanceMissionProgress('profession_1');
    advanceMissionProgress('work_5');
    if (data.money != null) setMoney(Number(data.money));
    await Promise.all([
      refreshProfessionState(),
      career.profession === 'taxi' ? refreshTaxiFleetState() : Promise.resolve(null),
    ]);
    if (data.pending_reward) {
      showMsg('Находка готова — выбери, что с ней сделать');
      hapticFeedback('heavy');
    } else {
      const dailyBonus = Number(data.daily_bonus_percent) > 0 ? ' · бонус дня +20%' : '';
      showMsg(`+${data.cash_reward} ₽ и ${data.xp_gained} XP${dailyBonus}`, false, 'reward');
      hapticFeedback('heavy');
    }
    if (onboardStep === 0) await advanceTutorial(1);
  };

  const stepProfessionCycle = (step: number) => action(async () => {
    const { data, error } = await supabase.rpc('profession_step_rpc', { p_player_id: pid, p_step: step });
    if (error) throw error;
    if (data?.error) throw new Error(data.error);
    setCareer((current: any) => ({ ...current, active_cycle: {
      ...current.active_cycle,
      actions_done: data.actions_done,
      ...(data.completes_at ? { completes_at: data.completes_at } : {}),
    } }));
    const professionSounds: Record<string, UiSound> = { miner: 'mine', lumberjack: 'woodcut', fisherman: 'fishing', farmer: 'harvest', courier: 'delivery', taxi: 'taxi' };
    playUiSound(professionSounds[career.profession] || 'tap');
    hapticFeedback(step === 3 ? 'medium' : 'light');
    if (data.actions_done === 3) await completeProfessionCycle();
  });

  const finishProfessionCycle = () => action(completeProfessionCycle);
  const claimProfessionReward = (choice: 'inventory' | 'sell') => action(async () => {
    const { data, error } = await supabase.rpc('claim_profession_reward_rpc', { p_player_id: pid, p_choice: choice });
    if (error) throw error;
    if (data?.error) throw new Error(data.error);
    await refreshProfessionState();
    if (choice === 'sell') setMoney(Number(data.money));
    if (choice === 'inventory') {
      try { localStorage.setItem('zhituha_inventory_new', '1'); } catch { /* Storage may be disabled. */ }
      window.dispatchEvent(new Event('zhituha:inventory-new'));
    }
    const item = data.item;
    showMsg(choice === 'sell' ? `${item?.item_name || 'Предмет'} продан за ${data.proceeds} ₽` : `${item?.item_name || 'Предмет'} отправлен в инвентарь`, false, 'reward');
    hapticFeedback('heavy');
    if (onboardStep === 1) await advanceTutorial(2);
  });

  const sellInventory = (itemId: string, quantity: number) => action(async () => {
    const { data, error } = await supabase.rpc('sell_inventory_rpc', { p_player_id: pid, p_item_id: itemId, p_quantity: quantity });
    if (error) throw error;
    if (data?.error) throw new Error(data.error);
    setMoney(Number(data.money));
    advanceMissionProgress('sell_1');
    await refreshProfessionState();
    showMsg(`Продано за ${Number(data.proceeds).toLocaleString('ru-RU')} ₽`, false, 'reward');
  });

  const buyCoffee = (cafe: any) => action(async () => {
    const { data, error } = await supabase.rpc('buy_coffee_rpc', { p_buyer_id: pid, p_cafe_id: cafe.id });
    if (error) throw new Error(error.message);
    if (data && data.error) throw new Error(data.error);
    
    setBrewEnd(data.brew_end);
    if (data.money != null) setMoney(Number(data.money)); // деньги списывает сервер — синхронизируем баланс сразу
    setMyBizs(current => current.map(b => b.id === cafe.id
      ? { ...b, coffee_balance: Number(b.coffee_balance || 0) + Number(data.owner_share || 0) }
      : b));
    const ownCafeRole = allWorkers.find((worker: any) => worker.business_id === cafe.id && worker.player_id === pid)?.role;
    if (ownCafeRole === 'Бариста') setTipBalance(current => current + 60);
    else if (ownCafeRole === 'Помощник бариста') setTipBalance(current => current + 30);
    else if (!allWorkers.some((worker: any) => worker.business_id === cafe.id && worker.player_id === pid)) {
      // If the worker list is stale, reconcile the tip wallet once.
      void refreshProfile();
    }
    showMsg(`Кофе готовится (15 сек)...`); hapticFeedback('heavy');
  });

  const collect = () => action(async () => {
    const coffeeBiz = myBizs.find(b => b.biz_type === 'coffee');
    if (!coffeeBiz?.coffee_balance) return;
    // Сервер атомарно: начисляет кассу игроку, обнуляет coffee_balance, возвращает сумму.
    const { data, error } = await supabase.rpc('collect_coffee_cash_rpc', { p_biz_id: coffeeBiz.id, p_player_id: pid });
    if (error) throw new Error(error.message);
    if (data && data.error) throw new Error(data.error);
    if (data) {
      setMoney(Number(data.money));
      setMyBizs(prev => prev.map(b => b.id === coffeeBiz.id ? { ...b, coffee_balance: 0 } : b));
      showMsg(`Собрано ${data.collected}`, false, 'reward'); hapticFeedback('medium');
    }
  });

  const upgradeBusinessPassive = (bizId: string) => action(async () => {
    const isLeased = businessCatalog?.locations?.some((location: any) =>
      String(location.business_id) === String(bizId) && location.lease_active
    );
    const rpcName = isLeased ? 'upgrade_leased_business_passive_rpc' : 'upgrade_business_passive_rpc';
    const { data, error } = await supabase.rpc(rpcName, { p_biz_id: bizId, p_player_id: pid });
    if (error) throw new Error(error.message);
    if (data?.error) throw new Error(data.error);
    setMoney(Number(data.money));
    setMyBizs(prev => prev.map(b => b.id === bizId ? {
      ...b,
      passive_level: Number(data.level),
      passive_balance: Number(data.passive_balance),
      passive_updated_at: data.passive_updated_at,
      ...(data.cash_balance != null ? { cash_balance: Number(data.cash_balance) } : {}),
    } : b));
    showMsg(`Пассивный доход улучшен до уровня ${data.level}!`);
  });

  const collectBusinessPassive = (bizId: string) => action(async () => {
    const { data, error } = await supabase.rpc('collect_business_passive_rpc', { p_biz_id: bizId, p_player_id: pid });
    if (error) throw new Error(error.message);
    if (data?.error) throw new Error(data.error);
    setMoney(Number(data.money));
    setMyBizs(prev => prev.map(b => b.id === bizId ? { ...b, passive_balance: 0, passive_updated_at: data.passive_updated_at } : b));
    showMsg(`Пассивный доход собран: ${Number(data.collected).toLocaleString('ru-RU')} ₽`, false, 'reward');
  });

  const hire = (bizId: string, roleName: string, salary: number) => action(async () => {
    if (myJob) return showMsg("Вы уже работаете", true);
    const { data, error } = await supabase.rpc('hire_worker_rpc', { p_player_id: pid, p_player_name: nick, p_business_id: bizId, p_role: roleName, p_salary: salary });
    if (error) throw new Error(error.message);
    if (data && data.error) {
      if (/business not found|бизнес не найден/i.test(String(data.error))) {
        const [businesses, workers] = await Promise.all([
          supabase.from('businesses').select('id, owner_id, owner_name, biz_type, business_name, worker_id, worker_name, coffee_balance, last_collected'),
          supabase.from('business_workers').select('id, business_id, player_id, player_name, role, salary'),
        ]);
        if (!businesses.error && !workers.error) {
          setAllBiz(businesses.data || []);
          setAllWorkers(workers.data || []);
        }
        showMsg('Эта вакансия уже закрыта. Список обновлён.', true);
        return;
      }
      throw new Error(data.error);
    }
    const hiredWorker = data?.workers?.find((worker: any) => worker.player_id === pid);
    if (hiredWorker) setMyJob(hiredWorker);
    if (Array.isArray(data?.workers)) setAllWorkers((current) => [...current.filter((worker) => worker.business_id !== bizId), ...data.workers]);
    if (roleName === 'Водитель') {
      const { data: taxiFleet, error: taxiFleetError } = await supabase.rpc('taxi_fleet_rpc', { p_player_id: pid });
      if (!taxiFleetError && taxiFleet && !taxiFleet.error) {
        setCareer((current: any) => ({ ...current, taxi_fleet: taxiFleet }));
      }
    }
    showMsg("Вы устроены!"); setBoardOpen(false); hapticFeedback('medium');
    await pollWorkers();
  });

  const fire = (workerId: string) => action(async () => {
    const { data, error } = await supabase.rpc('fire_worker_rpc', { p_worker_id: workerId, p_player_id: pid });
    if (error) throw new Error(error.message);
    if (data && data.error) throw new Error(data.error);
    setAllWorkers(data.workers || []);
    showMsg("Сотрудник уволен."); hapticFeedback('heavy');
  });

  const quit = () => action(async () => {
    if (!myJob) return;
    const { data, error } = await supabase.rpc('quit_job_rpc', { p_player_id: pid });
    if (error) throw new Error(error.message);
    if (data && data.error) throw new Error(data.error);
    setMyJob(null); 
    setAllWorkers((current) => current.filter((worker) => worker.player_id !== pid));
    setQuitOpen(false); setBoardOpen(false); showMsg("Вы уволились."); hapticFeedback('heavy');
  });

  const buyPhone = (buy: boolean) => action(async () => {
    if (buy) return showMsg('Телефоны производит телефонный цех — ищи их на рынке.', true);
    const { data, error } = await supabase.rpc('buy_phone_rpc', { p_player_id: pid, p_is_buying: buy });
    if (error) throw error;
    if (data && data.error) throw new Error(data.error);
    
    setMoney(data.money);
    setMarketSlots(data.market_slots);
    setPhone(buy);
    showMsg(buy ? "Куплено! +1 слот" : `Сдан за 1400`); hapticFeedback('heavy');
  });

  const listItem = () => action(async () => {
    const p = Number(sellPrice); 
    if (isNaN(p) || p <= 0) return showMsg("Неверная цена", true);
    if (!sellItemData || sellItemData === 'none') return showMsg("Неверный предмет", true);
    if (!sellSource) return showMsg("Не выбран источник", true);

    const { data, error } = await supabase.rpc('list_item_rpc', {
      p_seller_id: pid, p_item_type: sellItemType, p_item_data: sellItemData, p_price: p, p_source: sellSource, p_bonus_slots: dayMod?.type === 'market_slots' ? 2 : 0
    });
    if (error) throw new Error(error.message);
    if (data && data.error) throw new Error(data.error);

    setSellOpen(false); setSellSource(null);
    if (tab !== 'market') setTab('market');
    else void loadMarket();
    showMsg("Выставлено!"); hapticFeedback('medium');
    await Promise.all([refreshProfile(), pollMyBizs(), refreshVehicleState(), refreshNumberCollection(true)]);
  });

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
    settingsOpen, setSettingsOpen, soundEnabled, changeSoundEnabled, musicVolume, changeMusicVolume, vibrationEnabled, changeVibrationEnabled,
    bugOpen, setBugOpen, bugText, setBugText, submitBug, resetGame, quickBuyBiz, upgradeBusinessPassive, collectBusinessPassive, businessCatalog, loadBusinessCatalog, purchaseBusinessLocation, leaseBusinessLocation, finishBusinessLease, createBusinessAuction, bidBusinessAuction, activeBizId, setActiveBizId,
    career, selectProfession, selectTaxiCar, repairTaxiDriverCar, startProfessionCycle, stepProfessionCycle, finishProfessionCycle, claimProfessionReward, sellInventory,
    adminDeleteMarketLot, loadMarket, loadLeaderboard
  }), [
    user, tg, startParam, proc, toast, tab, nick, money, phone, hasCar, carModel, energy, currentDistrict, taxiRide, requestTaxiRide, hasHouse, houseType, refBalance, tipBalance, myRefCount, myBizs, activeBizType, chooseBizType, activeBizId, businessCatalog, loadBusinessCatalog, purchaseBusinessLocation, leaseBusinessLocation, finishBusinessLease, createBusinessAuction, bidBusinessAuction, vehicleState, refreshVehicleState, garageSetActive, homeUpgrade, buyTaxiVehicle, sellTaxiVehicle, carOrderEnd, carTimeLeft, buildEnd, buildTimeLeft, phoneProdEnd, phoneProdTimeLeft, marketTab, businessOffers, refreshBusinessOffers, upgradeCasinoBusiness, buyBusinessProduct, restockBusinessProduct, setBusinessProductPrice, configureBusinessAutostock, transferBusinessCash, repairPersonalCarAtShop, repairTaxiCarAtShop, carHealth, players, referralLeaderboard, referralLeaderboardUnavailable, market, myJob, allWorkers, allBiz, selCafe, boardOpen, sellOpen, sellPrice, sellItemType, sellItemData, sellSource, quitOpen, refOpen, refreshProfile, avatarId, tgId, selG, inNick, brewEnd, bLeft, coffeeBonusUntil, returnBoostUntil, pid, onboardStep, tutorialWorkClicks, marketSlots, premiumBalance, premiumUntil, ownedCosmetics, profileFrame, profileBackground, donateAction, buyStars, openAdmin, workPay, bizBonusPercent, modifierOpen, isDailyOpen, dailyStreak, dailyMissions, boostEnd, promoOpen, promoInput, adminTab, role, bugOpen, bugText, showMsg, maintenanceEnabled, maintenanceAdmin, maintenanceBypass, maintenanceBusy, maintenanceError, setMaintenance, settingsOpen, setSettingsOpen, soundEnabled, changeSoundEnabled, musicVolume, changeMusicVolume, vibrationEnabled, career, selectProfession, repairTaxiDriverCar, startProfessionCycle, stepProfessionCycle, finishProfessionCycle, claimProfessionReward, sellInventory, numberCollection, phoneNumberRoll, carPlateRoll, numberSpinScreen, setNumberSpinScreen, refreshNumberCollection, spinPhoneNumber, sellPhoneNumber, activatePhoneNumber, spinCarPlate, resolveCarPlateRoll, activateCarNumber, sellCarNumber, listNumberMarketLot, openNumberCase, loadLeaderboard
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
      {tab === 'home' && <HomeChat />}
      {tab !== 'admin' && <BottomNav app={app} />}
    </div>
  );
}
