import { useEffect, useRef, useState } from 'react';
import { Fish, Wheat, Settings, Pause, Play, Minus, Plus, X, RotateCcw, Trash2, Maximize2, SlidersHorizontal, Eye, EyeOff, Waves, Info, Check } from 'lucide-react';
import { AquariumSimulation } from '../simulation/AquariumSimulation';
import { SPECIES, SPECIES_IDS, DEFAULT_FISH_COUNTS, countFish, changeFishCount, type SpeciesId, type FishCounts } from '../species/catalog';
import { DEFAULT_CONFIG, sanitizeConfig, type AppConfig } from '../persistence/config';
import { AquariumScene } from '../rendering/AquariumScene';
import { SPECIES_ART } from '../rendering/species-art';

function FishPortrait({ id }: { id: SpeciesId }) {
  const art = SPECIES_ART[id] ?? SPECIES_ART.guppy!;
  return <svg viewBox="0 0 110 60" className="fish-portrait" aria-hidden="true">
    <defs><linearGradient id={`fish-${id}`} x1="0" y1="0" x2="0" y2="1"><stop stopColor={art.body}/><stop offset="1" stopColor={art.belly}/></linearGradient></defs>
    <path d={art.shape === 'flowing' ? 'M38 30 Q9 4 10 17 Q20 30 8 51 Q28 49 39 34Z' : 'M38 30 L10 11 Q17 29 10 49Z'} fill={art.fin} opacity=".85"/>
    <path d="M34 30 C40 9 80 12 88 30 C80 49 40 51 34 30Z" fill={`url(#fish-${id})`}/>
    {art.pattern === 'horizontal' && <path d="M40 27 Q61 23 85 27" fill="none" stroke={art.accent} strokeWidth="4"/>}
    {art.pattern === 'vertical' && [50, 62, 73].map((x) => <path key={x} d={`M${x} 17 L${x - 3} 43`} stroke={art.accent} strokeWidth="4" opacity=".8"/>)}
    <path d="M50 17 Q57 4 69 17 M51 43 Q62 54 72 42" fill={art.fin} opacity=".72"/>
    <circle cx="77" cy="25" r="3" fill="#223d38"/><circle cx="78" cy="24" r="1" fill="white"/>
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
  const [notice, setNotice] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [desktopHidden, setDesktopHidden] = useState(false);
  const [quietVisible, setQuietVisible] = useState(true);
  const quietTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const dragState = useRef<{ screenX: number; screenY: number; pointerId: number } | null>(null);
  const resizeState = useRef<{ x: number; y: number; width: number; height: number; pointerId: number } | null>(null);
  const total = countFish(config.fish);

  useEffect(() => {
    const reveal = () => {
      setQuietVisible(true);
      clearTimeout(quietTimer.current);
      quietTimer.current = setTimeout(() => setQuietVisible(false), 3000);
    };
    const hide = () => {
      clearTimeout(quietTimer.current);
      setQuietVisible(false);
    };
    reveal();
    window.addEventListener('pointermove', reveal);
    window.addEventListener('mousemove', reveal);
    window.addEventListener('pointerdown', reveal);
    document.addEventListener('mouseleave', hide);
    return () => {
      clearTimeout(quietTimer.current);
      window.removeEventListener('pointermove', reveal);
      window.removeEventListener('mousemove', reveal);
      window.removeEventListener('pointerdown', reveal);
      document.removeEventListener('mouseleave', hide);
    };
  }, []);

  useEffect(() => { configRef.current = config; }, [config]);

  useEffect(() => {
    if (!ready) return;
    if (window.desktop) void window.desktop.saveConfig(config);
    else localStorage.setItem('desktop-fish-config', JSON.stringify(config));
  }, [config, ready]);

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
      if (event.code === 'Escape') { setPanel(null); setConfirmReset(false); setConfirmClear(false); return; }
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
      if (event.code === 'KeyF' && total > 0 && configRef.current.playing) feed();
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

  const setFishQuantity = (id: SpeciesId, raw: string) => {
    const value = Number(raw);
    if (!Number.isInteger(value) || value < 0 || value > 20) return;
    const available = 30 - (total - configRef.current.fish[id]);
    if (value > available) { setNotice(`鱼缸最多容纳 30 条鱼，${SPECIES[id].name}当前最多可设为 ${available} 条。`); return; }
    setConfig((current) => ({ ...current, fish: { ...current.fish, [id]: value } }));
  };

  const feed = () => {
    const current = configRef.current;
    if (!simulationRef.current) return;
    if (countFish(current.fish) === 0) { setNotice('鱼缸空空的，先添加几条鱼吧。'); setPanel('fish'); return; }
    if (!current.playing) { setNotice('继续游动后就可以喂食啦。'); return; }
    if (Date.now() - lastFeed.current < 400) return;
    lastFeed.current = Date.now();
    // Keep pellets within the left/center water area and away from the top-right toolbar.
    const result = simulationRef.current.feed(0.18 + Math.random() * 0.36, 1, current.feeding.pelletCount);
    setNotice(result.ok ? `已从水面撒下 ${result.count} 粒鱼食，鱼儿会游到水面进食。` : '鱼食有些多了，等鱼儿吃完再喂吧。');
  };

  const clearFish = () => {
    setConfig((current) => ({ ...current, fish: Object.fromEntries(SPECIES_IDS.map((id) => [id, 0])) as FishCounts }));
    setConfirmClear(false);
  };

  const reset = () => {
    const next = { ...DEFAULT_CONFIG, fish: { ...DEFAULT_FISH_COUNTS } };
    setConfig(next); setConfirmReset(false); setNotice('已恢复默认鱼缸。');
  };

  const resizeTank = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (!window.desktop) return;
    resizeState.current = { x: event.clientX, y: event.clientY, width: window.innerWidth, height: window.innerHeight, pointerId: event.pointerId };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  };
  const moveTankResize = (event: React.PointerEvent<HTMLButtonElement>) => {
    const start = resizeState.current;
    if (!start || !window.desktop) return;
    void window.desktop.resizeWindow(start.width + event.clientX - start.x, start.height + event.clientY - start.y);
  };
  const endTankResize = () => { resizeState.current = null; };
  const startTankDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !window.desktop) return;
    dragState.current = { screenX: event.screenX, screenY: event.screenY, pointerId: event.pointerId };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const moveTankDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const start = dragState.current;
    if (!start || !window.desktop) return;
    const dx = Math.round(event.screenX - start.screenX);
    const dy = Math.round(event.screenY - start.screenY);
    if (dx === 0 && dy === 0) return;
    start.screenX += dx;
    start.screenY += dy;
    window.desktop.moveWindow(dx, dy);
  };
  const endTankDrag = () => { dragState.current = null; };
  return <main className={`app ${config.ui.toolbarVisible ? '' : 'toolbar-hidden'} ${window.desktop ? 'has-desktop' : ''}`} onContextMenu={(event) => event.preventDefault()}>
    <div
      ref={containerRef}
      className="aquarium"
      data-testid="aquarium"
      onPointerDown={startTankDrag}
      onPointerMove={moveTankDrag}
      onPointerUp={endTankDrag}
      onPointerCancel={endTankDrag}
    />
    <header className="topbar">
      <div className="brand"><span className="brand-mark"><Waves size={22}/></span><div><strong>Desktop Fish</strong><span>桌面上的小小水族馆</span></div></div>
      <nav className="actions" aria-label="鱼缸工具栏">
        <button className={panel === 'fish' ? 'active' : ''} onClick={() => setPanel(panel === 'fish' ? null : 'fish')} title="选择鱼儿"><Fish size={19}/><span>鱼儿</span><span className="count-badge">{total}</span></button>
        <button className="feed-button" onClick={feed} disabled={!config.playing} title={`从水面投喂 ${config.feeding.pelletCount} 粒鱼食 (F)`}><Wheat size={19}/><span>喂食 · {config.feeding.pelletCount} 粒</span></button>
        <button onClick={() => setConfig((current) => ({ ...current, playing: !current.playing }))} title="暂停 / 继续 (空格)">{config.playing ? <Pause size={19}/> : <Play size={19}/>}<span>{config.playing ? '暂停' : '继续'}</span></button>
        <button className={panel === 'settings' ? 'active' : ''} onClick={() => setPanel(panel === 'settings' ? null : 'settings')} title="设置"><Settings size={19}/><span>设置</span></button>
      </nav>
    </header>
    {window.desktop && <div className="window-actions"><button onClick={() => void window.desktop?.window('minimize')} aria-label="最小化"><Minus size={16}/></button><button onClick={() => void window.desktop?.window('maximize')} aria-label="最大化或还原"><Maximize2 size={15}/></button><button onClick={() => void window.desktop?.window('close')} aria-label="关闭"><X size={17}/></button></div>}

    <button className={`quiet-toggle ${quietVisible ? 'visible' : ''}`} onClick={() => setConfig((current) => ({ ...current, ui: { ...current.ui, toolbarVisible: !current.ui.toolbarVisible } }))} title={config.ui.toolbarVisible ? '隐藏工具栏' : '显示工具栏'}>{config.ui.toolbarVisible ? <EyeOff size={17}/> : <Eye size={17}/>}</button>
    {total === 0 && <div className="empty-tank"><Fish size={32}/><h2>鱼缸空空的</h2><p>去挑选几条喜欢的鱼，让这里热闹起来吧。</p><button onClick={() => setPanel('fish')}><Plus size={17}/>添加鱼儿</button></div>}
    {!ready && !error && <div className="loading"><span className="loading-fish"><Fish size={32}/></span><strong>正在布置你的鱼缸</strong><span>清水、水草和小鱼儿马上就好</span></div>}
    {error && <div className="fatal-error"><Info size={30}/><h2>鱼缸暂时无法显示</h2><p>{error}</p><p>{error.includes('模型') || error.includes('资源') ? '请检查应用资源是否完整，或重新安装应用后重试。' : '请确认系统已启用 WebGL2 硬件加速，然后重新启动。'}</p></div>}
    {desktopHidden && <span className="sr-only">窗口当前不可见，渲染已暂停</span>}
    {notice && <div className="toast" role="status"><Check size={17}/>{notice}</div>}
    {window.desktop && <button className="resize-handle" aria-label="拖动调整鱼缸大小" title="拖动调整鱼缸大小" onPointerDown={resizeTank} onPointerMove={moveTankResize} onPointerUp={endTankResize} onPointerCancel={endTankResize}><span/><span/><span/></button>}

    <aside className={`drawer ${panel ? 'open' : ''}`} aria-hidden={!panel}>
      {panel === 'fish' && <>
        <div className="drawer-heading"><div><span className="eyebrow">YOUR AQUARIUM</span><h2>我的鱼儿</h2></div><button className="icon-button" onClick={() => setPanel(null)} aria-label="关闭选鱼面板"><X size={20}/></button></div>
        <div className="fish-summary"><div><strong>{total}</strong><span> / 30 条鱼</span></div><span>{SPECIES_IDS.filter((item) => config.fish[item] > 0).length} 个品种</span></div>
        <div className="species-list">{SPECIES_IDS.map((id) => { const species = SPECIES[id]; return <div className="species-row" key={id} data-species={id}>
          <div className="portrait-wrap"><FishPortrait id={species.id}/></div>
          <div className="species-info"><strong>{species.name}</strong><span>{species.englishName || species.id}</span></div>
          <div className="stepper"><button onClick={() => updateFish(id, -1)} disabled={config.fish[id] === 0} aria-label={`减少${species.name}`}><Minus size={15}/></button><input className="fish-quantity" type="number" min="0" max="20" step="1" value={config.fish[id]} onChange={(event) => setFishQuantity(id, event.target.value)} aria-label={`${species.name}数量`}/><button onClick={() => updateFish(id, 1)} disabled={total >= 30 || config.fish[id] >= 20} aria-label={`增加${species.name}`}><Plus size={15}/></button></div>
        </div>; })}</div>
        <div className="drawer-footer">{confirmClear ? <div className="confirm"><span>确定移除所有鱼儿？</span><button onClick={clearFish}>确定清空</button><button onClick={() => setConfirmClear(false)}>取消</button></div> : <button className="text-button" onClick={() => setConfirmClear(true)} disabled={total === 0}><Trash2 size={15}/>清空鱼群</button>}<span>每种鱼最多 20 条</span></div>
      </>}
      {panel === 'settings' && <>        <div className="drawer-heading"><div><span className="eyebrow">PREFERENCES</span><h2>鱼缸设置</h2></div><button className="icon-button" onClick={() => setPanel(null)} aria-label="关闭设置"><X size={20}/></button></div>
        <div className="settings-scroll">
        <section className="setting-section"><h3><SlidersHorizontal size={17}/>画面与性能</h3><label>画质<div className="segmented">{(['high', 'medium', 'low'] as const).map((quality) => <button key={quality} className={config.graphics.quality === quality ? 'selected' : ''} onClick={() => setConfig((current) => ({ ...current, graphics: { ...current.graphics, quality } }))}>{quality === 'high' ? '高' : quality === 'medium' ? '中' : '低'}</button>)}</div></label><p className="setting-hint">降低画质会简化焦散、气泡和水草动画，不会减少鱼儿。</p><label>帧率上限<div className="segmented">{([60, 30] as const).map((fps) => <button key={fps} className={config.graphics.fpsLimit === fps ? 'selected' : ''} onClick={() => setConfig((current) => ({ ...current, graphics: { ...current.graphics, fpsLimit: fps } }))}>{fps} FPS</button>)}</div></label></section>
        {window.desktop && <section className="setting-section"><h3><Maximize2 size={17}/>桌面</h3><label className="toggle-row"><span>窗口始终置顶<small>Wayland 下可能受系统限制</small></span><input type="checkbox" checked={config.ui.alwaysOnTop} onChange={(event) => { const value = event.target.checked; void window.desktop?.setAlwaysOnTop(value); setConfig((current) => ({ ...current, ui: { ...current.ui, alwaysOnTop: value } })); }}/></label></section>}
        <section className="setting-section feeding-settings"><h3><Wheat size={17}/>喂食</h3><label htmlFor="pellet-count">每次投喂粒数</label><div className="pellet-control"><input id="pellet-count" aria-label="每次投喂粒数" type="range" min="1" max="20" step="1" value={config.feeding.pelletCount} onChange={(event) => setConfig((current) => ({ ...current, feeding: { pelletCount: Number(event.target.value) } }))}/><output>{config.feeding.pelletCount} 粒</output></div><p className="setting-hint">点击一次“喂食”，鱼食就会从水面撒下并漂浮。每次 1～20 粒。</p></section>
        <section className="setting-section"><h3><Info size={17}/>操作提示</h3><div className="shortcut"><span>喂食</span><kbd>F</kbd></div><div className="shortcut"><span>暂停 / 继续</span><kbd>Space</kbd></div><div className="shortcut"><span>关闭面板 / 取消喂食</span><kbd>Esc</kbd></div></section>
        <div className="reset-area">{confirmReset ? <div className="reset-confirm"><p>将恢复默认的 8 条鱼和画面设置，确定吗？</p><button onClick={reset}>恢复默认</button><button onClick={() => setConfirmReset(false)}>取消</button></div> : <button className="text-button" onClick={() => setConfirmReset(true)}><RotateCcw size={15}/>恢复默认鱼缸</button>}</div>
        </div>
      </>}
    </aside>
    {panel && <button className="drawer-scrim" onClick={() => setPanel(null)} aria-label="关闭面板"/>}
  </main>;
}
