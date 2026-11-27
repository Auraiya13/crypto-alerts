const CG = 'https://api.coingecko.com/api/v3';
const CORS = 'https://corsproxy.io/?';
const RSSHUB = 'https://rsshub.app';

async function cgMarkets(perPage=60){
  const url = `${CG}/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=${perPage}&page=1&sparkline=true&price_change_percentage=1h,24h,7d`;
  const r = await fetch(url); if(!r.ok) throw new Error('CG '+r.status); return r.json();
}
async function cgTrending(){ const r=await fetch(`${CG}/search/trending`); if(!r.ok) throw new Error('CG trending'); return r.json(); }
async function cgCoin(id){ const r=await fetch(`${CG}/coins/${id}?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false`); if(!r.ok) throw new Error('CG coin'); return r.json(); }

async function fetchRSS(url){
  try{
    const r = await fetch(CORS + encodeURIComponent(url));
    if(!r.ok) throw new Error(r.status);
    const text = await r.text();
    const doc = new DOMParser().parseFromString(text,'text/xml');
    const items = Array.from(doc.querySelectorAll('item')).slice(0,20);
    return items.map(it=>({
      title: it.querySelector('title')?.textContent?.trim()||'',
      link: it.querySelector('link')?.textContent?.trim()||'',
      pubDate: it.querySelector('pubDate')?.textContent?.trim()||'',
      desc: (it.querySelector('description')?.textContent||'').replace(/<[^>]+>/g,'').trim().slice(0,160),
      source: new URL(url).hostname.replace('www.','')
    }));
  }catch(e){ return []; }
}

const NEWS_FEEDS = [
  'https://www.coindesk.com/arc/outboundfeeds/rss/',
  'https://cointelegraph.com/rss',
  'https://decrypt.co/feed',
];

async function fetchAllNews(){
  const results = await Promise.allSettled(NEWS_FEEDS.map(fetchRSS));
  const all = results.flatMap(r=> r.status==='fulfilled'? r.value : []);
  // dedupe by title
  const seen = new Set();
  return all.filter(n=>{ if(seen.has(n.title)) return false; seen.add(n.title); return true; })
            .sort((a,b)=> new Date(b.pubDate)-new Date(a.pubDate));
}

async function fetchXFeed(handle){
  try{
    const url = `${RSSHUB}/twitter/user/${handle}`;
    const r = await fetch(CORS + encodeURIComponent(url));
    if(!r.ok) return [];
    const text = await r.text();
    const doc = new DOMParser().parseFromString(text,'text/xml');
    const items = Array.from(doc.querySelectorAll('item')).slice(0,10);
    return items.map(it=>({
      handle, title: it.querySelector('title')?.textContent?.trim()||'',
      link: it.querySelector('link')?.textContent?.trim()||'',
      pubDate: it.querySelector('pubDate')?.textContent?.trim()||'',
      desc: (it.querySelector('description')?.textContent||'').replace(/<[^>]+>/g,'').trim().slice(0,200)
    }));
  }catch(e){ return []; }
}

const X_HANDLES = ['Bitcoin','coinbase','cz_binance','VitalikButerin','CoinDesk','Cointelegraph','whale_alert','saylor'];

async function fetchAllX(){
  const results = await Promise.allSettled(X_HANDLES.map(fetchXFeed));
  const all = results.flatMap(r=> r.status==='fulfilled'? r.value : []);
  return all.sort((a,b)=> new Date(b.pubDate)-new Date(a.pubDate)).slice(0,40);
}

// Token unlocks (static curated + link)
const UNLOCKS = [
  {token:'ARB (Arbitrum)', date:'2026-12-16', amount:'~92.65M ARB', note:'Team & advisors cliff'},
  {token:'OP (Optimism)', date:'2026-12-30', amount:'~31.34M OP', note:'Core contributors'},
  {token:'SUI', date:'2026-12-01', amount:'~65M SUI', note:'Community access'},
  {token:'APT (Aptos)', date:'2026-12-12', amount:'~11.31M APT', note:'Foundation'},
  {token:'STRK (Starknet)', date:'2026-12-15', amount:'~64M STRK', note:'Investors'},
];
window.API = { cgMarkets, cgTrending, cgCoin, fetchAllNews, fetchAllX, X_HANDLES, UNLOCKS };