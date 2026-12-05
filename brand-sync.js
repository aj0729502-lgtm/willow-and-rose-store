const fs = require('fs');
const path = require('path');
const dataDir = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const dataPath = path.join(dataDir, 'brands.json');
const statusPath = path.join(dataDir, 'brand-sync-status.json');
const enabled = String(process.env.BRAND_SYNC_ENABLED || 'true').toLowerCase() === 'true';
const intervalHours = Math.max(1, Number(process.env.BRAND_SYNC_INTERVAL_HOURS || 24));
let running = false;
let lastStatus = { enabled, running:false, last_run:null, last_success:null, last_error:null, total:0, succeeded:0, failed:0, ai_enrichment: process.env.OPENAI_API_KEY ? 'configured' : 'disabled: add OPENAI_API_KEY to .env', message:'Waiting for first sync' };
try { if (fs.existsSync(statusPath)) lastStatus = { ...lastStatus, ...JSON.parse(fs.readFileSync(statusPath,'utf8')), enabled }; } catch (_) {}
function saveStatus(){ try { fs.writeFileSync(statusPath, JSON.stringify(lastStatus,null,2)+'\n'); } catch(e) { console.error('Could not save brand sync status:',e.message); } }
function unescapeHtml(s){return String(s||'').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>');}
function meta(html, key, attr='property') {
  const escaped=key.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const patterns=[new RegExp(`<meta[^>]+${attr}=["']${escaped}["'][^>]+content=["']([^"']*)["'][^>]*>`,'i'),new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+${attr}=["']${escaped}["'][^>]*>`,'i')];
  for(const re of patterns){const m=html.match(re);if(m&&m[1])return unescapeHtml(m[1]).trim().slice(0,1200);}return '';
}
function titleOf(html){const m=html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);return m?unescapeHtml(m[1].replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()).slice(0,180):'';}
async function fetchMetadata(brand){
  const u=new URL(brand.url); if(u.protocol!=='https:') throw new Error('Only HTTPS sources are allowed');
  const controller=new AbortController(); const timer=setTimeout(()=>controller.abort(),12000);
  try{
    const response=await fetch(brand.url,{signal:controller.signal,redirect:'follow',headers:{'user-agent':'WillowRoseBrandDirectoryBot/1.0 (+brand metadata refresh; contact store admin)','accept':'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5'}});
    if(!response.ok) throw new Error(`HTTP ${response.status}`);
    const finalUrl=new URL(response.url); if(finalUrl.protocol!=='https:') throw new Error('Redirected to non-HTTPS URL');
    const html=(await response.text()).slice(0,2_000_000);
    const title=titleOf(html)||meta(html,'og:site_name')||brand.name;
    const description=meta(html,'description','name')||meta(html,'og:description')||brand.summary;
    let image=meta(html,'og:image');
    if(image){try{image=new URL(image,finalUrl).href;if(!['https:'].includes(new URL(image).protocol))image='';}catch(_){image='';}}
    return {site_title:title,meta_description:description,image,checked_at:new Date().toISOString(),status:'success',http_status:response.status};
  } finally {clearTimeout(timer);}
}
async function aiSummary(brand, metaData){
  if(!process.env.OPENAI_API_KEY) return null;
  const controller=new AbortController(); const timer=setTimeout(()=>controller.abort(),15000);
  try{
    const r=await fetch(process.env.OPENAI_BASE_URL||'https://api.openai.com/v1/chat/completions',{method:'POST',signal:controller.signal,headers:{'authorization':`Bearer ${process.env.OPENAI_API_KEY}`,'content-type':'application/json'},body:JSON.stringify({model:process.env.OPENAI_MODEL||'gpt-4o-mini',temperature:0.2,max_tokens:90,messages:[{role:'system',content:'Write one short, factual UK English directory description of a fashion retailer. Use only supplied evidence. Do not invent products, prices, stock, promotions, or affiliations. If evidence is insufficient, return the supplied description unchanged.'},{role:'user',content:JSON.stringify({brand:brand.name,official_url:brand.url,current_title:metaData.site_title,current_meta_description:metaData.meta_description,current_description:brand.summary})}]})});
    if(!r.ok) throw new Error(`AI provider HTTP ${r.status}`);const d=await r.json();const text=d.choices?.[0]?.message?.content?.trim();return text?text.slice(0,500):null;
  } finally {clearTimeout(timer);}
}
async function runSync({manual=false}={}){
  if(!enabled){lastStatus={...lastStatus,enabled:false,message:'Brand sync disabled by BRAND_SYNC_ENABLED=false'};saveStatus();return lastStatus;}
  if(running) return {...lastStatus,running:true,message:'A sync is already running'};
  running=true;lastStatus={...lastStatus,running:true,last_run:new Date().toISOString(),last_error:null,message:manual?'Manual sync running':'Scheduled sync running'};saveStatus();
  const data=JSON.parse(fs.readFileSync(dataPath,'utf8'));let succeeded=0,failed=0,aiUpdated=0;
  const queue=[...data.brands];
  await Promise.all(Array.from({length:4},async()=>{while(queue.length){const brand=queue.shift();try{const md=await fetchMetadata(brand);brand.site_title=md.site_title;brand.meta_description=md.meta_description;brand.image=md.image||brand.image||'';brand.last_synced_at=md.checked_at;brand.sync_status='success';brand.sync_error='';
    try{const summary=await aiSummary(brand,md);if(summary){brand.summary=summary;brand.ai_summary_updated_at=new Date().toISOString();aiUpdated++;}}catch(e){brand.ai_sync_error=e.message;}
    succeeded++;
  }catch(e){brand.sync_status='failed';brand.sync_error=String(e.message||e).slice(0,240);brand.last_synced_at=new Date().toISOString();failed++;}}}));
  data.last_checked=new Date().toISOString();data.source_type='official retailer homepage metadata; images may use retailer Open Graph metadata; no product inventory/prices scraped';data.ai_enrichment=process.env.OPENAI_API_KEY?'configured':'not configured';
  const tmp=dataPath+'.tmp';fs.writeFileSync(tmp,JSON.stringify(data,null,2)+'\n');fs.renameSync(tmp,dataPath);
  running=false;lastStatus={enabled:true,running:false,last_run:lastStatus.last_run,last_success:succeeded>0?new Date().toISOString():lastStatus.last_success,last_error:failed===data.brands.length?'All retailer requests failed':null,total:data.brands.length,succeeded,failed,ai_enrichment:process.env.OPENAI_API_KEY?`configured; ${aiUpdated} descriptions refreshed`:'disabled: add OPENAI_API_KEY to .env for AI-written summaries',message:`Sync finished: ${succeeded} succeeded, ${failed} failed. Product stock and prices are not synced.`};saveStatus();return lastStatus;
}
function getStatus(){return {...lastStatus,enabled,running};}
function startScheduler(){if(!enabled){console.log('Brand metadata sync disabled');return;}console.log(`Brand metadata sync enabled; interval ${intervalHours}h; AI ${process.env.OPENAI_API_KEY?'configured':'not configured'}`);setTimeout(()=>runSync().catch(e=>{running=false;lastStatus={...lastStatus,running:false,last_error:e.message,message:'Sync failed'};saveStatus();}),5000);setInterval(()=>runSync().catch(e=>{running=false;lastStatus={...lastStatus,running:false,last_error:e.message,message:'Scheduled sync failed'};saveStatus();}),intervalHours*60*60*1000);}
module.exports={runSync,getStatus,startScheduler};
