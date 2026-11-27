const $ = (s,ctx=document)=>ctx.querySelector(s);
const $$ = (s,ctx=document)=>Array.from(ctx.querySelectorAll(s));
function escapeHtml(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
function fmtPrice(n){ if(n==null) return '-'; if(n>=1) return '$'+n.toLocaleString(undefined,{maximumFractionDigits:2}); return '$'+n.toFixed(6); }
function fmtPct(n){ if(n==null) return '-'; const s=(n>=0?'+':'')+n.toFixed(2)+'%'; return s; }
function ago(ts){ const d=Date.now()-ts; if(d<60000) return Math.floor(d/1000)+'s ago'; if(d<3600000) return Math.floor(d/60000)+'m ago'; return Math.floor(d/3600000)+'h ago'; }

// Storage
const SK='crypto_alerts_v1';
const defaultState=()=>({ watchlist:['bitcoin','ethereum','solana','binancecoin'], alerts:[], priceHistory:{}, settings:{ threshold:5, windowMin:10, telegramToken:'', telegramChat:'', notify:true, cryptopanicKey:'' } });
function loadState(){ try{const r=localStorage.getItem(SK); if(r) return JSON.parse(r);}catch(e){} const s=defaultState(); saveState(s); return s; }
function saveState(s){ try{localStorage.setItem(SK,JSON.stringify(s));}catch(e){} }
let STATE=loadState();
const Store={ get:()=>STATE, save:()=>saveState(STATE) };

// Price history tracking for 5%/10min alerts
function trackPrice(coin){
  const hist=STATE.priceHistory[coin.id]||{price:coin.current_price, ts:Date.now()};
  const now=Date.now();
  const windowMs=STATE.settings.windowMin*60*1000;
  if(now-hist.ts > windowMs){ // reset window
    STATE.priceHistory[coin.id]={price:coin.current_price, ts:now};
  } else {
    const pct=((coin.current_price-hist.price)/hist.price)*100;
    if(Math.abs(pct)>=STATE.settings.threshold){
      fireAlert(coin, pct, hist.ts);
      // reset to avoid repeat
      STATE.priceHistory[coin.id]={price:coin.current_price, ts:now};
    }
  }
  saveState(STATE);
}
function fireAlert(coin, pct, sinceTs){
  const dir = pct>=0?'up':'down';
  const a = { id:coin.id+'_'+Date.now(), coin:coin.name, sym:coin.symbol.toUpperCase(), pct, dir, price:coin.current_price, ts:Date.now(), read:false };
  STATE.alerts.unshift(a); STATE.alerts=STATE.alerts.slice(0,50); saveState(STATE);
  if(STATE.settings.notify && 'Notification' in window && Notification.permission==='granted'){
    new Notification((pct>=0?'🚀':'📉')+` ${coin.symbol.toUpperCase()} ${pct>=0?'+':''}${pct.toFixed(2)}% in ${STATE.settings.windowMin}m`, { body:`Now ${fmtPrice(coin.current_price)}` });
  }
  // Telegram
  const t=STATE.settings.telegramToken, c=STATE.settings.telegramChat;
  if(t && c){
    fetch(`https://api.telegram.org/bot${t}/sendMessage`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:c,text:`${pct>=0?'🚀':'📉'} ${coin.symbol.toUpperCase()} ${pct>=0?'+':''}${pct.toFixed(2)}% in ${STATE.settings.windowMin}m\nNow ${fmtPrice(coin.current_price)}`})}).catch(()=>{});
  }
  showToast(`${coin.symbol.toUpperCase()} ${pct>=0?'+':''}${pct.toFixed(2)}% alert`);
  renderAlertsBadge();
}

let marketsCache=[];
let refreshTimer=null;

async function refreshMarkets(){
  try{
    const data = await API.cgMarkets(80);
    marketsCache = data;
    data.forEach(trackPrice);
    renderMarket();
    renderWatchlist();
    updateLastUpdate();
  }catch(e){ console.error(e); showToast('Market fetch failed'); }
}

function updateLastUpdate(){ const el=document.getElementById('lastUpdate'); if(el) el.textContent='Updated '+new Date().toLocaleTimeString(); }

// Routing
let currentTab='home';
function navigate(tab){ currentTab=tab; render(); }
window.navigate=navigate;

function render(){
  const app=document.getElementById('app');
  app.innerHTML = topbar() + `<div class="page" id="pageContent"></div>` + bottomNav();
  attachTopEvents();
  const pc=document.getElementById('pageContent');
  if(currentTab==='home') renderHome(pc);
  else if(currentTab==='alerts') renderAlerts(pc);
  else if(currentTab==='news') renderNews(pc);
  else if(currentTab==='x') renderX(pc);
  else if(currentTab==='more') renderMore(pc);
  else if(currentTab==='settings') renderSettings(pc);
  else if(currentTab==='coin') renderCoin(pc);
}

function topbar(){
  return `<div class="topbar">
    <div class="logo">₿ CryptoAlerts</div>
    <div class="spacer"></div>
    <input type="text" id="searchInput" placeholder="Search coin..." />
    <button class="btn" onclick="requestNotify()">🔔</button>
  </div>`;
}
function bottomNav(){
  const tabs=[['home','Home','M3 12l2-2 7-7 7 7M5 10v10h14V10'],['alerts','Alerts','M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z'],['news','News','M4 6h16M4 12h16M4 18h10'],['x','X Feed','M23 3a10.9 10.9 0 0 1-3.14 1.53 4.48 4.48 0 0 0-7.86 3v1A10.66 10.66 0 0 1 3 4s-4 9 5 13a11.64 11.64 0 0 1-7 2c9 5 20 0 20-11.5a4.5 4.5 0 0 0-.08-.83A7.72 7.72 0 0 0 23 3z'],['more','More','M4 6h16M4 12h16M4 18h16']];
  return `<nav class="bottom-nav">${tabs.map(([id,label,path])=>`<a href="#" class="${currentTab===id?'active':''}" onclick="navigate('${id}');return false;"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="${path}"/></svg>${label}</a>`).join('')}</nav>`;
}
function attachTopEvents(){
  const si=document.getElementById('searchInput');
  if(si){ si.onkeydown=e=>{ if(e.key==='Enter' && si.value.trim()){ searchCoin(si.value.trim()); } }; }
}

async function searchCoin(q){
  try{
    const r=await fetch(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(q)}`);
    const d=await r.json();
    if(d.coins && d.coins.length){
      const c=d.coins[0];
      // fetch market data
      const m=await API.cgCoin(c.id);
      window._coinDetail=m;
      currentTab='coin'; render();
    } else showToast('No coin found');
  }catch(e){ showToast('Search failed'); }
}

function renderHome(pc){
  const trending = marketsCache.slice(0,8);
  const gainers = [...marketsCache].sort((a,b)=>(b.price_change_percentage_24h||0)-(a.price_change_percentage_24h||0)).slice(0,6);
  const losers = [...marketsCache].sort((a,b)=>(a.price_change_percentage_24h||0)-(b.price_change_percentage_24h||0)).slice(0,6);
  pc.innerHTML = `
    <div class="section">
      <div class="section-title">Market Overview <span id="lastUpdate" style="font-size:11px;color:var(--muted)"></span></div>
      <div class="grid" id="marketGrid">${marketsCache.length? marketsCache.slice(0,12).map(coinCard).join('') : '<div class="empty"><span class="spinner"></span> Loading...</div>'}</div>
    </div>
    <div class="section">
      <div class="section-title">🔥 Top Gainers (24h)</div>
      <div class="grid">${gainers.map(coinCard).join('')}</div>
    </div>
    <div class="section">
      <div class="section-title">❄️ Top Losers (24h)</div>
      <div class="grid">${losers.map(coinCard).join('')}</div>
    </div>
    <div class="section">
      <div class="section-title">⚡ Recent Alerts <button class="btn" onclick="navigate('alerts')" style="font-size:11px;padding:4px 8px">View all</button></div>
      ${renderAlertsList(STATE.alerts.slice(0,5))}
    </div>`;
  attachCoinEvents(pc);
  updateLastUpdate();
}

function coinCard(c){
  const ch=c.price_change_percentage_24h;
  const cls = ch>=0?'up':'down';
  const inList = STATE.watchlist.includes(c.id);
  return `<div class="coin-card" data-id="${c.id}">
    <div class="coin-row">
      <img class="coin-icon" src="${c.image}" alt="" onerror="this.style.display='none'">
      <div><div class="coin-name">${escapeHtml(c.name)}</div><div class="coin-sym">${c.symbol.toUpperCase()} ${inList?'★':''}</div></div>
    </div>
    <div class="coin-price">${fmtPrice(c.current_price)}</div>
    <div class="coin-change ${cls}">${fmtPct(ch)} <span style="color:var(--muted);font-size:11px">24h</span></div>
  </div>`;
}
function attachCoinEvents(ctx){
  $$('.coin-card',ctx).forEach(el=>{
    el.onclick=()=>{ showCoinDetail(el.dataset.id); };
  });
}
async function showCoinDetail(id){
  try{ const m=await API.cgCoin(id); window._coinDetail=m; currentTab='coin'; render(); }
  catch(e){ showToast('Failed to load coin'); }
}

function renderCoin(pc){
  const m=window._coinDetail; if(!m){ pc.innerHTML='<div class="empty">No coin selected</div>'; return; }
  const md=m.market_data;
  const inList=STATE.watchlist.includes(m.id);
  pc.innerHTML=`
    <div class="card" style="margin-bottom:12px">
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:12px">
        <img src="${m.image?.large||m.image?.small}" style="width:48px;height:48px;border-radius:50%" onerror="this.style.display='none'">
        <div><div style="font-size:20px;font-weight:800">${escapeHtml(m.name)}</div><div style="color:var(--muted)">${m.symbol.toUpperCase()} · Rank #${md.market_cap_rank||'-'}</div></div>
        <div style="flex:1"></div>
        <button class="btn ${inList?'primary':''}" onclick="toggleWatch('${m.id}')">${inList?'★ Watched':'☆ Watch'}</button>
      </div>
      <div style="font-size:32px;font-weight:900">${fmtPrice(md.current_price.usd)}</div>
      <div class="${md.price_change_percentage_24h>=0?'up':'down'}" style="font-size:14px;font-weight:600">${fmtPct(md.price_change_percentage_24h)} (24h)</div>
      <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin-top:12px;font-size:13px">
        <div><span style="color:var(--muted)">Market Cap</span><br><b>${fmtPrice(md.market_cap.usd)}</b></div>
        <div><span style="color:var(--muted)">24h Volume</span><br><b>${fmtPrice(md.total_volume.usd)}</b></div>
        <div><span style="color:var(--muted)">24h High</span><br><b>${fmtPrice(md.high_24h.usd)}</b></div>
        <div><span style="color:var(--muted)">24h Low</span><br><b>${fmtPrice(md.low_24h.usd)}</b></div>
        <div><span style="color:var(--muted)">ATH</span><br><b>${fmtPrice(md.ath.usd)}</b></div>
        <div><span style="color:var(--muted)">Circulating</span><br><b>${(md.circulating_supply||0).toLocaleString()}</b></div>
      </div>
      <div style="margin-top:12px;font-size:13px;color:var(--muted);line-height:1.5">${(m.description?.en||'').replace(/<[^>]+>/g,'').slice(0,400)}...</div>
    </div>
    <button class="btn" onclick="navigate('home')">← Back</button>`;
}

function toggleWatch(id){
  const i=STATE.watchlist.indexOf(id);
  if(i>=0) STATE.watchlist.splice(i,1); else STATE.watchlist.push(id);
  saveState(STATE); showToast(i>=0?'Removed from watchlist':'Added to watchlist');
  if(currentTab==='coin') render();
  else { renderWatchlist(); }
}
function renderWatchlist(){
  // used in home? no; add a small watchlist section? skip, keep in settings
}

function renderAlerts(pc){
  pc.innerHTML = `
    <div class="section-title">🔔 Alerts <button class="btn" onclick="clearAlerts()" style="font-size:11px;padding:4px 8px">Clear all</button></div>
    ${renderAlertsList(STATE.alerts)}
    <div class="card" style="margin-top:16px">
      <div style="font-weight:700;margin-bottom:8px">Alert Settings</div>
      <div class="setting-row"><label>Threshold (%)</label><input type="number" id="setThresh" value="${STATE.settings.threshold}" style="width:80px"></div>
      <div class="setting-row"><label>Window (min)</label><input type="number" id="setWindow" value="${STATE.settings.windowMin}" style="width:80px"></div>
      <button class="btn primary" onclick="saveAlertSettings()" style="margin-top:10px">Save</button>
    </div>`;
  document.getElementById('setThresh').onchange=e=>STATE.settings.threshold=parseFloat(e.target.value)||5;
  document.getElementById('setWindow').onchange=e=>STATE.settings.windowMin=parseFloat(e.target.value)||10;
}
function renderAlertsList(list){
  if(!list.length) return '<div class="empty">No alerts yet. Prices are monitored every minute.</div>';
  return list.map(a=>`
    <div class="alert ${a.dir==='up'?'green':''}">
      <div style="flex:1">
        <div class="alert-title">${a.dir==='up'?'🚀':'📉'} ${a.sym} ${a.pct>=0?'+':''}${a.pct.toFixed(2)}%</div>
        <div class="alert-desc">${fmtPrice(a.price)} · threshold ${STATE.settings.threshold}% in ${STATE.settings.windowMin}m</div>
        <div class="alert-time">${ago(a.ts)}</div>
      </div>
    </div>`).join('');
}
function clearAlerts(){ STATE.alerts=[]; saveState(STATE); render(); }
function saveAlertSettings(){ saveState(STATE); showToast('Settings saved'); }
function renderAlertsBadge(){ /* could update nav badge */ }

async function renderNews(pc){
  pc.innerHTML = `<div class="section-title">📰 Crypto News <span class="spinner" id="newsSpin"></span></div><div id="newsList"><div class="empty"><span class="spinner"></span> Loading news...</div></div>`;
  try{
    const news = await API.fetchAllNews();
    const el=document.getElementById('newsList');
    if(!news.length){ el.innerHTML='<div class="empty">No news loaded. Check connection.</div>'; return; }
    el.innerHTML = news.map(n=>`
      <div class="news-item" onclick="window.open('${n.link}','_blank')">
        <div style="flex:1">
          <div class="news-title">${escapeHtml(n.title)}</div>
          <div class="news-meta"><span class="news-source">${n.source}</span> · ${n.pubDate? new Date(n.pubDate).toLocaleString():''}</div>
          <div style="font-size:12px;color:var(--muted);margin-top:4px">${escapeHtml(n.desc)}</div>
        </div>
      </div>`).join('');
  }catch(e){ document.getElementById('newsList').innerHTML='<div class="empty">Failed to load news.</div>'; }
  const sp=document.getElementById('newsSpin'); if(sp) sp.remove();
}

async function renderX(pc){
  pc.innerHTML = `<div class="section-title">𝕏 Crypto Feed <span style="font-size:11px;color:var(--muted)">via public mirrors (best effort)</span></div><div id="xList"><div class="empty"><span class="spinner"></span> Loading X feed...</div></div>`;
  try{
    const items = await API.fetchAllX();
    const el=document.getElementById('xList');
    if(!items.length){ el.innerHTML='<div class="empty">X feed unavailable right now (mirrors rate-limited). Try again later.</div>'; return; }
    el.innerHTML = items.map(x=>`
      <div class="news-item" onclick="window.open('${x.link}','_blank')">
        <div style="flex:1">
          <div class="news-title">@${x.handle}: ${escapeHtml(x.title)}</div>
          <div class="news-meta">${x.pubDate? new Date(x.pubDate).toLocaleString():''}</div>
          <div style="font-size:12px;color:var(--muted);margin-top:4px">${escapeHtml(x.desc)}</div>
        </div>
      </div>`).join('');
  }catch(e){ document.getElementById('xList').innerHTML='<div class="empty">Failed to load X feed.</div>'; }
}

function renderMore(pc){
  pc.innerHTML = `
    <div class="section-title">🔓 Token Unlocks (upcoming)</div>
    <div class="card" style="margin-bottom:12px;font-size:12px;color:var(--muted)">Schedule from token.unlocks.app — verify dates there.</div>
    ${API.UNLOCKS.map(u=>`<div class="news-item"><div style="flex:1"><div class="news-title">${escapeHtml(u.token)}</div><div class="news-meta">${u.date} · ${u.amount}</div><div style="font-size:12px;color:var(--muted)">${u.note}</div></div></div>`).join('')}
    <div style="margin:12px 0"><a href="https://token.unlocks.app" target="_blank" class="btn">View full unlock calendar →</a></div>

    <div class="section-title" style="margin-top:20px">🐋 Whale / Large Buy-Sell Alerts</div>
    <div class="card" style="font-size:13px;color:var(--muted);line-height:1.5">
      Real-time whale alerts need a paid API (Whale Alert). Free alternatives:
      <ul style="margin-top:8px;padding-left:18px">
        <li><a href="https://whale-alert.io" target="_blank" style="color:var(--yellow)">whale-alert.io</a> (free tier limited)</li>
        <li><a href="https://www.blockchain.com/explorer" target="_blank" style="color:var(--yellow)">Blockchain.com explorer</a></li>
        <li><a href="https://etherscan.io" target="_blank" style="color:var(--yellow)">Etherscan</a> large txns</li>
      </ul>
    </div>

    <div class="section-title" style="margin-top:20px">🚀 New Project Launches</div>
    <div id="newCoins"><div class="empty"><span class="spinner"></span> Loading...</div></div>
    <div style="margin-top:12px"><a href="https://coinmarketcap.com/new/" target="_blank" class="btn">CoinMarketCap new listings →</a></div>`;
  // load trending as proxy for new/hot
  API.cgTrending().then(d=>{
    const el=document.getElementById('newCoins');
    if(!el) return;
    const coins=d.coins||[];
    el.innerHTML = coins.map(c=>`<div class="coin-card" style="margin-bottom:8px" onclick="showCoinDetail('${c.item.id}')">
      <div class="coin-row"><img class="coin-icon" src="${c.item.small}" onerror="this.style.display='none'"><div><div class="coin-name">${escapeHtml(c.item.name)}</div><div class="coin-sym">${c.item.symbol.toUpperCase()} · Rank #${c.item.market_cap_rank||'-'}</div></div></div>
      <div style="font-size:12px;color:var(--muted);margin-top:6px">🔥 Trending now</div>
    </div>`).join('') || '<div class="empty">No data</div>';
  }).catch(()=>{ const el=document.getElementById('newCoins'); if(el) el.innerHTML='<div class="empty">Failed</div>'; });
}

function renderSettings(pc){
  const s=STATE.settings;
  pc.innerHTML = `
    <div class="section-title">⚙️ Settings</div>
    <div class="card">
      <div class="setting-row"><label>Browser notifications</label><button class="btn" onclick="requestNotify()">Enable</button></div>
      <div class="setting-row"><label>Telegram bot token (optional)</label><input type="text" id="tgToken" value="${escapeHtml(s.telegramToken)}" placeholder="123456:ABC..." style="width:200px"></div>
      <div class="setting-row"><label>Telegram chat id</label><input type="text" id="tgChat" value="${escapeHtml(s.telegramChat)}" placeholder="-100..." style="width:200px"></div>
      <div class="setting-row"><label>CryptoPanic API key (optional, free)</label><input type="text" id="cpKey" value="${escapeHtml(s.cryptopanicKey)}" placeholder="free key" style="width:200px"></div>
      <button class="btn primary" onclick="saveSettings()" style="margin-top:10px">Save</button>
    </div>
    <div class="card" style="margin-top:12px;font-size:12px;color:var(--muted);line-height:1.5">
      <b>How to get Telegram bot:</b> Open Telegram → search @BotFather → /newbot → copy token. Get chat id via @userinfobot.
      <br><b>CryptoPanic key:</b> cryptopanic.com/developers/api (free).
      <br><b>Twitter/X key:</b> developer.twitter.com (free tier, read-only, strict limits). This app uses public mirrors to avoid key/ban risk.
    </div>
    <div style="margin-top:16px"><button class="btn" onclick="clearData()">Reset all data</button></div>`;
}
function saveSettings(){
  STATE.settings.telegramToken=document.getElementById('tgToken').value.trim();
  STATE.settings.telegramChat=document.getElementById('tgChat').value.trim();
  STATE.settings.cryptopanicKey=document.getElementById('cpKey').value.trim();
  saveState(STATE); showToast('Saved');
}
function clearData(){ if(confirm('Reset all?')){ localStorage.removeItem(SK); location.reload(); } }

async function requestNotify(){
  if(!('Notification' in window)){ showToast('Notifications not supported'); return; }
  const p=await Notification.requestPermission();
  if(p==='granted'){ STATE.settings.notify=true; saveState(STATE); showToast('Notifications enabled'); new Notification('Crypto Alerts enabled'); }
  else showToast('Permission denied');
}

function showToast(msg){
  let t=document.querySelector('.toast');
  if(!t){ t=document.createElement('div'); t.className='toast'; document.body.appendChild(t); }
  t.textContent=msg; t.classList.add('show');
  clearTimeout(t._t); t._t=setTimeout(()=>t.classList.remove('show'),2800);
}
window.showToast=showToast;

// Service worker
if('serviceWorker' in navigator){ navigator.serviceWorker.register('./sw.js').catch(()=>{}); }

// Boot
if(!location.hash) location.hash='#home';
// strip hash
const initHash = location.hash.replace('#','')||'home';
currentTab = initHash;
window.addEventListener('hashchange',()=>{ currentTab=location.hash.replace('#','')||'home'; render(); });
render();
refreshMarkets();
refreshTimer=setInterval(refreshMarkets,60000);