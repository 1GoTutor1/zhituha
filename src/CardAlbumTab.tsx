import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, BookOpen, Check, LoaderCircle, LockKeyhole, Sparkles } from 'lucide-react';

type AlbumCard = {
  id: string;
  category: 'work' | 'city' | 'business' | 'tech';
  title: string;
  rarity: 'common' | 'uncommon' | 'rare' | 'epic';
  image_path: string;
};

type AlbumState = {
  cards: AlbumCard[];
  owned_cards: Record<string, number>;
  total_owned: number;
  total_cards: number;
  actions_since_drop: number;
  actions_until_guaranteed_drop: number;
  drop_chance_percent: number;
};

const categories = [
  { id: 'work', label: 'Работа', icon: '🧰' },
  { id: 'city', label: 'Город', icon: '🚕' },
  { id: 'business', label: 'Бизнес', icon: '🏪' },
  { id: 'tech', label: 'Технологии', icon: '⚙️' },
] as const;

const rarityLabels: Record<AlbumCard['rarity'], string> = {
  common: 'Обычная',
  uncommon: 'Необычная',
  rare: 'Редкая',
  epic: 'Эпическая',
};

const rarityColors: Record<AlbumCard['rarity'], { color: string; background: string; border: string }> = {
  common: { color: '#b7c1ce', background: 'rgba(170, 184, 201, .10)', border: 'rgba(170, 184, 201, .20)' },
  uncommon: { color: '#73d6a2', background: 'rgba(80, 190, 130, .10)', border: 'rgba(80, 190, 130, .24)' },
  rare: { color: '#72c7ff', background: 'rgba(64, 158, 232, .12)', border: 'rgba(64, 158, 232, .28)' },
  epic: { color: '#c69aff', background: 'rgba(161, 98, 232, .14)', border: 'rgba(161, 98, 232, .30)' },
};

export default function CardAlbumTab({ app }: { app: any }) {
  const [album, setAlbum] = useState<AlbumState | null>(null);
  const [activeCategory, setActiveCategory] = useState<AlbumCard['category']>('work');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    let active = true;
    if (!app.pid) {
      setAlbum(null);
      setLoading(false);
      setLoadError('Не удалось определить игрока. Перезайди в игру.');
      return () => { active = false; };
    }

    setLoading(true);
    setLoadError('');
    void app.supabase.rpc('card_album_state_rpc', { p_player_id: app.pid })
      .then(({ data, error }: any) => {
        if (!active) return;
        if (error || data?.error) {
          setLoadError(error?.message || data?.error || 'Не удалось загрузить альбом.');
          return;
        }
        setAlbum(data as AlbumState);
      })
      .catch(() => {
        if (active) setLoadError('Не удалось загрузить альбом. Попробуй ещё раз.');
      })
      .finally(() => { if (active) setLoading(false); });

    return () => { active = false; };
  }, [app.pid, app.supabase]);

  const cards = useMemo(
    () => (album?.cards || []).filter((card) => card.category === activeCategory),
    [album?.cards, activeCategory],
  );
  const ownedCount = Object.keys(album?.owned_cards || {}).length;
  const totalCards = album?.total_cards || 32;
  const progress = totalCards ? Math.min(100, (ownedCount / totalCards) * 100) : 0;
  const activeCategoryInfo = categories.find((category) => category.id === activeCategory)!;
  const categoryOwned = cards.filter((card) => (album?.owned_cards?.[card.id] || 0) > 0).length;

  return (
    <div className="game-tab card-album-tab">
      <style>{`
        .card-album-tab { max-width: 460px; margin: 0 auto; padding: 4px 2px 24px; color: #e8eef6; animation: fadeIn .25s ease; }
        .card-album-top { display:flex; align-items:center; gap:12px; margin: 4px 0 16px; }
        .card-album-back { width:38px; height:38px; display:grid; place-items:center; flex:0 0 auto; border:1px solid #29384b; border-radius:11px; background:#151e2a; color:#d5e0ed; cursor:pointer; }
        .card-album-title { margin:0; font-size:20px; font-weight:800; letter-spacing:-.3px; }
        .card-album-total { margin-left:auto; color:#9fb0c4; font-size:12px; font-weight:700; white-space:nowrap; }
        .card-album-summary { padding:15px; border:1px solid #26374b; border-radius:15px; background:linear-gradient(145deg,#172334,#131c28); }
        .card-album-summary-line { display:flex; justify-content:space-between; align-items:center; gap:10px; color:#aab8c9; font-size:12px; }
        .card-album-summary-line strong { color:#e7f1ff; font-size:14px; }
        .card-album-progress { height:7px; margin-top:11px; overflow:hidden; border-radius:8px; background:#273446; }
        .card-album-progress-fill { height:100%; border-radius:inherit; background:linear-gradient(90deg,#4c94d8,#81c5ff); transition:width .25s ease; }
        .card-album-drop-info { display:flex; align-items:center; gap:7px; margin-top:11px; color:#9cb5cf; font-size:11px; }
        .card-album-categories { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:7px; margin:15px 0 12px; }
        .card-album-category { min-height:67px; padding:8px 4px; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:4px; border:1px solid #263345; border-radius:12px; background:#151e29; color:#aab8c9; cursor:pointer; }
        .card-album-category.is-active { border-color:#4b8cc7; background:#1b2b3d; color:#f0f7ff; box-shadow:inset 0 0 0 1px rgba(89,157,220,.13); }
        .card-album-category-icon { font-size:17px; line-height:1; }
        .card-album-category-name { max-width:100%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:10px; font-weight:700; }
        .card-album-category-count { color:#8ea3ba; font-size:9px; }
        .card-album-section-heading { display:flex; align-items:baseline; justify-content:space-between; margin:16px 2px 10px; }
        .card-album-section-heading h3 { margin:0; color:#edf4fc; font-size:15px; }
        .card-album-section-heading span { color:#8799ae; font-size:11px; }
        .card-album-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; }
        .card-album-card { min-width:0; overflow:hidden; border:1px solid #263345; border-radius:13px; background:#151e29; }
        .card-album-art { position:relative; aspect-ratio:1.08; overflow:hidden; background:#202b39; }
        .card-album-art img { display:block; width:100%; height:100%; object-fit:cover; }
        .card-album-card.is-locked .card-album-art img { filter:grayscale(1) brightness(.36) saturate(.35); }
        .card-album-lock { position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:5px; color:#d6deea; text-shadow:0 1px 5px #090e16; }
        .card-album-lock span { font-size:10px; font-weight:700; }
        .card-album-owned { position:absolute; top:7px; right:7px; width:25px; height:25px; display:grid; place-items:center; border-radius:50%; background:rgba(38,142,99,.92); color:white; box-shadow:0 2px 8px #0006; }
        .card-album-card-copy { padding:9px 9px 10px; }
        .card-album-card-title { min-height:31px; color:#e3ebf5; font-size:11px; font-weight:700; line-height:1.35; }
        .card-album-rarity { display:inline-flex; margin-top:6px; padding:3px 6px; border:1px solid; border-radius:6px; font-size:9px; font-weight:700; }
        .card-album-loading,.card-album-error { min-height:180px; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:10px; padding:20px; border:1px solid #263345; border-radius:14px; background:#151e29; color:#9fb0c4; text-align:center; font-size:13px; }
        .card-album-loading svg { animation:cardAlbumSpin .9s linear infinite; color:#76b9f4; }
        .card-album-error { color:#f0b5b5; }
        @keyframes cardAlbumSpin { to { transform:rotate(360deg); } }
        @media (max-width:360px) { .card-album-category-name { font-size:9px; } .card-album-grid { gap:8px; } }
      `}</style>

      <div className="card-album-top">
        <button type="button" className="card-album-back" onClick={() => app.setTab('home')} aria-label="Назад на главную">
          <ArrowLeft size={19} />
        </button>
        <BookOpen size={20} color="#80baf2" />
        <h2 className="card-album-title">Альбом</h2>
        <span className="card-album-total">{ownedCount} / {totalCards}</span>
      </div>

      <section className="card-album-summary" aria-label="Прогресс альбома">
        <div className="card-album-summary-line"><span>Собрано карточек</span><strong>{ownedCount} из {totalCards}</strong></div>
        <div className="card-album-progress"><div className="card-album-progress-fill" style={{ width: `${progress}%` }} /></div>
        <div className="card-album-drop-info">
          <Sparkles size={14} />
          <span>Шанс выпадения {album?.drop_chance_percent ?? 12}% · гарантия через {album?.actions_until_guaranteed_drop ?? 10} дел</span>
        </div>
      </section>

      <nav className="card-album-categories" aria-label="Категории альбома">
        {categories.map((category) => {
          const categoryCards = (album?.cards || []).filter((card) => card.category === category.id);
          const count = categoryCards.filter((card) => (album?.owned_cards?.[card.id] || 0) > 0).length;
          return (
            <button
              key={category.id}
              type="button"
              className={`card-album-category${activeCategory === category.id ? ' is-active' : ''}`}
              onClick={() => setActiveCategory(category.id)}
              aria-pressed={activeCategory === category.id}
            >
              <span className="card-album-category-icon" aria-hidden="true">{category.icon}</span>
              <span className="card-album-category-name">{category.label}</span>
              <span className="card-album-category-count">{count} / 8</span>
            </button>
          );
        })}
      </nav>

      <div className="card-album-section-heading">
        <h3>{activeCategoryInfo.icon} {activeCategoryInfo.label}</h3>
        <span>{categoryOwned} из 8 собрано</span>
      </div>

      {loading ? (
        <div className="card-album-loading"><LoaderCircle size={23} />Загружаем альбом…</div>
      ) : loadError ? (
        <div className="card-album-error" role="alert">{loadError}</div>
      ) : (
        <div className="card-album-grid">
          {cards.map((card) => {
            const copies = album?.owned_cards?.[card.id] || 0;
            const rarity = rarityColors[card.rarity];
            return (
              <article key={card.id} className={`card-album-card${copies ? '' : ' is-locked'}`}>
                <div className="card-album-art">
                  <img src={card.image_path} alt={card.title} loading="lazy" />
                  {copies > 0 ? (
                    <span className="card-album-owned" title={`Получено копий: ${copies}`}><Check size={15} strokeWidth={3} /></span>
                  ) : (
                    <div className="card-album-lock"><LockKeyhole size={19} /><span>Ещё не найдена</span></div>
                  )}
                </div>
                <div className="card-album-card-copy">
                  <div className="card-album-card-title">{card.title}{copies > 1 ? ` · ×${copies}` : ''}</div>
                  <span className="card-album-rarity" style={{ color: rarity.color, background: rarity.background, borderColor: rarity.border }}>
                    {rarityLabels[card.rarity]}
                  </span>
                </div>
              </article>
            );
          })}
          {!cards.length && <div className="card-album-error">Карточки пока не загрузились.</div>}
        </div>
      )}
    </div>
  );
}
