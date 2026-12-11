import { useEffect, useRef, useState } from 'react';
import { Fish, Wheat, Settings, Pause, Play, Minus, Plus, X, RotateCcw, Trash2, Maximize2, SlidersHorizontal, Eye, EyeOff, Waves, Info, Check } from 'lucide-react';
import { AquariumSimulation } from '../simulation/AquariumSimulation';
import { SPECIES, SPECIES_IDS, DEFAULT_FISH_COUNTS, countFish, changeFishCount, type SpeciesId, type FishCounts } from '../species/catalog';
import { DEFAULT_CONFIG, sanitizeConfig, type AppConfig } from '../persistence/config';
import { AquariumScene } from '../rendering/AquariumScene';
import { SPECIES_ART } from '../rendering/species-art';

function FishPortrait({ id }: { id: SpeciesId }) {
  const art = SPECIES_ART[id]!;
  const bodyWidth = art.shape === 'slender' ? 58 : 48;
  const bodyHeight = art.shape === 'deep' ? 37 : art.shape === 'flowing' ? 32 : 27;
  return <svg viewBox="0 0 110 66" className="fish-portrait" aria-hidden="true">
    <defs>
      <linearGradient id={`body-${id}`} x1="0" y1="0" x2="0" y2="1"><stop stopColor={art.body}/><stop offset="1" stopColor={art.belly}/></linearGradient>
      <pattern id={`pattern-${id}`} width="12" height="8" patternUnits="userSpaceOnUse"><path d="M0 4 Q6 -2 12 4" fill="none" stroke="white" strokeOpacity=".18"/></pattern>
    </defs>
    <path d={art.shape === 'flowing' ? 'M35 33 Q9 3 8 16 Q16 30 7 51 Q26 54 38 37Z' : 'M38 33 L10 12 Q16 31 10 53Z'} fill={art.fin} opacity=".85"/>
    {id === 'swordtail' && <path d="M14 43 L0 50 L18 36" fill={art.fin}/>}
    <ellipse cx="59" cy="33" rx={bodyWidth / 2} ry={bodyHeight / 2} fill={`url(#body-${id})`}/>
    <ellipse cx="59" cy="33" rx={bodyWidth / 2} ry={bodyHeight / 2} fill={`url(#pattern-${id})`}/>
    {art.pattern === 'horizontal' && <><path d={id === 'zebraDanio' ? 'M34 28 L84 28 M32 34 L85 34 M36 40 L80 40' : 'M33 28 Q60 25 84 29'} stroke={art.accent} strokeWidth={id === 'zebraDanio' ? 2 : 5} fill="none"/></>}
    {art.pattern === 'vertical' && [45, 57, 69].map((x) => <path key={x} d={`M${x} 19 L${x - 4} 46`} stroke={art.accent} strokeWidth="5" opacity=".8"/>)}
    {art.pattern === 'nose' && <path d="M77 24 Q91 30 80 41" stroke={art.accent} strokeWidth="8" fill="none"/>}
    <path d="M49 18 Q57 3 69 18" fill={art.fin} opacity=".8"/>
    <path d="M49 48 Q59 59 72 47" fill={art.fin} opacity=".75"/>
    <circle cx="79" cy="28" r="3.4" fill="#f5e8c8"/><circle cx="80" cy="28" r="2.2" fill="#1f3434"/><circle cx="80.8" cy="27.2" r=".7" fill="white"/>
  </svg>;
}

type Panel = 'fish' | 'settings' | null;

export function App() {
  const containerRef = useRef<HTMLDivElement>(null);
  const simulationRef = useRef<AquariumSimulation | null>(null);
  const sceneRef = useRef<AquariumScene | null>(null);
  const configRef = useRef<AppConfig>(DEFAULT_CONFIG);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastFeed = useRef(0);
  const [config, setConfig] = useState<AppConfig>(DEFAULT_CONFIG);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [panel, setPanel] = useState<Panel>(null);
  const [feedMode, setFeedMode] = useState(false);
  const [notice, setNotice] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [desktopHidden, setDesktopHidden] = useState(false);
  const total = countFish(config.fish);

  useEffect(() => { configRef.current = config; }, [config]);

  useEffect(() => {
    let mounted = true;
    let cleanupDesktop: (() => void) | undefined;
    const initialize = async () => {
      let stored: Partial<AppConfig> = {};
      try { stored = window.desktop ? await window.desktop.loadConfig() : JSON.parse(localStorage.getItem('desktop-fish-config') || '{}'); }
      catch { setNotice('配置无法读取，已恢复默认设置。'); }
      if (!mounted || !containerRef.current) return;
      const initial = sanitizeConfig(stored);
      setConfig(initial);
      configRef.current = initial;
      const simulation = new AquariumSimulation({ counts: initial.fish, width: 1100, height: 720, seed: 417, units: 'world' });
      simulationRef.current = simulation;
      try {
        const scene = new AquariumScene(containerRef.current, simulation, {
          onReady: () => { setReady(true); setError(''); },
          onError: setError,
        }, initial.graphics.quality);
        sceneRef.current = scene;
        if (import.meta.env.DEV) (window as unknown as { __desktopFishDebug?: AquariumScene }).__desktopFishDebug = scene;
        scene.setFpsLimit(initial.graphics.fpsLimit);
      } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    };
    void initialize();
    const unsubVisibility = window.desktop?.onVisibilityChange((hidden) => { setDesktopHidden(hidden); sceneRef.current?.setHidden(hidden); });
    const unsubNotice = window.desktop?.onConfigNotice(setNotice);
    cleanupDesktop = () => { unsubVisibility?.(); unsubNotice?.(); };
    return () => { mounted = false; cleanupDesktop?.(); sceneRef.current?.dispose(); clearTimeout(saveTimer.current); };
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      if (window.desktop) void window.desktop.saveConfig(configRef.current);
      else localStorage.setItem('desktop-fish-config', JSON.stringify(configRef.current));
    }, 250);
  }, [config, ready]);

  useEffect(() => {
    simulationRef.current?.setFishCounts(config.fish);
    simulationRef.current?.setPaused(!config.playing);
    sceneRef.current?.setPaused(!config.playing);
    sceneRef.current?.setQuality(config.graphics.quality);
    sceneRef.current?.setFpsLimit(config.graphics.fpsLimit);
  }, [config]);

  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => setNotice(''), 3000);
    return () => clearTimeout(timeout);
  }, [notice]);

  useEffect(() => {
    const keyboard = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
      if (event.code === 'Escape') { setPanel(null); setFeedMode(false); setConfirmReset(false); setConfirmClear(false); }
      if (event.code === 'KeyF' && total > 0 && config.playing) setFeedMode((value) => !value);
      if (event.code === 'Space' && !(event.target instanceof HTMLButtonElement)) {
        event.preventDefault();
        setConfig((current) => ({ ...current, playing: !current.playing }));
      }
    };
    window.addEventListener('keydown', keyboard);
    return () => window.removeEventListener('keydown', keyboard);
  }, [total, config.playing]);

  const updateFish = (id: SpeciesId, delta: number) => {
    const result = changeFishCount(configRef.current.fish, id, delta);
    if (!result.ok) { setNotice(result.reason === 'maximum-total-count' ? '鱼缸最多容纳 30 条鱼。' : result.reason === 'minimum-species-count' ? '该鱼种已经在鱼缸外啦。' : '已达到该鱼种的数量上限。'); return; }
    setConfig((current) => ({ ...current, fish: result.counts }));
  };

  const toggleFeed = () => {
    if (total === 0) { setNotice('鱼缸空空的，先添加几条鱼吧。'); setPanel('fish'); return; }
    if (!config.playing) { setNotice('继续游动后就可以喂食啦。'); return; }
    setFeedMode((value) => !value);
  };

  const feed = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!feedMode || !sceneRef.current || !simulationRef.current || !config.playing) return;
    if (Date.now() - lastFeed.current < 400) return;
    lastFeed.current = Date.now();
    const point = sceneRef.current.screenToNormalized(event.clientX, event.clientY);
    const result = simulationRef.current.feed(point.x, point.y);
    setFeedMode(false);
    setNotice(result.ok ? '开饭啦！鱼儿发现食物后会主动游过来。' : result.reason === 'food-limit' ? '鱼缸里还有不少鱼食，等鱼儿吃完再喂吧。' : '现在还不能喂食。');
  };

  const clearFish = () => {
    setConfig((current) => ({ ...current, fish: Object.fromEntries(SPECIES_IDS.map((id) => [id, 0])) as FishCounts }));
    setConfirmClear(false); setFeedMode(false);
  };

  const reset = () => {
    const next = { ...DEFAULT_CONFIG, fish: { ...DEFAULT_FISH_COUNTS } };
    setConfig(next); setConfirmReset(false); setFeedMode(false); setNotice('已恢复默认鱼缸。');
  };

  const fishCountLabel = `${total} 条鱼 · ${SPECIES_IDS.filter((item) => config.fish[item] > 0).length} 个品种`;
  return <main className={`app ${config.ui.toolbarVisible ? '' : 'toolbar-hidden'}`}>
    <div ref={containerRef} className={`aquarium ${feedMode ? 'feeding' : ''}`} onClick={feed} data-testid="aquarium" />
    <header className="topbar">
      <div className="brand"><span className="brand-mark"><Waves size={22}/></span><div><strong>Desktop Fish</strong><span>桌面上的小小水族馆</span></div></div>
      <nav className="actions" aria-label="鱼缸工具栏">
        <button className={panel === 'fish' ? 'active' : ''} onClick={() => setPanel(panel === 'fish' ? null : 'fish')} title="选择鱼儿"><Fish size={19}/><span>鱼儿</span><span className="count-badge">{total}</span></button>
        <button className={feedMode ? 'active feed-button' : 'feed-button'} onClick={toggleFeed} disabled={!config.playing} title="喂食 (F)"><Wheat size={19}/><span>{feedMode ? '点击鱼缸投喂' : '喂食'}</span></button>
        <button onClick={() => setConfig((current) => ({ ...current, playing: !current.playing }))} title="暂停 / 继续 (空格)">{config.playing ? <Pause size={19}/> : <Play size={19}/>}<span>{config.playing ? '暂停' : '继续'}</span></button>
        <button className={panel === 'settings' ? 'active' : ''} onClick={() => setPanel(panel === 'settings' ? null : 'settings')} title="设置"><Settings size={19}/><span>设置</span></button>
      </nav>
      {window.desktop && <div className="window-actions"><button onClick={() => void window.desktop?.window('minimize')} aria-label="最小化"><Minus size={16}/></button><button onClick={() => void window.desktop?.window('maximize')} aria-label="最大化或还原"><Maximize2 size={15}/></button><button onClick={() => void window.desktop?.window('close')} aria-label="关闭"><X size={17}/></button></div>}
    </header>

    <div className="tank-caption"><span className="live-dot"/>{config.playing ? fishCountLabel : '鱼缸已暂停'}<span className="caption-divider"/>{feedMode ? '点击水中的任意位置投喂' : '放慢一点，看鱼儿自在游动'}</div>
    <button className="quiet-toggle" onClick={() => setConfig((current) => ({ ...current, ui: { ...current.ui, toolbarVisible: !current.ui.toolbarVisible } }))} title={config.ui.toolbarVisible ? '隐藏工具栏' : '显示工具栏'}>{config.ui.toolbarVisible ? <EyeOff size={17}/> : <Eye size={17}/>}</button>
    {total === 0 && <div className="empty-tank"><Fish size={32}/><h2>鱼缸空空的</h2><p>去挑选几条喜欢的鱼，让这里热闹起来吧。</p><button onClick={() => setPanel('fish')}><Plus size={17}/>添加鱼儿</button></div>}
    {!ready && !error && <div className="loading"><span className="loading-fish"><Fish size={32}/></span><strong>正在布置你的鱼缸</strong><span>清水、水草和小鱼儿马上就好</span></div>}
    {error && <div className="fatal-error"><Info size={30}/><h2>鱼缸暂时无法显示</h2><p>{error}</p><p>请确认系统已启用 WebGL2 硬件加速，然后重新启动。</p></div>}
    {desktopHidden && <span className="sr-only">窗口当前不可见，渲染已暂停</span>}
    {notice && <div className="toast" role="status"><Check size={17}/>{notice}</div>}

    <aside className={`drawer ${panel ? 'open' : ''}`} aria-hidden={!panel}>
      {panel === 'fish' && <>
        <div className="drawer-heading"><div><span className="eyebrow">YOUR AQUARIUM</span><h2>我的鱼儿</h2></div><button className="icon-button" onClick={() => setPanel(null)} aria-label="关闭选鱼面板"><X size={20}/></button></div>
        <div className="fish-summary"><div><strong>{total}</strong><span> / 30 条鱼</span></div><span>{SPECIES_IDS.filter((item) => config.fish[item] > 0).length} 个品种</span></div>
        <div className="species-list">{SPECIES_IDS.map((id) => { const species = SPECIES[id]; return <div className="species-row" key={id} data-species={id}>
          <div className="portrait-wrap"><FishPortrait id={species.id}/></div>
          <div className="species-info"><strong>{species.name}</strong><span>{species.englishName || species.id}</span></div>
          <div className="stepper"><button onClick={() => updateFish(id, -1)} disabled={config.fish[id] === 0} aria-label={`减少${species.name}`}><Minus size={15}/></button><output aria-label={`${species.name}数量`}>{config.fish[id]}</output><button onClick={() => updateFish(id, 1)} disabled={total >= 30 || config.fish[id] >= 20} aria-label={`增加${species.name}`}><Plus size={15}/></button></div>
        </div>; })}</div>
        <div className="drawer-footer">{confirmClear ? <div className="confirm"><span>确定移除所有鱼儿？</span><button onClick={clearFish}>确定清空</button><button onClick={() => setConfirmClear(false)}>取消</button></div> : <button className="text-button" onClick={() => setConfirmClear(true)} disabled={total === 0}><Trash2 size={15}/>清空鱼群</button>}<span>每种鱼最多 20 条</span></div>
      </>}
      {panel === 'settings' && <>        <div className="drawer-heading"><div><span className="eyebrow">PREFERENCES</span><h2>鱼缸设置</h2></div><button className="icon-button" onClick={() => setPanel(null)} aria-label="关闭设置"><X size={20}/></button></div>
        <section className="setting-section"><h3><SlidersHorizontal size={17}/>画面与性能</h3><label>画质<div className="segmented">{(['high', 'medium', 'low'] as const).map((quality) => <button key={quality} className={config.graphics.quality === quality ? 'selected' : ''} onClick={() => setConfig((current) => ({ ...current, graphics: { ...current.graphics, quality } }))}>{quality === 'high' ? '高' : quality === 'medium' ? '中' : '低'}</button>)}</div></label><p className="setting-hint">降低画质会简化焦散、气泡和水草动画，不会减少鱼儿。</p><label>帧率上限<div className="segmented">{([60, 30] as const).map((fps) => <button key={fps} className={config.graphics.fpsLimit === fps ? 'selected' : ''} onClick={() => setConfig((current) => ({ ...current, graphics: { ...current.graphics, fpsLimit: fps } }))}>{fps} FPS</button>)}</div></label></section>
        {window.desktop && <section className="setting-section"><h3><Maximize2 size={17}/>桌面</h3><label className="toggle-row"><span>窗口始终置顶<small>Wayland 下可能受系统限制</small></span><input type="checkbox" checked={config.ui.alwaysOnTop} onChange={(event) => { const value = event.target.checked; void window.desktop?.setAlwaysOnTop(value); setConfig((current) => ({ ...current, ui: { ...current.ui, alwaysOnTop: value } })); }}/></label></section>}
        <section className="setting-section"><h3><Info size={17}/>操作提示</h3><div className="shortcut"><span>进入喂食模式</span><kbd>F</kbd></div><div className="shortcut"><span>暂停 / 继续</span><kbd>Space</kbd></div><div className="shortcut"><span>关闭面板 / 取消喂食</span><kbd>Esc</kbd></div></section>
        <div className="reset-area">{confirmReset ? <div className="reset-confirm"><p>将恢复默认的 8 条鱼和画面设置，确定吗？</p><button onClick={reset}>恢复默认</button><button onClick={() => setConfirmReset(false)}>取消</button></div> : <button className="text-button" onClick={() => setConfirmReset(true)}><RotateCcw size={15}/>恢复默认鱼缸</button>}</div>
      </>}
    </aside>
    {panel && <button className="drawer-scrim" onClick={() => setPanel(null)} aria-label="关闭面板"/>}
  </main>;
}
